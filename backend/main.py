#!/usr/bin/env python3
"""
PCCM 患者全周期生命旅程四方共创系统 — FastAPI + SQLite + 纯 Gemini 后端服务
核心架构：
  - 四方入口：科室端 / 护士端（含独立账号与患者权限移交）/ 患者端 / 多实名家属端（严格区分本人与代填）
  - 双模型交汇：医院物理模型（身体叙事）+ 患者心理模型（心理叙事）→ 患者个人数据库
  - AI 每日简报（红/黄/绿三级紧急度）推送至护士端与科室端
  - 同源驱动：患者旅程地图（四端可见）+ 患者旅程泳道矩阵表（仅科室端与护士端可见）
  - 两级临床审核闸门：草稿 → 护士初审 → 科室终审 → 投放患者与家属端（红灯急救警报走独立实时通道绕过审核）
  - 内置医疗 AI Agent：直连当前患者个人双模型数据库，支持出院后 3 周异常识别双端警报与适老答疑
"""

from __future__ import annotations

import base64
import copy
import datetime as dt
import json
import os
import re
import secrets
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from auth import (
    DEMO_MODE,
    _conn as auth_conn,
    check_patient_access,
    clear_session_cookie,
    create_patient_auth_account,
    create_session,
    ensure_node_review_fields,
    ensure_published_snapshots,
    extract_token_from_request,
    filter_state_for_user,
    future_iso,
    get_current_user,
    get_demo_accounts_payload,
    hash_password,
    init_auth_db,
    mask_phone,
    now_iso,
    record_audit,
    require_role,
    revoke_all_user_sessions,
    revoke_token,
    serialize_user,
    set_session_cookie,
    sms_provider,
    snapshot_before_draft,
    snapshot_node_before_edit,
    sync_patient_review_summary,
    verify_password,
)
from a3_composer import render_patient_a3_png
from db import DB_PATH, get_db_connection, get_storage_mode, is_postgres_enabled
from journey_rules import (
    LLM_HUMANITIES_RULES_PROMPT,
    build_character_bible,
    build_scene_illustration_prompt,
    get_rules_summary_payload,
    run_a3_preflight_checks,
    sanitize_clinical_copy,
)
from medical_record_extractor import extract_medical_record_deterministic
from medical_agent import (
    build_local_enhanced_reply,
    call_gemini_multiturn,
    detect_and_execute_tools,
    extract_clinical_metrics,
    extract_image_text_offline,
    get_session_history,
    infer_context_from_history,
)
from swimlane_exporter import (
    export_swimlane_csv,
    export_swimlane_png,
    export_swimlane_xlsx,
)
from swimlane_rules import (
    SWIMLANE_GEMINI_SYSTEM_PROMPT,
    build_structured_swimlane_matrix,
    get_swimlane_rules_manual_payload,
    normalize_medical_symbols,
    validate_swimlane_matrix,
)

app = FastAPI(title="PCCM Patient Journey Co-Creation API", version="2.1.0")
_CORS_ORIGIN_REGEX = os.environ.get(
    "ALLOWED_ORIGIN_REGEX",
    r"^https?://(localhost|127\.0\.0\.1|.*\.fly\.dev|.*\.onrender\.com|.*\.hf\.space|.*\.modelscope\.cn|.*\.vercel\.app)(:\d+)?$",
)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=_CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup_init_db() -> None:
    if not is_postgres_enabled():
        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    init_db()


def now_str() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M")


def today_md() -> str:
    return dt.datetime.now().strftime("%m.%d")


# ==============================================================================
# 1. 种子数据：完整还原陈建国（A3 终稿）与郭艳华（肺间质纤维化泳道矩阵）
# ==============================================================================
def build_seed_data() -> dict[str, Any]:
    nurses = [
        {"id": "nurse_zhang", "name": "张晓梅", "title": "主管护师（ICU 责任护士）", "ward": "监 8 床 / 呼吸重症", "status": "在岗"},
        {"id": "nurse_wang", "name": "王思涵", "title": "护师（普通病房责任护士）", "ward": "普通 12 床 / 呼吸一病区", "status": "在岗"},
        {"id": "nurse_lin", "name": "林佳宁", "title": "护师（轮班备班护士）", "ward": "呼吸二病区", "status": "在岗"},
    ]

    chen_patient = {
        "id": "D40826",
        "name": "陈建国（化名）",
        "nickname": "老陈",
        "gender": "男",
        "age": 68,
        "bedNo": "监 8 床 → 12 床",
        "admissionDate": "2026-10-12",
        "dischargeDate": "在院中（预计 2026-10-18 出院）",
        "isDischarged": False,
        "doctor": "李明远",
        "assignedNurseId": "nurse_zhang",
        "assignedNurseName": "张晓梅",
        "avatar": "/assets/chen_avatar.jpg",
        "hasSeasonalRelapseRoute": True,
        "smokingHistory": "30年，已戒1年",
        "allergies": "无药物过敏史",
        "highRiskAlerts": [
            "Ⅱ型呼吸衰竭伴二氧化碳潴留史：严禁自行调高吸氧流量（保持 1–2 升/分低流量）",
            "既往高血压 8 年（规律服药）、冠心病 3 年",
            "秋冬季受凉或漏吸药极易诱发急性加重",
        ],
        "chiefComplaint": "久咳气短 6 年，受凉后憋喘加重 3 天",
        "diagnoses": [
            "1. 慢阻肺急性加重，伴肺部感染",
            "2. Ⅱ型呼吸衰竭，二氧化碳潴留、通气功能下降",
        ],
        "pastHistory": "高血压 8 年，规律服药控制稳定；冠心病 3 年，否认手术及外伤史",
        "keyExams": "肺功能提示气流受限、气道偏窄；胸部 CT 见肺气肿表现，本次以感染为主",
        "currentMedications": [
            "布地格福吸入气雾剂：早晚各 2 吸（含激素药，吸后务必深漱口）",
            "家庭长程低流量氧疗：1–2 升/分，每日 ≥ 15 小时",
            "氨氯地平片 5mg：每日 1 次晨服（控制血压）",
            "沙丁胺醇气雾剂（救急备用）：突发憋喘时按需吸入",
        ],
        "familyAccounts": [
            {"id": "fam_wife", "name": "王淑兰", "relation": "老伴", "age": 65, "cohabiting": True, "portrait": "/assets/portraits/stardew_wife.png"},
            {"id": "fam_daughter", "name": "陈敏", "relation": "女儿", "age": 38, "cohabiting": False, "portrait": "/assets/portraits/stardew_daughter.png"},
            {"id": "fam_soninlaw", "name": "周明", "relation": "女婿", "age": 40, "cohabiting": False, "portrait": "/assets/portraits/stardew_doctor.png"},
        ],
        "genogram": {
            "g1": [
                {"id": "g_f", "label": "父", "gender": "M", "deceased": True},
                {"id": "g_m", "label": "母", "gender": "F", "deceased": True},
                {"id": "g_fl", "label": "岳父", "gender": "M", "deceased": True},
                {"id": "g_ml", "label": "岳母", "gender": "F", "deceased": False},
            ],
            "g2": [
                {"id": "g_bro", "label": "大哥", "age": "72岁", "gender": "M"},
                {"id": "g_sis", "label": "妹妹", "age": "63岁", "gender": "F"},
                {"id": "g_chen", "label": "老陈", "age": "68岁", "gender": "M", "isPatient": True, "cohabiting": True},
                {"id": "g_wife", "label": "老伴", "age": "65岁", "gender": "F", "cohabiting": True, "note": "同住核心陪伴，早晚拍背测指氧"},
                {"id": "g_wsis", "label": "大姐", "age": "68岁", "gender": "F"},
                {"id": "g_wbro", "label": "弟弟", "age": "60岁", "gender": "M"},
            ],
            "g3": [
                {"id": "g_nep", "label": "侄子", "gender": "M"},
                {"id": "g_nep2", "label": "外甥", "gender": "M"},
                {"id": "g_dtr", "label": "女儿", "age": "38岁", "gender": "F", "keyCaregiver": True, "note": "主责联络人，负责记录用药复查与鼓劲"},
                {"id": "g_sil", "label": "女婿", "gender": "M", "note": "居家照护协力，清洗晾晒制氧机滤网"},
                {"id": "g_nie1", "label": "外甥女", "gender": "F"},
                {"id": "g_nie2", "label": "侄女", "gender": "F"},
            ],
            "g4": [
                {"id": "g_gs", "label": "小宝", "age": "8岁", "gender": "M", "note": "外孙，手绘《祝外公回家放风筝》蜡笔画"},
            ],
        },
        "reviewState": {
            "status": "draft",  # 默认未终审，方便测试逐日一级初审与二级终审全流程
            "version": 1,
            "lastUpdatedAt": "2026-10-18 18:10",
            "nurseReviewedBy": "",
            "nurseReviewedAt": "",
            "deptApprovedBy": "",
            "deptApprovedAt": "",
            "changedNodeIds": [],
            "rejectReason": "",
        },
        "nurseSummary": "陈叔这七天很配合，从头两天戴面罩紧张，到写字板聊天、听戏练呼吸，一天比一天稳。转去 12 床继续加油，回家按签吸药！",
        # 医院物理模型（身体叙事）+ 患者心理模型（心理叙事）交汇生成的旅程节点
        "journeyNodes": [
            {
                "id": "s1_1", "stage": 1, "stageName": "阶段一：就诊前", "badge": "爬楼气短", "title": "1 久咳气短初显",
                "date": "6年前", "image": "/assets/scenes/stairs.png", "artMode": "watercolor",
                "summaryLines": ["晨起连咳，爬两层楼便停下歇气", "先当老烟嗓观察，不想让家人操心"],
                "physicalDetails": "慢性支气管炎样表现初显，活动耐力轻度下降，尚未行肺功能筛查。",
                "psychologicalDetails": "觉得年纪大了咳嗽正常，怕去医院折腾家人，选择自己忍一忍。",
                "nursingNotes": "提示高危吸烟人群出现活动后气短应尽早筛查肺功能。",
                "sourceType": "clinician", "sourceLabel": "医护采集病史", "moodScore": 3, "moodLabel": "轻度隐忍",
            },
            {
                "id": "s1_2", "stage": 1, "stageName": "阶段一：就诊前", "badge": "餐桌劝查", "title": "2 家人餐桌劝查",
                "date": "反复加重期", "image": "/assets/scenes/dining.png", "artMode": "watercolor",
                "summaryLines": ["女儿饭桌上劝爸戒烟，抽空拍个肺片", "老伴把烟盒收进抽屉，叮嘱平时别受凉"],
                "physicalDetails": "冬春换季咳嗽迁延，先按普通感冒自行调理，症状反复。",
                "psychologicalDetails": "家人反复劝说中逐渐意识到不能再拖，开始配合减烟戒烟。",
                "nursingNotes": "小张护士鼓励贴纸：憋气别硬忍，来院找我们！",
                "sourceType": "family", "sourceLabel": "女儿（陈敏）补充", "moodScore": 3, "moodLabel": "犹豫观望",
            },
            {
                "id": "s1_3", "stage": 1, "stageName": "阶段一：就诊前", "badge": "夜间气促", "title": "3 夜间气促决定就医",
                "date": "就诊前夜", "image": "/assets/scenes/night.png", "artMode": "watercolor",
                "summaryLines": ["夜间垫高枕坐起，老伴彻夜拍背", "次日一早女儿驱车陪老陈挂号"],
                "physicalDetails": "夜间平卧气促加重，伴胸闷喘息，提示气道阻塞进一步加重。",
                "psychologicalDetails": "夜里喘得睡不着，心里发沉，老伴彻夜陪拍背让老陈下定决心去大医院详查。",
                "nursingNotes": "端坐呼吸是气道负荷加重的重要警示信号。",
                "sourceType": "patient", "sourceLabel": "患者本人自述", "moodScore": 2, "moodLabel": "憋闷不安",
            },
            {
                "id": "s2_4", "stage": 2, "stageName": "阶段二：明确诊断与规范用药", "badge": "全面检查", "title": "4 肺部拍片、吹气查气道",
                "date": "初诊日", "image": "/assets/scenes/ct.png", "artMode": "watercolor",
                "summaryLines": ["查明肺泡偏大与气道偏窄", "老伴全程陪候诊，心里更安稳"],
                "physicalDetails": "肺功能示持续气流受限（FEV1/FVC < 70%），胸部 CT 提示肺气肿改变。",
                "psychologicalDetails": "做吹气检查时有点紧张怕查出坏毛病，老伴一直陪在候诊椅旁心里稳当很多。",
                "nursingNotes": "检查前温和指导吹气配合要点，缓解陌生检查恐惧。",
                "sourceType": "clinician", "sourceLabel": "科室建档检查", "moodScore": 3, "moodLabel": "紧张期盼",
            },
            {
                "id": "s2_5", "stage": 2, "stageName": "阶段二：明确诊断与规范用药", "badge": "医生画图解报告", "title": "5 确诊慢阻肺与规范吸药",
                "date": "确诊日", "image": "/assets/scenes/consult.png", "artMode": "watercolor",
                "summaryLines": ["医生对着肺图讲清病因和日常控制", "护士手把手教老陈和女儿练会吸药", "女儿在本上记好早晚吸药和复诊日"],
                "physicalDetails": "明确诊断慢性阻塞性肺疾病，制定长期吸入药物方案与戒烟计划。",
                "psychologicalDetails": "医生一笔画图讲明白了为什么气短，不是绝症，规范吸药就能稳住，石头落了地。",
                "nursingNotes": "采用回示法（Teach-Back）教会老陈和女儿吸入装置 1-2-3 步骤。",
                "sourceType": "clinician", "sourceLabel": "李明远医生 / 责任护士", "moodScore": 4, "moodLabel": "豁然踏实",
            },
            {
                "id": "day1", "stage": 3, "stageName": "阶段三：急性加重与住院逐日记录", "dayNum": 1, "badge": "急诊吸氧稳呼吸", "title": "10月12日",
                "date": "10月12日", "image": "/assets/scenes/amb.png", "artMode": "watercolor",
                "summaryLines": ["冬季受凉血氧骤降至 82%", "120 送医绿色通道立即给氧", "入住监 8 床，女儿赶到陪办"],
                "chenQuote": "喘不上气吓坏了，吸上氧缓过来",
                "physicalDetails": "入室指氧 SpO2 82%、心率 108 次/分、呼吸 26 次/分，予绿色通道面罩持续低流量给氧与抗感染。",
                "psychologicalDetails": "发慌 → 吸上氧渐渐定神。女儿第一时间赶到办理入院，心率随之回落。",
                "nursingNotes": "床头抬高 35° 半卧位，连续监测指氧与神志，夜间调暗顶灯留暖光。",
                "sourceType": "clinician", "sourceLabel": "张晓梅护士记录", "moodScore": 2, "moodLabel": "发慌转稳", "spo2": 88,
            },
            {
                "id": "day2", "stage": 3, "stageName": "阶段三：急性加重与住院逐日记录", "dayNum": 2, "badge": "无创面罩省力气", "title": "10月13日",
                "date": "10月13日", "image": "/assets/scenes/niv.png", "artMode": "watercolor",
                "summaryLines": ["戴无创呼吸机帮肺省力气", "垫护鼻梁，约好竖拇指沟通", "老伴守在床旁轻声安抚陪伴"],
                "chenQuote": "面罩调好松紧舒服多了",
                "physicalDetails": "启动 BiPAP 无创呼吸机辅助通气，鼻梁贴水胶体减压敷料，SpO2 稳步回升至 91%。",
                "psychologicalDetails": "初戴面罩略闷，调松半扣并和护士约好“竖大拇指暗号”后很快适应。",
                "nursingNotes": "温水棉签定时润唇，指导人机同步呼吸节拍。",
                "sourceType": "clinician", "sourceLabel": "张晓梅护士记录", "moodScore": 3, "moodLabel": "适应", "spo2": 91,
            },
            {
                "id": "day3", "stage": 3, "stageName": "阶段三：急性加重与住院逐日记录", "dayNum": 3, "badge": "画图沟通稳插管", "title": "10月14日",
                "date": "10月14日", "image": "/assets/scenes/day3.png", "artMode": "watercolor",
                "summaryLines": ["废气排不畅，需让肺歇口气", "医生画图讲清，平稳气管插管"],
                "chenQuote": "大夫讲明白就不怕了",
                "familyNote": {"role": "女儿（陈敏）鼓励便签", "text": "爸，家里和花销有我呢，您啥别操心，听大夫话养好咱回家！"},
                "physicalDetails": "复查血气示二氧化碳排泄偏慢，经充分画图知情沟通后平稳气管插管接保护性通气，SpO2 92%。",
                "psychologicalDetails": "听李医生画图讲清插管是让肺彻底歇几天，配合女儿鼓励便签，恐惧大幅缓解。",
                "nursingNotes": "ICU 责任护士床旁鼓励卡：让肺好好歇几天，醒来咱们接着聊！",
                "sourceType": "clinician", "sourceLabel": "李明远医生 / 女儿便签", "moodScore": 3, "moodLabel": "理解安心", "spo2": 92,
            },
            {
                "id": "day4", "stage": 3, "stageName": "阶段三：急性加重与住院逐日记录", "dayNum": 4, "badge": "写字板交流", "title": "10月15日",
                "date": "10月15日", "image": "/assets/scenes/day4.png", "artMode": "watercolor",
                "summaryLines": ["ICU 精细调参抗感染", "护士备写字板逐字沟通", "老伴女儿隔窗挥手打气"],
                "chenQuote": "写字方便，小宝画得真好",
                "familyNote": {"role": "小宝（外孙 8岁）", "text": "外公快好，咱放风筝！", "sticker": "/assets/sticker_kite.jpg"},
                "physicalDetails": "抗感染起效，体温回落，SpO2 94%，精细调参维持良好氧合。",
                "psychologicalDetails": "在写字板写下“不疼，谢谢大家”并画笑脸；墙上贴起小宝手绘风筝画，整天眼角带笑。",
                "nursingNotes": "启用大号无声沟通写字板，协调探视窗隔窗挥手并将外孙画作贴于床旁视野处。",
                "sourceType": "patient", "sourceLabel": "患者写字板 / 家属供图", "moodScore": 4, "moodLabel": "踏实", "spo2": 94,
            },
            {
                "id": "day5", "stage": 3, "stageName": "阶段三：急性加重与住院逐日记录", "dayNum": 5, "badge": "炎症减轻", "title": "10月16日",
                "date": "10月16日", "image": "/assets/scenes/day5.png", "artMode": "watercolor",
                "summaryLines": ["复查肺部炎症明显消退", "医生门外画图告知好转", "护士手机放老伴的语音"],
                "chenQuote": "听见回家熬粥睡踏实了",
                "familyNote": {"role": "老伴（王淑兰）语音", "text": "回家天天给熬小米粥！", "sticker": "/assets/sticker_soup.jpg"},
                "physicalDetails": "复查胸片及血象示肺部感染明显吸收，下调吸氧浓度，SpO2 95%。",
                "psychologicalDetails": "中午惦记家里小米粥，下午听到老伴发来的语音祝福，当晚睡得格外香甜。",
                "nursingNotes": "记录患者生活日常心愿，用病房手机为患者播放老伴 35 秒语音并拍照回传平安。",
                "sourceType": "family", "sourceLabel": "老伴（王淑兰）语音祝福", "moodScore": 4, "moodLabel": "踏实温暖", "spo2": 95,
            },
            {
                "id": "day6", "stage": 3, "stageName": "阶段三：急性加重与住院逐日记录", "dayNum": 6, "badge": "听戏练气", "title": "10月17日",
                "date": "10月17日", "image": "/assets/scenes/day6.png", "artMode": "watercolor",
                "summaryLines": ["呼吸机辅助力度调低", "靠枕坐起练自主呼吸", "对着护士竖起大拇指"],
                "chenQuote": "喘气松快，听戏真解闷",
                "familyNote": {"role": "女儿（陈敏）", "text": "给您拷了最爱听的戏！", "sticker": "/assets/sticker_radio.jpg"},
                "physicalDetails": "调低呼吸机 PSV 支持力度，靠枕半坐练自主呼吸，潮气量达标，SpO2 96%。",
                "psychologicalDetails": "收到女儿拷好《定军山》《空城计》的小收音机，边听戏边跟节拍练气，神清气爽。",
                "nursingNotes": "指导放松双肩、腹式慢呼，将收音机音量控制在舒适区间避免影响休息。",
                "sourceType": "patient", "sourceLabel": "患者互动 / 女儿送物", "moodScore": 4, "moodLabel": "松快愉悦", "spo2": 96,
            },
            {
                "id": "day7", "stage": 3, "stageName": "阶段三：急性加重与住院逐日记录", "dayNum": 7, "badge": "达标转床", "title": "10月18日",
                "date": "10月18日", "image": "/assets/scenes/day7.png", "artMode": "watercolor",
                "summaryLines": ["通过自主呼吸脱机评估", "老伴女儿拎保温壶喜迎", "准备拔管转普通 12 床"],
                "chenQuote": "转普通病房浑身轻快！",
                "familyNote": {"role": "女婿（周明）", "text": "爸，滤网洗净晾好啦！", "sticker": "/assets/sticker_filter.jpg"},
                "physicalDetails": "SBT 自主呼吸试验顺利通过，平稳拔管，试饮温水无呛咳，SpO2 97%，转普通 12 床。",
                "psychologicalDetails": "拔管开口说出第一声感谢，老伴端来热小米粥，女婿提前洗净制氧机滤网，满心欢喜。",
                "nursingNotes": "完成 ICU 至普通 12 床护士权限交接，生成彩色 A3 旅程地图交予患者家庭。",
                "sourceType": "clinician", "sourceLabel": "张晓梅 → 王思涵交接", "moodScore": 5, "moodLabel": "开心轻快", "spo2": 97,
            },
            {
                "id": "s4_6", "stage": 4, "stageName": "阶段四：拔管康复、居家氧疗与随访", "badge": "顺利拔管！", "title": "6 拔管脱机与出院准备",
                "date": "出院前", "image": "/assets/scenes/walker.png", "artMode": "watercolor",
                "summaryLines": ["转 12 床试饮温水练缩唇呼吸", "康复师和老伴扶着下床慢走", "带走彩色打印版地图开心回家"],
                "physicalDetails": "床旁站立及助行器短距离步行耐受佳，活动后指氧 96%，完成出院用药与呼吸操宣教。",
                "psychologicalDetails": "重获行走能力与自由呼吸，拿着医患家属共同绘成的彩色地图准备回家。",
                "nursingNotes": "核对出院带药清单与居家氧流量，绑定出院后 3 周随访档案。",
                "sourceType": "clinician", "sourceLabel": "王思涵护士记录", "moodScore": 5, "moodLabel": "信心满满",
            },
            {
                "id": "s4_7", "stage": 4, "stageName": "阶段四：拔管康复、居家氧疗与随访", "badge": "居家氧疗", "title": "7 居家吸氧与规律用药",
                "date": "出院第 1 周", "image": "/assets/scenes/home.png", "artMode": "watercolor",
                "summaryLines": ["客厅安好制氧机、洗净滤网", "吸入器贴大字 1-2-3 步骤签", "老伴早晚拍背、测指氧记本"],
                "physicalDetails": "每日低流量吸氧 1.5 升/分 ≥15 小时，吸入器按步规范使用，居家指氧 92%–94%。",
                "psychologicalDetails": "回到熟悉客厅心里格外安稳，大字步骤签让吸药不再犯难。",
                "nursingNotes": "强调氧疗远离明火、定期清洗滤网、切勿自行调大流量。",
                "sourceType": "family", "sourceLabel": "老伴（王淑兰）居家打卡", "moodScore": 4, "moodLabel": "平稳安稳",
            },
            {
                "id": "s4_8", "stage": 4, "stageName": "阶段四：拔管康复、居家氧疗与随访", "badge": "电话随访", "title": "8 出院一周后电话随访",
                "date": "10.25", "image": "/assets/scenes/call.png", "artMode": "watercolor",
                "summaryLines": ["护士来电问喘气、痰量和血氧", "核对早晚吸药手法与氧流量", "叮嘱换季防受凉、约好复查日"],
                "physicalDetails": "责任护士电话核实无黄绿脓痰、夜间可平卧安睡，预约 11 月初呼吸科门诊复查。",
                "psychologicalDetails": "出院回家还有医院主动打电话关心，一家人心里特别有靠山。",
                "nursingNotes": "已完成一周随访留痕，持续通过 AI 居家智能体监测后续两周波动。",
                "sourceType": "clinician", "sourceLabel": "王思涵护士随访", "moodScore": 5, "moodLabel": "心里踏实",
            },
        ],
        # 患者旅程泳道矩阵表（仅科室端与护士端可见，与旅程地图同源联动！）
        "swimlane": {
            "subtitle": "住院 7 天 + 出院 3 周全周期临床照护与心理体验复盘",
            "macroStages": [
                {
                    "id": "ms1", "title": "初诊确诊与长年反复期", "color": "#527B96", "duration": "约 6 年（受凉反复加重）",
                    "subStages": [
                        {"id": "sub1", "title": "症状初显", "time": "6年前", "linkedNodeId": "s1_1", "moodScore": 3, "moodLabel": "隐忍观望", "moodNote": "当老烟嗓硬扛"},
                        {"id": "sub2", "title": "确诊规范用药", "time": "初诊期", "linkedNodeId": "s2_5", "moodScore": 4, "moodLabel": "豁然踏实", "moodNote": "画图听懂病因"},
                    ],
                    "clinicalTasks": ["肺功能提示气流受限、气道偏窄", "胸部 CT 见肺气肿表现，确立慢阻肺诊断", "规范吸入药物与戒烟教育、控制高血压冠心病"],
                    "patientNeeds": ["用大白话听懂肺功能与 CT 报告", "学会吸入器正确手法避免漏吸误吸", "家人协同监督戒烟与防受凉"],
                    "difficulties": ["早期易误当老烟嗓或感冒延误就诊", "高龄多病共存下每日用药步骤复杂", "换季降温防复发意识薄弱"],
                    "opportunities": "建立高危慢阻肺电子建档，门诊采用肺图可视化宣教与大字吸药签",
                },
                {
                    "id": "ms2", "title": "急性加重与急诊入院", "color": "#387C9C", "duration": "受凉加重 3 天 → 10.12 入院",
                    "subStages": [
                        {"id": "sub3", "title": "急诊给氧", "time": "10月12日", "linkedNodeId": "day1", "moodScore": 2, "moodLabel": "发慌定神", "moodNote": "指氧骤降 82%"},
                        {"id": "sub4", "title": "无创通气", "time": "10月13日", "linkedNodeId": "day2", "moodScore": 3, "moodLabel": "逐步适应", "moodNote": "约好竖拇指"},
                    ],
                    "clinicalTasks": ["120 绿色通道吸氧入住监 8 床（危重红标：SpO2 82%、Ⅱ型呼衰）", "启动 BiPAP 无创通气、鼻梁减压敷料护理", "完善血气分析、抗感染与连续心电指氧监护"],
                    "patientNeeds": ["迅速缓解濒死般憋喘与监护室陌生恐惧", "面罩佩戴舒适不压鼻梁、建立无声沟通方式", "家属尽快获知真实安危并床旁安抚"],
                    "difficulties": ["突发严重缺氧引发强烈惊恐与心率飙升", "无创面罩初期压迫与口干耐受挑战", "探视受限下家属焦虑感集中"],
                    "opportunities": "急诊入室即开展“一分钟数字脱敏解释”与鼻梁减压 + 手势暗号前置",
                },
                {
                    "id": "ms3", "title": "呼吸支持与住院调治期", "color": "#C2604D", "duration": "住院第 3–7 天（10.14–10.18）",
                    "subStages": [
                        {"id": "sub5", "title": "画图插管", "time": "10月14日", "linkedNodeId": "day3", "moodScore": 3, "moodLabel": "理解配合", "moodNote": "大夫讲明不怕"},
                        {"id": "sub6", "title": "写字板与画", "time": "10月15日", "linkedNodeId": "day4", "moodScore": 4, "moodLabel": "踏实暖心", "moodNote": "小宝风筝上墙"},
                        {"id": "sub7", "title": "听戏练呼吸", "time": "10月17日", "linkedNodeId": "day6", "moodScore": 4, "moodLabel": "松快解闷", "moodNote": "靠枕听戏练气"},
                        {"id": "sub8", "title": "达标转床", "time": "10月18日", "linkedNodeId": "day7", "moodScore": 5, "moodLabel": "开心轻快", "moodNote": "顺利拔管转12床"},
                    ],
                    "clinicalTasks": ["画图沟通后平稳气管插管、抗感染精细调参", "炎症消退后调低 PSV 力度，通过 SBT 自主呼吸评估顺利拔管", "转普通 12 床试饮温水、助行器康复慢走与出院评估"],
                    "patientNeeds": ["插管失声期间顺畅表达冷暖痛痒与思家情绪", "获得家属持续的情感联结（画作、语音、戏曲）", "明确康复进度与出院后居家照护清单"],
                    "difficulties": ["气管插管导致沟通受阻易发 ICU 谵妄或沮丧", "担心住院开销拖累子女产生心理负担", "跨床位转科时护理重点衔接与宣教遗漏风险"],
                    "opportunities": "推行写字板 + 家属祝福上墙 + 责任护士智能交班卡与三方共创旅程地图",
                },
                {
                    "id": "ms4", "title": "居家康复与三周随访期", "color": "#2E8A72", "duration": "出院后持续 3 周及换季防复发",
                    "subStages": [
                        {"id": "sub9", "title": "居家氧疗", "time": "出院第1周", "linkedNodeId": "s4_7", "moodScore": 4, "moodLabel": "慢慢稳住", "moodNote": "指氧 92–94%"},
                        {"id": "sub10", "title": "随访与复查", "time": "出院第2–3周", "linkedNodeId": "s4_8", "moodScore": 5, "moodLabel": "心里踏实", "moodNote": "按期复查调药"},
                    ],
                    "clinicalTasks": ["家庭低流量氧疗（1–2 升/分 ≥15h/天）与规范吸入用药", "出院 1 周电话随访核对痰量、指氧与吸药手法", "AI 医疗智能体持续 3 周识别居家打卡异常并双端预警"],
                    "patientNeeds": ["看得清的大字 1-2-3 吸药步骤与缩唇呼吸引导", "拿不准症状或氧流量时随时问到专业又听得懂的解答", "异常缺氧或嗜睡时第一时间获得红线送医警报"],
                    "difficulties": ["高龄患者易误调高氧流量诱发二氧化碳潴留", "把废气滞留嗜睡误当“累了睡觉”延误送医", "季节交替降温与漏药导致再次急性加重入院"],
                    "opportunities": "扫码延续 3 周居家续记 + AI 智能体红黄绿自动分诊与医院后台联动闭环",
                },
            ],
            "symptomTracks": [
                {"label": "反复咳嗽、活动后气短（秋冬季受凉易诱发）", "tone": "warm", "span": [0, 4]},
                {"label": "血氧骤降 82% → Ⅱ型呼衰二氧化碳潴留 → 气管插管保护性通气 → 炎症消退平稳脱机", "tone": "alert", "span": [1, 3]},
                {"label": "居家低流量氧疗耐受、缩唇呼吸训练与换季防复发持续预警", "tone": "calm", "span": [2, 4]},
            ],
            "stakeholders": [
                {"group": "家人亲友", "name": "老伴（王淑兰）、女儿（陈敏）、女婿（周明）全周期陪伴照护", "color": "#D2702C", "start": 0, "span": 4},
                {"group": "家人亲友", "name": "小宝（8岁外孙）蜡笔画风筝祝福与情感鼓舞", "color": "#E39B38", "start": 2, "span": 2},
                {"group": "医护人员", "name": "主管医生李明远及呼吸与危重症医师团队（画图沟通与通气调控）", "color": "#0278C7", "start": 0, "span": 4},
                {"group": "医护人员", "name": "责任护士张晓梅 → 王思涵（ICU 守护、写字板沟通、电话随访）", "color": "#3EADC4", "start": 1, "span": 3},
                {"group": "其他人员", "name": "120 院前急救、呼吸康复师与内置呼吸守护 AI 随访智能体", "color": "#2E8A72", "start": 1, "span": 3},
            ],
        },
        # 出院后 3 周居家续记
        "postDischargeWeeks": [
            {"week": 1, "range": "10.22–10.28", "mood": "慢慢稳下来", "spo2Avg": 93, "summary": "每日低流量吸氧、照步骤签按时吸药，指氧稳在 92%–94%，夜里能睡整觉。", "status": "green"},
            {"week": 2, "range": "10.29–11.04", "mood": "明显轻快", "spo2Avg": 94, "summary": "能在小区慢走 15 分钟不憋喘；降温预报自动向家属和医护发出防受凉提醒。", "status": "yellow"},
            {"week": 3, "range": "11.05–11.11", "mood": "心里踏实", "spo2Avg": 95, "summary": "按时去门诊复查肺部情况，大夫调好平时吃的药，喘得比以前轻多了。", "status": "green"},
        ],
        "postDischargeLogs": [
            {"id": "pdl_1", "date": "2026-10-23", "week": 1, "spo2": 93, "oxygenFlow": 1.5, "inhalerDone": True, "sputum": "少量白痰", "note": "早上跟着步骤签吸药后深漱口，老伴帮拍背感觉清爽。", "submittedByType": "family", "submittedByName": "老伴（王淑兰）", "urgency": "green", "aiVerdict": "血氧与用药稳定，继续保持 1.5 升/分低流量氧疗。"},
            {"id": "pdl_2", "date": "2026-10-30", "week": 2, "spo2": 91, "oxygenFlow": 1.5, "inhalerDone": True, "sputum": "略增白痰", "note": "今天冷空气降温，下楼慢走有点凉气进嗓子，轻微气短。", "submittedByType": "patient", "submittedByName": "老陈本人", "urgency": "yellow", "aiVerdict": "受降温刺激出现轻度波动（指氧 91%），建议室内保暖、复测静息指氧，已推送黄色提醒给责任护士。"},
            {"id": "pdl_3", "date": "2026-11-06", "week": 3, "spo2": 95, "oxygenFlow": 1.5, "inhalerDone": True, "sputum": "基本无痰", "note": "复查回来大夫夸恢复得好，周末带小宝去公园晒太阳。", "submittedByType": "family", "submittedByName": "女儿（陈敏）", "urgency": "green", "aiVerdict": "呼吸状态明显好转，请继续规范吸药不擅停。"},
        ],
        # 家属祝福墙（文字 / 语音 / 图片 / 贴纸）
        "blessings": [
            {"id": "bl_1", "authorName": "女儿（陈敏）", "authorType": "family", "kind": "text", "content": "爸，家里和花销有我呢，您啥别操心，听大夫话养好咱回家！", "sticker": "/assets/sticker_radio.jpg", "createdAt": "10.14 11:15", "pinnedToMap": True},
            {"id": "bl_2", "authorName": "小宝（女儿代传）", "authorType": "family", "kind": "image", "content": "外公快好，咱放风筝！（手绘蜡笔画）", "imageUrl": "/assets/grandson_kite_drawing.jpg", "sticker": "/assets/sticker_kite.jpg", "createdAt": "10.15 15:20", "pinnedToMap": True},
            {"id": "bl_3", "authorName": "老伴（王淑兰）", "authorType": "family", "kind": "audio", "content": "老头子，大夫说你今天炎症退了不少，回家天天给你熬稠稠的小米粥！", "audioDuration": "35秒", "sticker": "/assets/sticker_soup.jpg", "createdAt": "10.16 15:30", "pinnedToMap": True},
            {"id": "bl_4", "authorName": "女婿（周明）", "authorType": "family", "kind": "text", "content": "爸，家里制氧机的滤网全洗净晾好啦，客厅也打扫得暖暖和和！", "sticker": "/assets/sticker_filter.jpg", "createdAt": "10.18 11:20", "pinnedToMap": True},
        ],
        # AI 患者与家属每日简报（提交给科室端与护士端查看，标明紧急度！）
        "dailyBriefs": [
            {
                "id": "br_1",
                "patientId": "D40826",
                "patientName": "陈建国（老陈）",
                "bedNo": "出院第 2 周",
                "date": "2026-10-30 14:20",
                "urgency": "yellow",  # red | yellow | green
                "urgencyLabel": "关注（黄）",
                "headline": "受冷空气降温影响，患者本人上报轻微气短且指氧略降至 91%",
                "patientOwnItems": ["[患者本人] 今天降温下楼慢走有点凉气进嗓子，轻微气短；心情 4/5，希望能确认是否需要临时加吸一次药。"],
                "familyProxyItems": ["[女儿 陈敏 代填补充] 昨晚夜里未憋醒，今日早晚吸入药均按时完成；已提醒爸爸这两天减少迎风出门。"],
                "blessingsCount": 1,
                "aiSuggestedAction": "建议责任护士今日下午致电复核静息指氧，提醒外出戴围巾护口鼻、切勿自行调大氧流量。",
                "status": "pending",  # pending | handled | adopted_nursing | adopted_map
                "handledNote": "",
            },
            {
                "id": "br_2",
                "patientId": "D40826",
                "patientName": "陈建国（老陈）",
                "bedNo": "普通 12 床",
                "date": "2026-10-18 16:40",
                "urgency": "green",
                "urgencyLabel": "平稳（绿）",
                "headline": "拔管转 12 床后精神愉悦，老伴与女婿同步反馈居家氧疗准备就绪",
                "patientOwnItems": ["[患者本人] 拔掉管子浑身轻快，喝了半碗小米粥，想早点学会大字吸药签回家。"],
                "familyProxyItems": ["[女婿 周明 代填/祝福] 家里制氧机滤网已洗净晾干，老伴正按护士要求准备记录本。"],
                "blessingsCount": 2,
                "aiSuggestedAction": "常规知晓即可，可将女婿洗滤网与老伴送小米粥的温情素材采纳入出院前旅程地图。",
                "status": "adopted_map",
                "handledNote": "已采纳入 10月18日 地图并完成科室终审发布",
            },
        ],
        # 医院后台实时警报队列
        "alerts": [
            {
                "id": "al_1",
                "patientId": "D40826",
                "patientName": "陈建国（老陈）",
                "bedNo": "出院随访第 2 周",
                "severity": "yellow",
                "title": "降温天指氧轻度波动预警（SpO2 91%）",
                "source": "出院 3 周居家打卡（患者本人提交）",
                "detectedSignals": ["静息指氧略低于 92% 基线", "冷空气诱发轻度气短"],
                "rawInput": "今天冷空气降温，下楼慢走有点凉气进嗓子，轻微气短，测指氧 91%。",
                "patientGuidance": "已向患者与家属推送防受凉保暖建议，提示半小时后静息复测指氧，如低于 88% 立即拨打 120。",
                "createdAt": "2026-10-30 14:21",
                "status": "open",
                "resolutionNote": "",
            },
        ],
        # 护士交接班记录
        "handoverLogs": [
            {
                "id": "ho_1",
                "fromNurse": "张晓梅（ICU 责任护士）",
                "toNurse": "王思涵（普通病房责任护士）",
                "reason": "患者顺利拔管脱机，由监 8 床转入普通 12 床",
                "time": "2026-10-18 11:00",
                "summaryCard": "高危提醒：Ⅱ型呼衰严禁自行调高氧流量，无药物过敏史；近 24h 物理重点：SBT 评估达标拔管，SpO2 97%；心理与日常重点：情绪 5/5 极开心，喜听京剧与小米粥，外孙风筝画请一并带至 12 床床旁。",
            },
        ],
        # 护士每日图文与 OCR 原始记录库（展示多模态沉淀）
        "nurseDailyLogs": [
            {
                "id": "ndl_1",
                "date": "2026-10-16 14:50",
                "nurseName": "张晓梅",
                "nursingProblem": "气道清除低效与拔管前焦虑",
                "nursingMeasure": "复查胸片炎症吸收后向患者展示对比图，协助翻身拍背排痰，播放老伴语音缓解思家焦虑",
                "dailyLifeLog": "中午老陈在写字板写下最想喝老伴熬的小米粥，下午听完语音笑得合不拢嘴",
                "mediaType": "photo_and_note",
                "ocrExtracted": "体温 36.6℃ / SpO2 95% / 肺部炎症较 10.14 明显消退，拟明日降呼吸机支持",
                "modelRouting": {"physical": "肺部炎症明显消退，SpO2 95%", "psychological": "思念老伴小米粥，听家音后焦虑显著下降"},
            },
        ],
        # 医疗 AI Agent 对话记录
        "agentMessages": [
            {
                "id": "ag_0",
                "role": "assistant",
                "text": "陈叔和家人们好！我是「呼吸守护助手」，已自动关联老陈的个人病历与出院三周居家记录。您现在处于平稳康复期（最近指氧 95%，日常保持低流量 1–2 升/分吸氧）。关于吸药、吸氧、呼吸操或任何不舒服，随时直接问我！",
                "urgency": "green",
                "createdAt": "2026-11-06 09:00",
                "disclaimer": "AI 照护参考，不替代医生面诊与处方调整",
            },
        ],
        # 仅科室管理层与反馈本人可见的医院改进建议（严格对责任护士屏蔽）
        "managementFeedbacks": [
            {
                "id": "mfb_seed_1",
                "patientId": "D40826",
                "patientName": "陈建国（化名）",
                "bedNo": "12 床",
                "authorUserId": "",
                "authorType": "family",
                "authorName": "女儿（陈敏）",
                "isAnonymous": False,
                "category": "病房环境",
                "satisfaction": 4,
                "content": "住院期间医护沟通都很耐心细致。提一个小建议：夜间走廊治疗车经过病房门口时滚轮声略明显，容易把刚睡着的老人惊醒。",
                "expectation": "希望病区治疗车能加装静音脚轮或夜间经过病房门口时放慢推行速度。",
                "status": "in_progress",
                "departmentReply": "感谢您的宝贵建议！科室已联动后勤总务科完成夜间降噪排查，本周内为呼吸病区全部治疗车更换静音硅胶脚轮，并在夜间巡视时段加强轻音管理。",
                "repliedBy": "陈主任",
                "repliedAt": "2026-10-19 10:20",
                "createdAt": "2026-10-18 19:40",
            },
        ],
    }

    # 第二例多病种示例：郭艳华（忠实还原用户上传的肺间质纤维化高龄泳道矩阵，且无慢阻肺换季虚线，验证 C9 通用病种适配！）
    guo_patient = {
        "id": "D40912",
        "name": "郭艳华（化名）",
        "nickname": "郭奶奶",
        "gender": "女",
        "age": 93,
        "bedNo": "21 床",
        "admissionDate": "2025-06-11",
        "dischargeDate": "2025-06-22",
        "isDischarged": True,
        "doctor": "石德龙",
        "assignedNurseId": "nurse_wang",
        "assignedNurseName": "王思涵",
        "avatar": "/assets/portraits/stardew_wife.png",
        "hasSeasonalRelapseRoute": False,
        "smokingHistory": "无吸烟史",
        "allergies": "青霉素可疑皮疹史（用药前务必核对！）",
        "highRiskAlerts": [
            "青霉素可疑皮疹过敏史（高危红标）",
            "93 岁超高龄多病共存：肺间质纤维化伴Ⅰ型呼衰、房颤、脑梗死、心包少量积液",
            "住院期间易发腹胀致膈肌上抬影响通气，需保持床头抬高 30°–45°",
        ],
        "chiefComplaint": "反复咳嗽、咳痰 13 年，气短 7 年，加重伴胸闷 19 小时",
        "diagnoses": [
            "1. 肺间质纤维化（伴两肺间质增生感染、Ⅰ型呼吸衰竭）",
            "2. 高血压病、心房颤动、脑梗死恢复期、心包少量积液",
        ],
        "pastHistory": "高血压病、脑梗死、心房颤动、乳腺癌、左肺结节、子宫肌瘤；累计第 28 次住院",
        "keyExams": "胸部 CT 示两肺间质增生伴感染、心影增大及心包少量积液；ECG 示房颤伴完全性右束支传导阻滞；血气示Ⅰ型呼衰",
        "currentMedications": [
            "居家低流量吸氧并持续指氧观察",
            "高蛋白、易消化、低糖分餐饮食，保持排便通畅防腹胀",
            "基础心血管与房颤规律用药（按出院单执行）",
        ],
        "familyAccounts": [
            {"id": "guo_son", "name": "郭长河", "relation": "儿子", "age": 66, "cohabiting": True, "portrait": "/assets/portraits/stardew_chen.png"},
            {"id": "guo_dtr", "name": "郭秀芬", "relation": "女儿", "age": 62, "cohabiting": False, "portrait": "/assets/portraits/stardew_daughter.png"},
        ],
        "genogram": {
            "g1": [],
            "g2": [{"id": "gg_p", "label": "郭奶奶", "age": "93岁", "gender": "F", "isPatient": True, "cohabiting": True}],
            "g3": [
                {"id": "gg_s", "label": "儿子", "age": "66岁", "gender": "M", "cohabiting": True, "keyCaregiver": True},
                {"id": "gg_d", "label": "女儿", "age": "62岁", "gender": "F", "keyCaregiver": True},
            ],
            "g4": [{"id": "gg_g", "label": "孙辈", "age": "30岁", "gender": "M", "note": "轮流探望情感慰藉"}],
        },
        "reviewState": {
            "status": "draft",
            "version": 1,
            "lastUpdatedAt": "2025-06-22 15:00",
            "nurseReviewedBy": "",
            "nurseReviewedAt": "",
            "deptApprovedBy": "",
            "deptApprovedAt": "",
            "changedNodeIds": [],
            "rejectReason": "",
        },
        "nurseSummary": "郭奶奶高龄坚强，第 28 次住院期间扛过了报病重与腹胀不适，子女和孙辈轮班细致陪伴。回家后请继续床头抬高、分餐易消化防腹胀！",
        "journeyNodes": [
            {
                "id": "g_1", "stage": 1, "stageName": "阶段一：初诊与长年反复", "badge": "确诊纤维化", "title": "1 2012年冬确诊肺间质纤维化",
                "date": "2012–2025", "image": "/assets/scenes/ct.png", "artMode": "watercolor",
                "summaryLines": ["受凉咳痰查出肺间质纤维化", "冬春反复发作，多病共存精细管理"],
                "physicalDetails": "合并高血压、脑梗、房颤等多病共管，累计住院 27 次。",
                "psychologicalDetails": "13 年慢病历程中时有疲惫无奈，但子女轮班陪伴给予很大力量。",
                "nursingNotes": "建立超高龄多病电子档案，重点简化日常服药流程。",
                "sourceType": "clinician", "sourceLabel": "科室建档", "moodScore": 2, "moodLabel": "疲惫无奈",
            },
            {
                "id": "g_2", "stage": 2, "stageName": "阶段二：急性加重与急诊入院", "badge": "急诊收治", "title": "2 6月11日收治 21 床",
                "date": "06.11", "image": "/assets/scenes/amb.png", "artMode": "watercolor",
                "summaryLines": ["夜间咳白痰气短伴胸闷心慌", "急诊胸部 CT 示两肺感染伴心包少量积液"],
                "physicalDetails": "中性粒细胞比率 87.10%↑，启动持续指氧监测与全面护理评估。",
                "psychologicalDetails": "憋闷紧张、不安期盼尽快查清缓解。",
                "nursingNotes": "开通熟识慢病老人急诊绿色分诊，快速直调既往病史。",
                "sourceType": "clinician", "sourceLabel": "急诊及病房记录", "moodScore": 2, "moodLabel": "憋闷紧张",
            },
            {
                "id": "g_3", "stage": 3, "stageName": "阶段三：呼吸支持与住院调治", "dayNum": 2, "badge": "无创通气", "title": "6月12日 血气示Ⅰ型呼衰报病重",
                "date": "06.12", "image": "/assets/scenes/niv.png", "artMode": "watercolor",
                "summaryLines": ["血气示Ⅰ型呼衰报病重，无创呼吸机辅助呼吸", "美罗培南抗感染、乙酰半胱氨酸祛痰"],
                "chenQuote": "戴上面罩心里有点怕，听大夫和孩子们说话稳住神",
                "physicalDetails": "全程监测 SpO2 与通气，高蛋白易消化低糖营养支持。",
                "psychologicalDetails": "面对报病重焦虑畏惧，护患心理安抚与家属紧密陪伴非常关键。",
                "nursingNotes": "高危警示：青霉素可疑过敏史，严密监测耐受度。",
                "sourceType": "clinician", "sourceLabel": "王思涵护士记录", "moodScore": 1, "moodLabel": "焦虑畏惧", "spo2": 89,
            },
            {
                "id": "g_4", "stage": 3, "stageName": "阶段三：呼吸支持与住院调治", "dayNum": 6, "badge": "腹胀处置", "title": "6月17日 抬高床头缓解腹胀压迫",
                "date": "06.17", "image": "/assets/scenes/day5.png", "artMode": "watercolor",
                "summaryLines": ["抬高床头 30°–45° 减轻膈肌压迫", "应用胃肠动力药并观察排便腹胀"],
                "chenQuote": "停了病重松了口气，肚子不胀了喘气顺当多啦",
                "physicalDetails": "复查生命体征平稳，加用复方嗜酸乳杆菌片调理肠道。",
                "psychologicalDetails": "稍缓又忧 → 腹胀好转后明显欣慰轻快。",
                "nursingNotes": "无创通气同步前置防腹胀体位管理。",
                "sourceType": "clinician", "sourceLabel": "王思涵护士记录", "moodScore": 4, "moodLabel": "欣慰轻快", "spo2": 94,
            },
            {
                "id": "g_5", "stage": 4, "stageName": "阶段四：居家康复与慢病随访", "badge": "平稳出院", "title": "6月22日 居家调理与定期随访",
                "date": "06.22", "image": "/assets/scenes/home.png", "artMode": "watercolor",
                "summaryLines": ["居家低流量吸氧、每日指氧观察", "高蛋白易消化低糖分餐、防呛咳防腹胀"],
                "physicalDetails": "责任护士定期电话随访，呼吸科门诊按期复查。",
                "psychologicalDetails": "子女孙辈陪伴与随访让老人心里有底、安心踏实。",
                "nursingNotes": "本病例不配置慢阻肺换季虚线，采用通用病种预警锚点监测。",
                "sourceType": "clinician", "sourceLabel": "王思涵护士随访", "moodScore": 5, "moodLabel": "安心踏实", "spo2": 95,
            },
        ],
        "swimlane": {
            "subtitle": "第 28 次住院 | 住院 12 天（2025-06-11 至 2025-06-22）",
            "macroStages": [
                {
                    "id": "gms1", "title": "初诊确诊与长年反复期", "color": "#527B96", "duration": "约 13 年（累计 27 次住院）",
                    "subStages": [
                        {"id": "gsub1", "title": "初诊确诊", "time": "2012年冬", "linkedNodeId": "g_1", "moodScore": 3, "moodLabel": "担忧疑惑", "moodNote": "查出肺纤维化"},
                        {"id": "gsub2", "title": "反复加重", "time": "2018–2025", "linkedNodeId": "g_1", "moodScore": 2, "moodLabel": "疲惫无奈", "moodNote": "冬春反复加重"},
                    ],
                    "clinicalTasks": ["受凉咳痰就诊，胸部 CT 确诊肺间质纤维化", "规范治疗缓解，合并高血压、脑梗、房颤多病共管", "既往左肺结节、乳腺癌、子宫肌瘤随诊与基础慢病用药维持"],
                    "patientNeeds": ["明确长年咳喘病因与肺纤维化进展规律", "减少冬春受凉诱发反复住院频次", "多病共存下的简化用药与日常照护指导"],
                    "difficulties": ["冬春受凉极易诱发反复加重（累计 28 次住院）", "93 岁高龄合并房颤、脑梗、高血压等多病共存", "长期活动受限与居家防复发照护负担重"],
                    "opportunities": "建立高龄多病电子档案与冬春防受凉提前预警",
                },
                {
                    "id": "gms2", "title": "急性加重与急诊入院", "color": "#387C9C", "duration": "约 19 小时至入院第 1 日",
                    "subStages": [
                        {"id": "gsub3", "title": "院外加重", "time": "6月10日21时", "linkedNodeId": "g_2", "moodScore": 2, "moodLabel": "憋闷紧张", "moodNote": "夜间胸闷反酸"},
                        {"id": "gsub4", "title": "急诊入院", "time": "6月11日", "linkedNodeId": "g_2", "moodScore": 2, "moodLabel": "不安期盼", "moodNote": "第28次住院"},
                    ],
                    "clinicalTasks": ["收治 21 床，急诊头胸 CT 示两肺间质增生伴感染及心包少量积液", "心电图示房颤、ST-T 异常、完全性右束支传导阻滞；中性粒 87.10%↑", "入院全面护理评估与血气初筛，启动持续指氧监测"],
                    "patientNeeds": ["尽快缓解夜间胸闷气短、心慌与反酸不适", "快速完成急诊 CT 及检验评估并顺利收治", "家属及时知晓高龄伴感染的真实病情风险"],
                    "difficulties": ["夜间急性起病，伴胸闷、心慌、反酸等复合症状", "超高龄合并脑梗、心包积液，检查耐受度低", "家属紧急送医与多科病史交接压力大"],
                    "opportunities": "开通熟识慢病老人急诊绿色分诊与既往病史直调",
                },
                {
                    "id": "gms3", "title": "呼吸支持与住院调治期", "color": "#A35243", "duration": "住院 12 天（6.11–6.22）",
                    "subStages": [
                        {"id": "gsub5", "title": "无创通气", "time": "6月12日", "linkedNodeId": "g_3", "moodScore": 1, "moodLabel": "焦虑畏惧", "moodNote": "Ⅰ型呼衰报病重"},
                        {"id": "gsub6", "title": "腹胀处置", "time": "6月17日", "linkedNodeId": "g_4", "moodScore": 3, "moodLabel": "稍缓又忧", "moodNote": "停病重但腹胀"},
                        {"id": "gsub7", "title": "好转出院", "time": "6月19–22日", "linkedNodeId": "g_5", "moodScore": 4, "moodLabel": "欣慰轻快", "moodNote": "腹胀喘好转"},
                    ],
                    "clinicalTasks": ["危重节点：血气示Ⅰ型呼衰报病重，无创呼吸机辅助呼吸", "美罗培南抗感染、乙酰半胱氨酸祛痰；抬高床头 30°–45° 减轻膈肌压迫", "高蛋白易消化低糖营养支持，6 月 22 日平稳出院完成宣教"],
                    "patientNeeds": ["改善缺氧憋喘，提高无创呼吸机佩戴舒适度与体位耐受", "及时缓解腹胀膈肌压迫，兼顾易消化高蛋白低糖营养摄入", "面对报病重获得医护通俗解释、心理安抚与家属紧密陪伴"],
                    "difficulties": ["气体交换障碍（Ⅰ型呼衰），无创通气耐受与报病重心理冲击大", "突发腹胀致膈肌上抬影响通气，叠加食欲减退与营养失调", "抗感染起效期间咳喘反复，患者易焦虑且家属轮班疲惫"],
                    "opportunities": "无创通气同步前置防腹胀体位管理，结合情绪疏导卡缓解病重焦虑",
                },
                {
                    "id": "gms4", "title": "居家康复与慢病随访期", "color": "#4E8272", "duration": "持续数月至长期慢病管理",
                    "subStages": [
                        {"id": "gsub8", "title": "居家调理", "time": "出院1–4周", "linkedNodeId": "g_5", "moodScore": 4, "moodLabel": "谨慎适应", "moodNote": "调饮食不敢大意"},
                        {"id": "gsub9", "title": "随访预警", "time": "长期随访", "linkedNodeId": "g_5", "moodScore": 5, "moodLabel": "安心踏实", "moodNote": "子女陪伴有底"},
                    ],
                    "clinicalTasks": ["居家低流量吸氧、每日指氧与呼吸观察", "高蛋白、易消化、低糖分餐饮食，保持排便通畅以防腹胀", "责任护士电话随访与呼吸科定期门诊复查"],
                    "patientNeeds": ["清晰的居家氧疗、饮食防腹胀及体位照护清单", "识别气短胸闷加重信号，畅通复诊与急诊通道", "子女照护减负指导与长期随访安全感"],
                    "difficulties": ["高龄居家吸氧、进食防腹胀与防呛咳执行难度高", "季节交替与受凉后再次急性加重再入院风险持续存在", "子女高龄化与家庭长期照护人力持续承压"],
                    "opportunities": "出院随身携带大字居家照护卡与护士定期电话回访闭环",
                },
            ],
            "symptomTracks": [
                {"label": "反复咳嗽、咳痰（白痰）、进行性气短与活动耐力下降", "tone": "warm", "span": [0, 4]},
                {"label": "胸闷心慌、乏力纳差、胃反酸 → Ⅰ型呼吸衰竭 → 腹胀致膈肌上抬影响通气", "tone": "alert", "span": [1, 3]},
                {"label": "食欲减退与营养失调风险、高龄反复病重焦虑情绪及防再发预警", "tone": "calm", "span": [1, 4]},
            ],
            "stakeholders": [
                {"group": "家人亲友", "name": "儿子、女儿、儿媳、女婿（全周期陪诊、病情沟通与生活照护）", "color": "#D2702C", "start": 0, "span": 4},
                {"group": "家人亲友", "name": "孙辈日常探望陪伴与情感慰藉", "color": "#E39B38", "start": 0, "span": 4},
                {"group": "医护人员", "name": "主管医生石德龙及呼吸与危重症医师团队", "color": "#0278C7", "start": 0, "span": 4},
                {"group": "医护人员", "name": "责任护士王思涵及病区护理团队（呼吸机监测、防腹胀与心理随访）", "color": "#3EADC4", "start": 1, "span": 3},
                {"group": "其他人员", "name": "院前急救、临床药师、营养支持与社区卫生服务人员", "color": "#2E8A72", "start": 1, "span": 3},
            ],
        },
        "postDischargeWeeks": [
            {"week": 1, "range": "06.23–06.29", "mood": "谨慎适应", "spo2Avg": 94, "summary": "分餐进食易消化半流质，饭后半坐位防腹胀，指氧平稳。", "status": "green"},
            {"week": 2, "range": "06.30–07.06", "mood": "逐步舒展", "spo2Avg": 95, "summary": "排便通畅无腹胀，夜里能平顺睡眠，孙辈周末探望开心。", "status": "green"},
            {"week": 3, "range": "07.07–07.13", "mood": "安心踏实", "spo2Avg": 95, "summary": "责任护士电话随访确认胸闷未反复，按期预约门诊。", "status": "green"},
        ],
        "postDischargeLogs": [],
        "blessings": [
            {"id": "gbl_1", "authorName": "女儿（郭秀芬）", "authorType": "family", "kind": "text", "content": "妈，咱慢慢养，家里饭菜都按护士说的软烂分餐做，您别着急！", "createdAt": "06.17 18:00", "pinnedToMap": True},
        ],
        "dailyBriefs": [
            {
                "id": "gbr_1",
                "patientId": "D40912",
                "patientName": "郭艳华（郭奶奶）",
                "bedNo": "21 床 / 居家随访",
                "date": "2025-07-02 10:15",
                "urgency": "green",
                "urgencyLabel": "平稳（绿）",
                "headline": "儿子代填居家饮食与指氧平稳，无腹胀或反酸加重",
                "patientOwnItems": [],
                "familyProxyItems": ["[儿子 郭长河 代填] 母亲今日精神不错，指氧 95%，坚持少食多餐饭后半坐位，无腹胀。"],
                "blessingsCount": 1,
                "aiSuggestedAction": "常规随访建档即可，继续留意防呛咳与排便通畅。",
                "status": "handled",
                "handledNote": "已查看并记录",
            },
        ],
        "alerts": [],
        "handoverLogs": [],
        "nurseDailyLogs": [],
        "agentMessages": [
            {
                "id": "gag_0",
                "role": "assistant",
                "text": "郭奶奶和家人们好！我是「呼吸守护助手」，已关联郭奶奶的肺间质纤维化多病共管档案。日常请重点留意低流量吸氧、分餐易消化防腹胀与防呛咳，有任何疑问随时问我。",
                "urgency": "green",
                "createdAt": "2025-06-23 09:00",
                "disclaimer": "AI 照护参考，不替代医生面诊与处方调整",
            },
        ],
        "managementFeedbacks": [],
    }

    return {
        "nurses": nurses,
        "patients": [chen_patient, guo_patient],
    }


# ==============================================================================
# 2. 持久化层（云端 Postgres 自动同步 / 本地开发 SQLite 自动回退）
# ==============================================================================
_APP_DB_INITIALIZED = False


def init_db(force: bool = False) -> None:
    global _APP_DB_INITIALIZED
    if _APP_DB_INITIALIZED and not force:
        return
    conn = get_db_connection()
    conn.execute("CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)")
    row = conn.execute("SELECT data FROM app_state WHERE id = 1").fetchone()
    if not row:
        seed = build_seed_data()
        ensure_published_snapshots(seed)
        conn.execute(
            "INSERT INTO app_state (id, data) VALUES (1, ?) ON CONFLICT(id) DO NOTHING",
            (json.dumps(seed, ensure_ascii=False),),
        )
    conn.commit()
    conn.close()
    init_auth_db()
    _APP_DB_INITIALIZED = True


def _normalize_specific_dates(state: dict[str, Any]) -> bool:
    """将历史数据库中“第 n 天 10月XX日”或“10.12”统一归一化为具体中文日期（如 10月12日）。"""
    changed = False
    for p in state.get("patients", []):
        for node in p.get("journeyNodes", []):
            title = str(node.get("title", ""))
            m = re.match(r"^第\s*\d+\s*天\s*(.+)$", title)
            if m:
                node["title"] = m.group(1).strip()
                changed = True
            dval = str(node.get("date", ""))
            dm = re.match(r"^(\d{1,2})\.(\d{1,2})$", dval)
            if dm:
                node["date"] = f"{int(dm.group(1))}月{int(dm.group(2))}日"
                changed = True
        for b in p.get("dailyBriefs", []):
            hn = str(b.get("handledNote", ""))
            if "第 7 天" in hn:
                b["handledNote"] = hn.replace("第 7 天", " 10月18日 ").replace("  ", " ")
                changed = True
    return changed


def load_state() -> dict[str, Any]:
    init_db()
    conn = get_db_connection()
    row = conn.execute("SELECT data FROM app_state WHERE id = 1").fetchone()
    conn.close()
    if not row:
        init_db(force=True)
        conn = get_db_connection()
        row = conn.execute("SELECT data FROM app_state WHERE id = 1").fetchone()
        conn.close()
    state = json.loads(row[0])
    changed = _normalize_specific_dates(state)
    unit_changed = False
    for p in state.get("patients", []):
        if ensure_node_review_fields(p):
            unit_changed = True
        if not p.get("characterBible"):
            p["characterBible"] = build_character_bible(p)
            unit_changed = True
        if "managementFeedbacks" not in p or (p.get("id") == "D40826" and len(p.get("managementFeedbacks", [])) == 0):
            if p.get("id") == "D40826":
                p["managementFeedbacks"] = [
                    {
                        "id": "mfb_seed_1",
                        "patientId": "D40826",
                        "patientName": p.get("name", "陈建国（化名）"),
                        "bedNo": p.get("bedNo", "12 床"),
                        "authorUserId": "",
                        "authorType": "family",
                        "authorName": "女儿（陈敏）",
                        "isAnonymous": False,
                        "category": "病房环境",
                        "satisfaction": 4,
                        "content": "住院期间医护沟通都很耐心细致。提一个小建议：夜间走廊治疗车经过病房门口时滚轮声略明显，容易把刚睡着的老人惊醒。",
                        "expectation": "希望病区治疗车能加装静音脚轮或夜间经过病房门口时放慢推行速度。",
                        "status": "in_progress",
                        "departmentReply": "感谢您的宝贵建议！科室已联动后勤总务科完成夜间降噪排查，本周内为呼吸病区全部治疗车更换静音硅胶脚轮，并在夜间巡视时段加强轻音管理。",
                        "repliedBy": "陈主任",
                        "repliedAt": "2026-10-19 10:20",
                        "createdAt": "2026-10-18 19:40",
                    }
                ]
            elif "managementFeedbacks" not in p:
                p["managementFeedbacks"] = []
            unit_changed = True
        if "isDischarged" not in p:
            if p.get("id") == "D40826":
                p["isDischarged"] = False
                if str(p.get("dischargeDate", "")).strip() == "2026-10-18":
                    p["dischargeDate"] = "在院中（预计 2026-10-18 出院）"
            else:
                dd = str(p.get("dischargeDate", "")).strip()
                p["isDischarged"] = bool(dd and ("在院" not in dd) and ("住院中" not in dd))
            unit_changed = True
        sync_patient_review_summary(p)
    if changed or unit_changed:
        save_state(state)
    return state


def save_state(state: dict[str, Any]) -> None:
    conn = get_db_connection()
    conn.execute(
        """
        INSERT INTO app_state (id, data) VALUES (1, ?)
        ON CONFLICT(id) DO UPDATE SET data = excluded.data
        """,
        (json.dumps(state, ensure_ascii=False),),
    )
    conn.commit()
    conn.close()


def find_patient(state: dict[str, Any], patient_id: str) -> dict[str, Any]:
    for p in state["patients"]:
        if p["id"] == patient_id:
            return p
    raise HTTPException(status_code=404, detail=f"未找到患者档案：{patient_id}")


# ==============================================================================
# 3. 临床安全兜底规则引擎 + 纯 Gemini 多模态/文本调用
# ==============================================================================
RED_KEYWORDS = [
    "叫不醒", "嗜睡", "迷糊", "胡言乱语", "烦躁", "发紫", "青紫", "口唇紫", "说话不成句",
    "大汗淋漓", "胸口剧痛", "胸痛", "憋喘加重", "喘不上气", "黄绿脓痰", "高热", "双脚水肿",
    "手抖头痛", "昏迷", "不想活", "放弃治疗",
]
YELLOW_KEYWORDS = [
    "降温", "受凉", "发冷", "气短", "略喘", "漏吸", "忘吸", "忘了吃药", "面罩压", "鼻梁疼",
    "痰多", "黄痰", "腹胀", "反酸", "失眠", "睡不着", "焦虑", "害怕", "调大氧", "调高流量", "4升", "5升",
]


def assess_clinical_risk(text: str, spo2: Optional[float] = None, oxygen_flow: Optional[float] = None) -> tuple[str, list[str], str]:
    """硬规则安全兜底，先于任何大模型执行，确保危重信号零漏判。"""
    signals: list[str] = []
    if spo2 is not None and spo2 < 88:
        signals.append(f"静息指氧饱和度低至 {spo2:g}%（低于 88% 送医红线）")
    if oxygen_flow is not None and oxygen_flow > 2.5:
        signals.append(f"吸氧流量 {oxygen_flow:g} 升/分偏高（Ⅱ型呼衰患者私自调大流量有二氧化碳潴留风险）")

    for kw in RED_KEYWORDS:
        if kw in text:
            signals.append(f"识别到危险信号关键词「{kw}」")

    if signals and (
        (spo2 is not None and spo2 < 88)
        or any(kw in text for kw in RED_KEYWORDS)
    ):
        guidance = (
            "【紧急红线警示】系统监测到高危呼吸/意识信号，请立刻拨打 120 送医！"
            "等待急救期间请让患者保持半坐位、维持低流量吸氧（1–2 升/分，切勿自行盲目调大流量），"
            "切勿把白天异常嗜睡当成“累了睡觉”，准备好出院旅程地图与当前药单！同时已秒级向医院后台发出红色警报。"
        )
        return "red", signals, guidance

    yellow_hits = [f"识别到关注信号「{kw}」" for kw in YELLOW_KEYWORDS if kw in text]
    if spo2 is not None and 88 <= spo2 < 92:
        yellow_hits.append(f"指氧 {spo2:g}% 略低于 92% 平稳线")
    if oxygen_flow is not None and oxygen_flow > 2.5:
        yellow_hits.append(f"氧流量 {oxygen_flow:g} 升/分偏高，建议回调至医嘱 1–2 升/分")

    if yellow_hits:
        guidance = (
            "【黄色波动提醒】监测到轻度指标或症状波动：建议立即坐下静息 15 分钟后复测指氧，"
            "核对今日早晚吸药是否按步骤完成并注意保暖防受凉；如指氧持续低于 88% 或憋喘不缓解请立刻就医。"
            "已同步向责任护士和医院后台发送黄色关注提醒。"
        )
        return "yellow", yellow_hits, guidance

    return "green", [], "今日指标与状态总体平稳，请继续规律低流量吸氧、按时吸药并坚持每天练缩唇呼吸，做得非常棒！"


def call_gemini_text(prompt: str, api_key: Optional[str]) -> Optional[str]:
    key = (api_key or os.environ.get("GEMINI_API_KEY") or "").strip()
    if not key:
        return None
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={key}"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.35, "maxOutputTokens": 650},
    }
    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=14) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            txt = "".join(p.get("text", "") for p in parts).strip()
            return txt or None
    except Exception:
        return None


def local_medical_agent_reply(patient: dict[str, Any], question: str, urgency: str, signals: list[str], guidance: str) -> str:
    q = question.strip()
    name = patient.get("nickname") or patient["name"]
    if urgency == "red":
        return (
            f"{guidance}\n\n"
            f"已关联 {name} 档案（诊断：{'；'.join(patient['diagnoses'])}；过敏史：{patient['allergies']}），"
            f"检测到：{'、'.join(signals)}。您也可以立刻点页面顶部「120 急救速查卡」照着念给急救医生听。"
        )
    if any(k in q for k in ("流量", "调大", "4升", "5升", "制氧机", "吸氧")):
        return (
            f"千万不要自行把制氧机调大流量哦！根据{name}的个人档案，本次住院曾有Ⅱ型呼吸衰竭与二氧化碳潴留风险。"
            f"正确的居家做法是：坚持低流量持续吸氧（1–2 升/分，每天不少于 15 小时）、远离明火、定期清洗滤网。"
            f"如果感觉憋气加重，请先静坐测指氧并联系医生评估，切勿自己拧高流量。"
        )
    if any(k in q for k in ("吸药", "漱口", "吸入", "发苦", "嘴里", "停药")):
        return (
            f"含激素的吸入药用完后一定要深漱口并吐掉，这样能有效预防口腔发干发苦或鹅口疮。\n"
            f"照着大字 1-2-3 步骤签来做最稳当：\n"
            f"1. 先远离吸口轻轻把肺里的气呼尽；\n"
            f"2. 含紧吸口深而稳地吸气，屏住呼吸 10 秒再慢呼；\n"
            f"3. 用清水深漱口（仰头咕噜几下后吐出）。记得平时觉得不喘也不能擅自停药哦。"
        )
    if any(k in q for k in ("呼吸", "缩唇", "锻炼", "慢走", "运动")):
        return (
            f"很推荐{name}每天坚持练「缩唇呼吸」和分段慢走：\n"
            f"1. 放松双肩，用鼻子平稳吸气 2 秒；\n"
            f"2. 嘴唇缩成吹口哨/吹蜡烛的小口，慢慢均匀呼气 4 秒（呼气时间是吸气的两倍）；\n"
            f"3. 下楼慢走 10–15 分钟分段歇气，只要静息或活动指氧低于 88% 或头晕就立刻坐下休息。"
        )
    if any(k in q for k in ("降温", "出门", "感冒", "换季", "受凉")):
        return (
            f"换季和冷空气降温是呼吸慢病最常见的波动诱因！建议{name}：\n"
            f"1. 降温大风天尽量在室内活动，必要出门戴好围巾和口罩保暖护口鼻；\n"
            f"2. 每天按时吸药、早晚测一次指氧记在本上或填进“出院 3 周续记”；\n"
            f"3. 如发现痰变黄绿粘稠、发烧或静息指氧跌破 88%，请立刻就医。"
        )
    if any(k in q for k in ("嗜睡", "犯困", "叫不醒", "头疼", "烦躁")):
        return (
            f"请高度警惕！对于有呼吸衰竭史的患者，白天异常嗜睡、迷糊、叫不醒、烦躁或头痛，可能是二氧化碳废气滞留的危险信号，"
            f"绝对不要当成“累了睡觉”！请立刻测指氧并联系 120 或急诊就医。"
        )
    return (
        f"已结合{name}的个人数据库（诊断：{patient['diagnoses'][0]}；过敏史：{patient['allergies']}；"
        f"当前用药：{'、'.join(patient['currentMedications'][:2])}）为您解答：\n"
        f"{guidance}\n"
        f"如果您是想咨询具体用药剂量调整，请以主治医生（{patient['doctor']}医生）门诊面诊意见为准；"
        f"您也可以直接告诉我此刻测得的指氧数值、痰液颜色或哪里不舒服，我帮您做初步风险筛查。"
    )


# ==============================================================================
# 4. Pydantic 请求模型
# ==============================================================================
class NewPatientReq(BaseModel):
    rawMedicalRecord: str = ""
    name: str = ""
    gender: str = "男"
    age: int = 65
    bedNo: str = "15 床"
    doctor: str = "李明远"
    assignedNurseId: str = "nurse_zhang"
    allergies: str = ""
    chiefComplaint: str = ""
    diagnosis1: str = ""
    diagnosis2: str = ""
    pastHistory: str = ""
    keyExams: str = ""
    hasSeasonalRelapseRoute: bool = False


class HandoverReq(BaseModel):
    patientId: str
    toNurseId: str
    reason: str


class NurseDailyEntryReq(BaseModel):
    patientId: str
    nurseName: str
    rawText: str = ""
    imageDataUrl: Optional[str] = None
    artMode: Literal["original", "watercolor"] = "watercolor"
    # 以下均为可选兼容字段，未传时完全由后台从 rawText + 图片自动识别抽取
    dayLabel: Optional[str] = None
    badge: Optional[str] = None
    nursingProblem: Optional[str] = None
    nursingMeasure: Optional[str] = None
    dailyLifeLog: Optional[str] = None
    ocrRawText: Optional[str] = None
    spo2: Optional[int] = None
    moodScore: Optional[int] = None


class PatientFamilySubmitReq(BaseModel):
    patientId: str
    submittedByType: Literal["patient", "family"]
    submittedByName: str
    relation: str = "本人"
    isPostDischarge: bool = False
    week: int = 2
    moodScore: int = 4
    moodText: str = ""
    needText: str = ""
    difficultyText: str = ""
    conditionText: str = ""
    spo2: Optional[float] = None
    oxygenFlow: Optional[float] = 1.5
    inhalerDone: bool = True
    sputum: str = "少量白痰"
    blessingKind: Optional[Literal["text", "audio", "image", "sticker"]] = None
    blessingText: str = ""
    blessingSticker: str = ""
    blessingImageUrl: Optional[str] = None
    blessingAudioUrl: Optional[str] = None
    blessingAudioDuration: Optional[str] = None


class BriefActionReq(BaseModel):
    patientId: str
    action: Literal["handled", "adopted_nursing", "adopted_map"]
    note: str = ""


class ReviewTransitionReq(BaseModel):
    patientId: str
    nodeId: Optional[str] = None
    actorRole: Literal["nurse", "department"]
    actorName: str
    decision: Literal["approve", "reject"]
    note: str = ""


class NodeUpdateReq(BaseModel):
    patientId: str
    nodeId: str
    title: Optional[str] = None
    badge: Optional[str] = None
    summaryLines: Optional[list[str]] = None
    chenQuote: Optional[str] = None
    artMode: Optional[Literal["original", "watercolor"]] = None
    image: Optional[str] = None
    deleteNode: bool = False


class NodeAiRewriteReq(BaseModel):
    patientId: str
    nodeId: str
    instruction: str


class AlertResolveReq(BaseModel):
    patientId: str
    actorName: str
    resolutionNote: str


class ManagementFeedbackSubmitReq(BaseModel):
    patientId: str
    category: str = "服务沟通"
    satisfaction: int = 4
    content: str
    expectation: str = ""
    isAnonymous: bool = False


class ManagementFeedbackReplyReq(BaseModel):
    patientId: str
    status: Literal["pending", "in_progress", "resolved"] = "resolved"
    departmentReply: str = ""


class DischargeStatusReq(BaseModel):
    isDischarged: bool
    dischargeDate: Optional[str] = None


class AgentChatReq(BaseModel):
    patientId: str
    senderRole: Literal["patient", "family", "nurse", "department"] = "patient"
    senderName: str = "老陈"
    message: str = ""
    sessionId: Optional[str] = None
    imageDataUrl: Optional[str] = None
    imageName: Optional[str] = None


class PasswordLoginReq(BaseModel):
    identifier: str
    password: str
    channel: Optional[Literal["clinician", "patient_family"]] = None
    rememberDays: int = 7


class OtpRequestReq(BaseModel):
    identifier: str


class OtpVerifyReq(BaseModel):
    identifier: str
    code: str
    rememberDays: int = 7


class QuickCodeLoginReq(BaseModel):
    code: str


class FamilyRegisterReq(BaseModel):
    inviteCode: str
    name: str
    relation: str = "家属"
    phone: str
    password: str
    cohabiting: bool = False


class ChangePasswordReq(BaseModel):
    oldPassword: str
    newPassword: str


class AdminCreateUserReq(BaseModel):
    role: Literal["department", "nurse", "family"]
    username: str
    displayName: str
    phone: str = ""
    password: str
    titleOrRelation: str = ""
    ward: str = "呼吸与危重症医学科"
    linkedPatientId: str = ""
    cohabiting: bool = False


class AdminResetPasswordReq(BaseModel):
    newPassword: str


class AdminUserStatusReq(BaseModel):
    status: Literal["active", "disabled"]


class CreateInviteReq(BaseModel):
    patientId: str
    relationHint: str = "家属"
    maxUses: int = 3
    validDays: int = 7


class CreateQuickCodeReq(BaseModel):
    patientId: str


# ==============================================================================
# 4.5 登录认证、亲属邀请注册与科室账号管理 API
# ==============================================================================
@app.get("/api/health")
def health() -> dict[str, Any]:
    init_db()
    return {
        "ok": True,
        "service": "pccm-journey-platform",
        "demoMode": DEMO_MODE,
        "storageMode": get_storage_mode(),
        "cloudSyncEnabled": is_postgres_enabled(),
        "time": now_str(),
    }


class DemoEnterReq(BaseModel):
    role: Literal["department", "nurse", "patient", "family"]


_DEMO_ROLE_USERNAME_MAP = {
    "department": "dept_admin",
    "nurse": "nurse_zhang",
    "patient": "D40826",
    "family": "fam_daughter",
}


@app.post("/api/auth/demo-enter")
def auth_demo_enter(req: DemoEnterReq, request: Request, response: Response) -> dict[str, Any]:
    """免明文密码暴露的一键演示模式入口：仅允许切换至内置 4 类示范角色并签发正常会话。"""
    init_db()
    target_username = _DEMO_ROLE_USERNAME_MAP.get(req.role)
    if not target_username:
        raise HTTPException(status_code=400, detail="无效的演示身份")
    conn = auth_conn()
    row = conn.execute("SELECT * FROM auth_users WHERE username = ?", (target_username,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="未找到对应的演示账号")
    user = serialize_user(row)
    raw_token, expires_at = create_session(
        user["id"],
        remember_days=1,
        user_agent=request.headers.get("user-agent", ""),
    )
    set_session_cookie(response, raw_token, remember_days=1)
    record_audit("LOGIN_DEMO", user, target=user["username"], detail=f"演示模式进入角色 {user['role']}")
    return {"ok": True, "user": user, "token": raw_token, "expiresAt": expires_at}


@app.get("/api/auth/demo-accounts")
def get_demo_accounts() -> dict[str, Any]:
    init_db()
    if not DEMO_MODE:
        raise HTTPException(status_code=404, detail="当前未启用演示快速填充模式")
    return {"ok": True, "demoMode": True, "accounts": get_demo_accounts_payload()}


@app.post("/api/auth/login")
def auth_login(req: PasswordLoginReq, request: Request, response: Response) -> dict[str, Any]:
    init_db()
    ident = req.identifier.strip()
    if not ident or not req.password:
        raise HTTPException(status_code=400, detail="请输入账号/手机号与密码")

    conn = auth_conn()
    row = conn.execute(
        "SELECT * FROM auth_users WHERE username = ? OR phone = ?",
        (ident, ident),
    ).fetchone()
    conn.close()

    if not row or not verify_password(req.password, row["password_hash"]):
        record_audit("LOGIN_FAILED", None, target=ident, detail="账号或密码校验未通过")
        raise HTTPException(status_code=401, detail="账号或密码不正确，请核对后重试")

    if row["status"] != "active":
        record_audit("LOGIN_BLOCKED", None, target=ident, detail="停用账号尝试登录")
        raise HTTPException(status_code=403, detail="该账号已被科室管理员停用，请联系呼吸与危重症医学科")

    user_role = row["role"]
    if req.channel == "clinician" and user_role not in ("department", "nurse"):
        raise HTTPException(status_code=403, detail="该账号为患者或家属账号，请切换至「患者与家属登录」通道")
    if req.channel == "patient_family" and user_role not in ("patient", "family"):
        raise HTTPException(status_code=403, detail="该账号为医护账号，请切换至「医护人员登录」通道")

    user = serialize_user(row)
    raw_token, expires_at = create_session(
        user["id"],
        remember_days=req.rememberDays,
        user_agent=request.headers.get("user-agent", ""),
    )
    set_session_cookie(response, raw_token, remember_days=req.rememberDays)
    record_audit("LOGIN_PASSWORD", user, target=user["username"], detail=f"角色 {user['role']} 密码登录成功")
    return {"ok": True, "user": user, "token": raw_token, "expiresAt": expires_at}


@app.post("/api/auth/otp/request")
def auth_otp_request(req: OtpRequestReq) -> dict[str, Any]:
    init_db()
    ident = req.identifier.strip()
    if not ident:
        raise HTTPException(status_code=400, detail="请输入绑定的手机号或住院号")

    conn = auth_conn()
    row = conn.execute(
        "SELECT * FROM auth_users WHERE phone = ? OR username = ?",
        (ident, ident),
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="未找到对应的患者或家属账号，请核对手机号或住院号")
    if row["status"] != "active":
        conn.close()
        raise HTTPException(status_code=403, detail="该账号当前已停用，请联系科室管理员")
    if row["role"] not in ("patient", "family"):
        conn.close()
        raise HTTPException(status_code=403, detail="医护人员请使用工号与密码在「医护人员登录」通道登录")

    code = f"{secrets.randbelow(900000) + 100000}"
    oid = f"otp_{secrets.token_hex(6)}"
    conn.execute(
        """
        INSERT INTO auth_otp_codes (id, purpose, target_key, code, user_id, expires_at, used, created_by, created_at)
        VALUES (?, 'login_otp', ?, ?, ?, ?, 0, 'self', ?)
        """,
        (oid, ident, code, row["id"], future_iso(minutes=5), now_iso()),
    )
    conn.commit()
    conn.close()

    delivery = sms_provider.send_otp(row["phone"] or row["username"], code)
    masked = mask_phone(row["phone"]) if row["phone"] else row["username"]
    return {
        "ok": True,
        "maskedTarget": masked,
        "displayName": row["display_name"],
        "expiresInSeconds": 300,
        "demoCode": delivery.get("demoCode"),
        "provider": delivery.get("provider"),
    }


@app.post("/api/auth/otp/verify")
def auth_otp_verify(req: OtpVerifyReq, request: Request, response: Response) -> dict[str, Any]:
    init_db()
    ident = req.identifier.strip()
    code = req.code.strip()
    if not ident or not code:
        raise HTTPException(status_code=400, detail="请输入手机号/住院号与 6 位验证码")

    conn = auth_conn()
    u_row = conn.execute(
        "SELECT * FROM auth_users WHERE phone = ? OR username = ?",
        (ident, ident),
    ).fetchone()
    if not u_row or u_row["status"] != "active":
        conn.close()
        raise HTTPException(status_code=401, detail="账号不存在或已停用")

    otp_row = conn.execute(
        """
        SELECT * FROM auth_otp_codes
        WHERE purpose = 'login_otp' AND user_id = ? AND code = ? AND used = 0
        ORDER BY created_at DESC LIMIT 1
        """,
        (u_row["id"], code),
    ).fetchone()
    if not otp_row or otp_row["expires_at"] < now_iso():
        conn.close()
        raise HTTPException(status_code=401, detail="验证码无效或已过期，请重新获取")

    conn.execute("UPDATE auth_otp_codes SET used = 1 WHERE id = ?", (otp_row["id"],))
    conn.commit()
    conn.close()

    user = serialize_user(u_row)
    raw_token, expires_at = create_session(
        user["id"],
        remember_days=req.rememberDays,
        user_agent=request.headers.get("user-agent", ""),
    )
    set_session_cookie(response, raw_token, remember_days=req.rememberDays)
    record_audit("LOGIN_OTP", user, target=user["username"], detail="验证码快捷登录成功")
    return {"ok": True, "user": user, "token": raw_token, "expiresAt": expires_at}


@app.post("/api/auth/quick-code/login")
def auth_quick_code_login(req: QuickCodeLoginReq, request: Request, response: Response) -> dict[str, Any]:
    """面向老年患者的 6 位家庭快捷登录口令（由家属或科室提前生成，免输入复杂账号密码）。"""
    init_db()
    code = re.sub(r"\s+", "", req.code.strip())
    if len(code) != 6 or not code.isdigit():
        raise HTTPException(status_code=400, detail="请输入 6 位数字家庭快捷口令")

    conn = auth_conn()
    row = conn.execute(
        """
        SELECT o.id AS otp_id, o.expires_at, o.used, u.*
        FROM auth_otp_codes o
        JOIN auth_users u ON u.id = o.user_id
        WHERE o.purpose = 'patient_quick_code' AND o.code = ?
        ORDER BY o.created_at DESC LIMIT 1
        """,
        (code,),
    ).fetchone()
    conn.close()

    if not row or row["used"] or row["expires_at"] < now_iso() or row["status"] != "active":
        raise HTTPException(status_code=401, detail="快捷口令无效或已过期，请让家属或责任护士重新生成")
    if row["role"] != "patient":
        raise HTTPException(status_code=403, detail="家庭快捷口令仅限患者本人端使用")

    user = serialize_user(row)
    raw_token, expires_at = create_session(
        user["id"],
        remember_days=14,
        user_agent=request.headers.get("user-agent", ""),
    )
    set_session_cookie(response, raw_token, remember_days=14)
    record_audit("LOGIN_QUICK_CODE", user, target=user["username"], detail="使用 6 位家庭快捷口令登录")
    return {"ok": True, "user": user, "token": raw_token, "expiresAt": expires_at}


@app.post("/api/auth/family/register")
def auth_family_register(req: FamilyRegisterReq, request: Request, response: Response) -> dict[str, Any]:
    """亲属凭邀请码自助实名注册并绑定患者关系，立即同步进入患者 FamilyAccount 列表。"""
    init_db()
    code = req.inviteCode.strip().upper()
    name = req.name.strip()
    relation = req.relation.strip() or "家属"
    phone = re.sub(r"\s+", "", req.phone.strip())
    pw = req.password.strip()

    if not code or not name or not phone or len(pw) < 6:
        raise HTTPException(status_code=400, detail="请完整填写邀请码、真实姓名、手机号与至少 6 位登录密码")

    conn = auth_conn()
    inv = conn.execute("SELECT * FROM family_invites WHERE code = ?", (code,)).fetchone()
    if not inv or inv["status"] != "active" or inv["expires_at"] < now_iso() or inv["used_count"] >= inv["max_uses"]:
        conn.close()
        raise HTTPException(status_code=400, detail="亲属邀请码无效、已过期或已达到绑定人数上限")

    dup = conn.execute("SELECT id FROM auth_users WHERE phone = ? OR username = ?", (phone, phone)).fetchone()
    if dup:
        conn.close()
        raise HTTPException(status_code=409, detail="该手机号已注册账号，请直接返回登录页登录")

    patient_id = inv["patient_id"]
    state = load_state()
    patient = find_patient(state, patient_id)

    fam_entity_id = f"fam_{secrets.token_hex(4)}"
    user_id = f"u_{fam_entity_id}"
    ts = now_iso()

    conn.execute(
        """
        INSERT INTO auth_users (
            id, username, phone, password_hash, role, display_name,
            title_or_relation, linked_entity_id, linked_patient_id,
            status, must_change_password, created_at, last_login_at
        ) VALUES (?, ?, ?, ?, 'family', ?, ?, ?, ?, 'active', 0, ?, '')
        """,
        (user_id, phone, phone, hash_password(pw), name, relation, fam_entity_id, patient_id, ts),
    )
    conn.execute("UPDATE family_invites SET used_count = used_count + 1 WHERE code = ?", (code,))
    conn.commit()
    new_row = conn.execute("SELECT * FROM auth_users WHERE id = ?", (user_id,)).fetchone()
    conn.close()

    # 同步写入患者档案中的实名亲属列表
    patient["familyAccounts"].append(
        {
            "id": fam_entity_id,
            "name": name,
            "relation": relation,
            "age": 38,
            "cohabiting": req.cohabiting,
            "portrait": "/assets/portraits/stardew_daughter.png",
        }
    )
    save_state(state)

    user = serialize_user(new_row)
    raw_token, expires_at = create_session(user["id"], remember_days=7, user_agent=request.headers.get("user-agent", ""))
    set_session_cookie(response, raw_token, remember_days=7)
    record_audit(
        "FAMILY_REGISTER",
        user,
        target=patient_id,
        detail=f"通过邀请码 {code} 实名绑定患者 {patient['name']}（关系：{relation}）",
    )
    return {"ok": True, "user": user, "token": raw_token, "expiresAt": expires_at}


@app.get("/api/auth/me")
def auth_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"ok": True, "user": user, "demoMode": DEMO_MODE}


@app.post("/api/auth/logout")
def auth_logout(
    request: Request,
    response: Response,
    authorization: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    token = extract_token_from_request(request, authorization)
    user = None
    if token:
        from auth import get_user_by_token
        user = get_user_by_token(token)
        revoke_token(token)
    clear_session_cookie(response)
    if user:
        record_audit("LOGOUT", user, target=user["username"], detail="用户安全退出登录")
    return {"ok": True}


@app.post("/api/auth/change-password")
def auth_change_password(
    req: ChangePasswordReq,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    if len(req.newPassword.strip()) < 6:
        raise HTTPException(status_code=400, detail="新密码长度至少需要 6 位")
    conn = auth_conn()
    row = conn.execute("SELECT password_hash FROM auth_users WHERE id = ?", (user["id"],)).fetchone()
    if not row or not verify_password(req.oldPassword, row["password_hash"]):
        conn.close()
        raise HTTPException(status_code=400, detail="当前原密码校验不正确")
    conn.execute(
        "UPDATE auth_users SET password_hash = ?, must_change_password = 0 WHERE id = ?",
        (hash_password(req.newPassword.strip()), user["id"]),
    )
    conn.commit()
    conn.close()
    cur_token = extract_token_from_request(request, authorization)
    revoke_all_user_sessions(user["id"], keep_token=cur_token)
    record_audit("PASSWORD_CHANGE", user, target=user["username"], detail="本人修改密码并注销其他设备会话")
    return {"ok": True}


@app.post("/api/auth/patient-quick-code")
def create_patient_quick_code(
    req: CreateQuickCodeReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """科室管理员、该患者责任护士或已绑定实名家属，均可为老年患者生成 6 位家庭快捷登录口令。"""
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p)
    if user["role"] not in ("department", "nurse", "family"):
        raise HTTPException(status_code=403, detail="仅科室管理员、责任护士或实名家属可生成患者快捷口令")

    conn = auth_conn()
    pat_user = conn.execute(
        "SELECT id FROM auth_users WHERE role = 'patient' AND linked_patient_id = ?",
        (p["id"],),
    ).fetchone()
    if not pat_user:
        conn.close()
        created = create_patient_auth_account(p["id"], p["name"], created_by=user["displayName"])
        record_audit("CREATE_QUICK_CODE", user, target=p["id"], detail="为患者生成 6 位家庭快捷口令")
        return {
            "ok": True,
            "patientId": p["id"],
            "patientName": p["name"],
            "quickCode": created["quickCode"],
            "expiresInHours": 168,
        }

    code = f"{secrets.randbelow(900000) + 100000}"
    conn.execute(
        """
        INSERT INTO auth_otp_codes (id, purpose, target_key, code, user_id, expires_at, used, created_by, created_at)
        VALUES (?, 'patient_quick_code', ?, ?, ?, ?, 0, ?, ?)
        """,
        (f"qc_{secrets.token_hex(5)}", p["id"], code, pat_user["id"], future_iso(days=1), user["displayName"], now_iso()),
    )
    conn.commit()
    conn.close()
    record_audit("CREATE_QUICK_CODE", user, target=p["id"], detail=f"为患者 {p['name']} 生成 24 小时快捷登录口令")
    return {
        "ok": True,
        "patientId": p["id"],
        "patientName": p["name"],
        "quickCode": code,
        "expiresInHours": 24,
    }


@app.get("/api/admin/users")
def admin_list_users(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可查看全科账号列表")
    conn = auth_conn()
    rows = conn.execute("SELECT * FROM auth_users ORDER BY role ASC, created_at DESC").fetchall()
    conn.close()
    return {"ok": True, "users": [serialize_user(r) for r in rows]}


@app.post("/api/admin/users")
def admin_create_user(
    req: AdminCreateUserReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可新建实名账号")
    username = req.username.strip()
    display_name = req.displayName.strip()
    phone = re.sub(r"\s+", "", req.phone.strip()) or None
    pw = req.password.strip()
    if not username or not display_name or len(pw) < 6:
        raise HTTPException(status_code=400, detail="请完整填写登录账号、真实姓名与至少 6 位初始密码")

    state = load_state()
    linked_entity_id = username
    linked_patient_id = req.linkedPatientId.strip()

    if req.role == "family":
        if not linked_patient_id:
            raise HTTPException(status_code=400, detail="创建家属账号时必须指定绑定的患者档案")
        patient = find_patient(state, linked_patient_id)
        linked_entity_id = f"fam_{secrets.token_hex(4)}"
    elif req.role == "nurse":
        linked_entity_id = username

    conn = auth_conn()
    dup = conn.execute(
        "SELECT id FROM auth_users WHERE username = ? OR (phone IS NOT NULL AND phone = ?)",
        (username, phone or "__none__"),
    ).fetchone()
    if dup:
        conn.close()
        raise HTTPException(status_code=409, detail="登录账号或手机号已被占用，请更换后重试")

    uid = f"u_{secrets.token_hex(5)}"
    ts = now_iso()
    conn.execute(
        """
        INSERT INTO auth_users (
            id, username, phone, password_hash, role, display_name,
            title_or_relation, linked_entity_id, linked_patient_id,
            status, must_change_password, created_at, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, '')
        """,
        (
            uid, username, phone, hash_password(pw), req.role, display_name,
            req.titleOrRelation.strip() or ("护师" if req.role == "nurse" else ("家属" if req.role == "family" else "科室管理员")),
            linked_entity_id, linked_patient_id, ts,
        ),
    )
    conn.commit()
    created_row = conn.execute("SELECT * FROM auth_users WHERE id = ?", (uid,)).fetchone()
    conn.close()

    if req.role == "nurse" and not any(n["id"] == linked_entity_id for n in state["nurses"]):
        state["nurses"].append(
            {
                "id": linked_entity_id,
                "name": display_name,
                "title": req.titleOrRelation.strip() or "护师（责任护士）",
                "ward": req.ward.strip() or "呼吸与危重症医学科",
                "status": "在岗",
            }
        )
        save_state(state)
    elif req.role == "family":
        patient = find_patient(state, linked_patient_id)
        patient["familyAccounts"].append(
            {
                "id": linked_entity_id,
                "name": display_name,
                "relation": req.titleOrRelation.strip() or "家属",
                "age": 40,
                "cohabiting": req.cohabiting,
                "portrait": "/assets/portraits/stardew_daughter.png",
            }
        )
        save_state(state)

    record_audit("ADMIN_CREATE_USER", user, target=username, detail=f"创建 {req.role} 账号：{display_name}")
    return {"ok": True, "user": serialize_user(created_row), "state": filter_state_for_user(state, user)}


@app.post("/api/admin/users/{user_id}/reset-password")
def admin_reset_password(
    user_id: str,
    req: AdminResetPasswordReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可重置账号密码")
    if len(req.newPassword.strip()) < 6:
        raise HTTPException(status_code=400, detail="重置后的新密码至少需要 6 位")
    conn = auth_conn()
    target = conn.execute("SELECT * FROM auth_users WHERE id = ?", (user_id,)).fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="目标账号不存在")
    conn.execute(
        "UPDATE auth_users SET password_hash = ?, must_change_password = 1 WHERE id = ?",
        (hash_password(req.newPassword.strip()), user_id),
    )
    conn.commit()
    conn.close()
    revoke_all_user_sessions(user_id)
    record_audit("ADMIN_RESET_PASSWORD", user, target=target["username"], detail=f"重置 {target['display_name']} 密码并强制下线旧会话")
    return {"ok": True}


@app.post("/api/admin/users/{user_id}/status")
def admin_toggle_user_status(
    user_id: str,
    req: AdminUserStatusReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可启用或停用账号")
    if user_id == user["id"] and req.status == "disabled":
        raise HTTPException(status_code=400, detail="不可停用当前正在登录的科室管理员账号")
    conn = auth_conn()
    target = conn.execute("SELECT * FROM auth_users WHERE id = ?", (user_id,)).fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="目标账号不存在")
    conn.execute("UPDATE auth_users SET status = ? WHERE id = ?", (req.status, user_id))
    conn.commit()
    updated = conn.execute("SELECT * FROM auth_users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    if req.status == "disabled":
        revoke_all_user_sessions(user_id)
    record_audit("ADMIN_TOGGLE_STATUS", user, target=target["username"], detail=f"账号状态更新为 {req.status}")
    return {"ok": True, "user": serialize_user(updated)}


@app.get("/api/admin/invites")
def admin_list_invites(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可查看亲属邀请码")
    conn = auth_conn()
    rows = conn.execute("SELECT * FROM family_invites ORDER BY created_at DESC").fetchall()
    conn.close()
    return {
        "ok": True,
        "invites": [
            {
                "code": r["code"],
                "patientId": r["patient_id"],
                "patientName": r["patient_name"],
                "relationHint": r["relation_hint"],
                "maxUses": r["max_uses"],
                "usedCount": r["used_count"],
                "expiresAt": r["expires_at"],
                "status": r["status"],
                "createdBy": r["created_by"],
                "createdAt": r["created_at"],
            }
            for r in rows
        ],
    }


@app.post("/api/admin/invites")
def admin_create_invite(
    req: CreateInviteReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可生成亲属绑定邀请码")
    state = load_state()
    p = find_patient(state, req.patientId)
    code = f"PCCM-{secrets.randbelow(9000) + 1000}"
    ts = now_iso()
    exp = future_iso(days=max(1, min(req.validDays, 30)))
    conn = auth_conn()
    conn.execute(
        """
        INSERT INTO family_invites (code, patient_id, patient_name, relation_hint, max_uses, used_count, expires_at, status, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, 0, ?, 'active', ?, ?)
        """,
        (code, p["id"], p["name"], req.relationHint.strip() or "家属", max(1, min(req.maxUses, 10)), exp, user["displayName"], ts),
    )
    conn.commit()
    conn.close()
    record_audit("CREATE_INVITE", user, target=p["id"], detail=f"生成亲属邀请码 {code}（{p['name']}）")
    return {
        "ok": True,
        "invite": {
            "code": code,
            "patientId": p["id"],
            "patientName": p["name"],
            "relationHint": req.relationHint.strip() or "家属",
            "maxUses": max(1, min(req.maxUses, 10)),
            "usedCount": 0,
            "expiresAt": exp,
            "status": "active",
            "createdBy": user["displayName"],
            "createdAt": ts,
        },
    }


@app.post("/api/admin/invites/{code}/revoke")
def admin_revoke_invite(code: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可作废亲属邀请码")
    conn = auth_conn()
    conn.execute("UPDATE family_invites SET status = 'revoked' WHERE code = ?", (code.upper(),))
    conn.commit()
    conn.close()
    record_audit("REVOKE_INVITE", user, target=code.upper(), detail="作废亲属邀请码")
    return {"ok": True}


@app.get("/api/admin/audit-logs")
def admin_audit_logs(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可查看安全审计日志")
    conn = auth_conn()
    rows = conn.execute("SELECT * FROM auth_audit_logs ORDER BY created_at DESC LIMIT 80").fetchall()
    conn.close()
    return {
        "ok": True,
        "logs": [
            {
                "id": r["id"],
                "actorName": r["actor_name"],
                "actorRole": r["actor_role"],
                "action": r["action"],
                "target": r["target"],
                "detail": r["detail"],
                "createdAt": r["created_at"],
            }
            for r in rows
        ],
    }


# ==============================================================================
# 5. 核心业务 API 路由（全部受登录会话与角色/患者级权限隔离保护）
# ==============================================================================
@app.get("/api/state")
def get_state(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    state = load_state()
    return filter_state_for_user(state, user)


@app.post("/api/reset-demo")
def reset_demo(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可重置演示数据库")
    seed = build_seed_data()
    ensure_published_snapshots(seed)
    save_state(seed)
    init_auth_db(force_reseed_demo=True)
    record_audit("RESET_DEMO", user, target="app_state", detail="重置演示病例数据与初始体验账号")
    return {"ok": True, "state": filter_state_for_user(seed, user)}


def _build_genogram_from_clues(
    name: str,
    gender: str,
    age: int,
    family_clues: list[dict[str, Any]],
) -> tuple[dict[str, list[dict[str, Any]]], list[dict[str, Any]]]:
    """根据 Step 1 抽取的真实亲属线索构建多代近亲家谱树形图与家属账号列表（不杜撰无证据亲属）。"""
    g1: list[dict[str, Any]] = []
    g2: list[dict[str, Any]] = [
        {
            "id": "gp_self",
            "label": re.sub(r"（化名）", "", name)[:3] or "患者",
            "age": f"{age}岁",
            "gender": "male" if gender == "男" else "female",
            "isPatient": True,
            "cohabiting": True,
        }
    ]
    g3: list[dict[str, Any]] = []
    g4: list[dict[str, Any]] = []
    family_accounts: list[dict[str, Any]] = []

    for idx, clue in enumerate(family_clues):
        rel = clue.get("relation", "家属")
        g_val = "male" if clue.get("gender") == "M" else "female"
        cid = f"gp_c_{idx + 1}"
        if rel in ("父亲", "母亲"):
            g1.append({"id": cid, "label": rel[:1], "gender": g_val, "deceased": bool(clue.get("deceased"))})
        elif rel in ("老伴", "兄弟姐妹"):
            g2.append({
                "id": cid,
                "label": rel,
                "age": clue.get("age", ""),
                "gender": g_val,
                "cohabiting": bool(clue.get("cohabiting") or rel == "老伴"),
            })
            if rel == "老伴":
                family_accounts.append({
                    "id": f"fam_spouse_{idx + 1}",
                    "name": "配偶（同住陪护）",
                    "relation": "老伴",
                    "age": max(25, age - 2),
                    "cohabiting": True,
                    "portrait": "/assets/portraits/stardew_wife.png",
                })
        elif rel in ("女儿", "儿子", "女婿", "儿媳"):
            g3.append({
                "id": cid,
                "label": rel,
                "age": clue.get("age", ""),
                "gender": g_val,
                "keyCaregiver": bool(clue.get("keyCaregiver")),
            })
            family_accounts.append({
                "id": f"fam_child_{idx + 1}",
                "name": f"患者{rel}",
                "relation": rel,
                "age": max(20, age - 28),
                "cohabiting": bool(clue.get("cohabiting")),
                "portrait": "/assets/portraits/stardew_daughter.png",
            })
        elif rel == "外孙":
            g4.append({"id": cid, "label": "孙辈", "age": clue.get("age", ""), "gender": g_val})

    if not family_accounts:
        family_accounts.append({
            "id": "fam_primary_1",
            "name": "主要陪护家属",
            "relation": "家属",
            "age": 42,
            "cohabiting": True,
            "portrait": "/assets/portraits/stardew_daughter.png",
        })
        if not g3:
            g3.append({"id": "gp_caregiver", "label": "陪护家属", "gender": "female", "keyCaregiver": True})

    return {"g1": g1, "g2": g2, "g3": g3, "g4": g4}, family_accounts


def analyze_and_rewrite_intake_with_llm(
    facts: dict[str, Any],
    nurse_name: str,
    api_key: Optional[str],
) -> dict[str, Any]:
    """
    Step 2：在 Step 1 纯代码确定性抽取硬事实之后，再交由大语言模型（纯 Gemini 2.5 Flash）
    执行语义推理、医学人文去术语改写、高危护理警示提炼与初始阶段拆解（未配 Key 时本地临床规则兜底）。
    铁律：Step 1 的硬事实（姓名、住院号、床号、过敏史、原检查数值）不可被大模型篡改。
    """
    diags_text = "；".join(facts["diagnoses"])
    meds_text = "；".join(facts["medications"]) if facts["medications"] else "按住院医嘱规律执行"
    prompt = (
        f"{LLM_HUMANITIES_RULES_PROMPT}\n"
        "你是呼吸与危重症医学科图形医学分析与人文改写引擎（Step 2）。\n"
        "以下是 Step 1 纯代码脚本已经锁定的确定性病历硬事实，请你严守事实零编造原则，仅输出合法 JSON（不要 markdown 代码块）：\n"
        '{"highRiskAlerts":["床旁高危护理警示1","高危护理警示2","高危护理警示3"],'
        '"chiefComplaintReadable":"适老精炼主诉（12-16字）",'
        '"nurseWelcomeSummary":"以责任护士第一人称写 40-55 字暖心入院小结",'
        '"initialNodes":['
        '{"stage":1,"badge":"4-6字词","title":"1 发病与就诊前经过","summaryLines":["10-14字短句1","10-14字短句2"],"physicalDetails":"身体与症状客观概括","psychologicalDetails":"就诊前生活与心理状态"},'
        '{"stage":2,"badge":"4-6字词","title":"2 入院检查与初步诊断","summaryLines":["10-14字短句1","10-14字短句2"],"physicalDetails":"诊断与检查摘要","psychologicalDetails":"入院后医患沟通与心情"}'
        ']}\n\n'
        f"【Step 1 锁定硬事实】\n"
        f"患者：{facts['name']}（{facts['gender']}，{facts['age']}岁，{facts['bedNo']}，入院日期 {facts['admissionDate']}）\n"
        f"药物过敏史：{facts['allergies']}\n"
        f"主诉：{facts['chiefComplaint']}\n"
        f"临床诊断：{diags_text}\n"
        f"既往史：{facts['pastHistory']}；危险因素：{facts['smokingHistory']}\n"
        f"主要检查：{facts['keyExams']}\n"
        f"当前用药/氧疗：{meds_text}\n"
        f"脱敏现病史原文：{facts['hpiText'] or facts['desensitizedRawText'][:260]}"
    )

    ai_raw = call_gemini_text(prompt, api_key)
    if ai_raw:
        try:
            cleaned = re.sub(r"^```(?:json)?|```$", "", ai_raw.strip(), flags=re.M).strip()
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict) and parsed.get("highRiskAlerts") and parsed.get("initialNodes"):
                return {
                    "analyzerEngine": "gemini-2.5-flash",
                    "usedGemini": True,
                    "highRiskAlerts": [sanitize_clinical_copy(x, max_len=48) for x in parsed["highRiskAlerts"][:4] if str(x).strip()],
                    "chiefComplaintReadable": sanitize_clinical_copy(parsed.get("chiefComplaintReadable") or facts["chiefComplaint"], max_len=24),
                    "nurseWelcomeSummary": sanitize_clinical_copy(parsed.get("nurseWelcomeSummary") or "", max_len=72),
                    "initialNodes": parsed["initialNodes"][:2],
                }
        except Exception:
            pass

    # 本地临床规则语义分析兜底（不调用外部模型也能完整产出高危警示与阶段一/二初始卡）
    alerts: list[str] = [f"药物过敏核查：{facts['allergies']}"]
    joined_diag = " ".join(facts["diagnoses"]) + " " + facts["keyExams"]
    if any(k in joined_diag for k in ("Ⅱ型呼吸衰竭", "二氧化碳", "PaCO2", "慢阻肺", "COPD")):
        alerts.append("二氧化碳潴留高危：严格低流量持续吸氧（1–2 升/分），严禁自行调大氧流量")
        alerts.append("密切观察神志变化：警惕白天异常嗜睡、烦躁、迷糊等废气滞留信号")
    elif any(k in joined_diag for k in ("间质", "纤维化", "哮喘")):
        alerts.append("活动后低氧风险：床旁备指氧监测，活动与洗漱分段休息，防受凉与过敏原刺激")
    else:
        alerts.append(f"重点专科监测：围绕「{facts['diagnoses'][0]}」落实指氧、痰液与体温动态观察")

    if facts["metrics"].get("spo2"):
        alerts.append(f"入院基础指氧：{facts['metrics']['spo2']}，持续监测氧合趋势")
    elif "过敏" in facts["allergies"] and "无" not in facts["allergies"]:
        alerts.append(f"床头醒目标识「{facts['allergies']}」，执行用药双人核对")

    initial_nodes = [
        {
            "stage": 1,
            "badge": "症状初现",
            "title": "1 发病经过与来院就诊",
            "summaryLines": [
                sanitize_clinical_copy(facts["chiefComplaint"], max_len=16),
                sanitize_clinical_copy(f"既往{facts['pastHistory']}", max_len=16) if "待补充" not in facts["pastHistory"] else "反复不适后在家属陪同下就医",
            ],
            "physicalDetails": sanitize_clinical_copy(facts["hpiText"] or f"主诉：{facts['chiefComplaint']}；既往史：{facts['pastHistory']}；危险因素：{facts['smokingHistory']}"),
            "psychologicalDetails": "就诊前因呼吸不适略感担忧，在家属陪伴下来院寻求明确诊治。",
        },
        {
            "stage": 2,
            "badge": "入院评估",
            "title": "2 入院检查与初步诊断",
            "summaryLines": [
                sanitize_clinical_copy(facts["diagnoses"][0], max_len=16),
                sanitize_clinical_copy(facts["keyExams"], max_len=16),
            ],
            "physicalDetails": sanitize_clinical_copy(f"临床诊断：{'；'.join(facts['diagnoses'])}。主要检查：{facts['keyExams']}。用药与氧疗：{meds_text}"),
            "psychologicalDetails": f"主管医生 {facts['doctor']} 与责任护士 {nurse_name} 已完成床旁沟通，帮助患者与家属逐步安心。",
        },
    ]

    return {
        "analyzerEngine": "local_clinical_analyzer",
        "usedGemini": False,
        "highRiskAlerts": alerts[:4],
        "chiefComplaintReadable": sanitize_clinical_copy(facts["chiefComplaint"], max_len=24),
        "nurseWelcomeSummary": sanitize_clinical_copy(
            f"{facts['nickname']}刚办好入院，我们会围绕{facts['diagnoses'][0]}一步步稳稳调理，有不舒服随时和{nurse_name}护士说，家人也可以每天一起记下点滴变化！",
            max_len=72,
        ),
        "initialNodes": initial_nodes,
    }


@app.post("/api/patients")
def create_patient(
    req: NewPatientReq,
    x_gemini_key: Optional[str] = Header(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department",), "仅科室管理员可执行新建患者建档")
    state = load_state()

    # Step 1：纯代码确定性病历抽取与脱敏（硬事实锁定，零 LLM 幻觉）
    facts = extract_medical_record_deterministic(
        req.rawMedicalRecord,
        overrides={
            "name": req.name,
            "gender": req.gender,
            "age": req.age,
            "bedNo": req.bedNo,
            "doctor": req.doctor,
            "allergies": req.allergies,
            "chiefComplaint": req.chiefComplaint,
            "diagnosis1": req.diagnosis1,
            "diagnosis2": req.diagnosis2,
            "pastHistory": req.pastHistory,
            "keyExams": req.keyExams,
            "hasSeasonalRelapseRoute": req.hasSeasonalRelapseRoute,
        },
    )

    # 若病历自带住院号与现有档案重号，则追加安全短后缀防覆盖
    new_id = facts["admissionId"]
    if any(p["id"] == new_id for p in state["patients"]):
        new_id = f"D{dt.datetime.now().strftime('%m%d%H%M')}"
    nurse = next((n for n in state["nurses"] if n["id"] == req.assignedNurseId), state["nurses"][0])

    # Step 2：大语言模型（纯 Gemini 2.5 Flash，未配 Key 时本地规则兜底）做语义推理、人文改写与初始阶段拆解
    analysis = analyze_and_rewrite_intake_with_llm(facts, nurse["name"], x_gemini_key)

    genogram, family_accounts = _build_genogram_from_clues(
        facts["name"], facts["gender"], facts["age"], facts["familyClues"]
    )
    formatted_diags = [f"{i + 1}. {dg}" for i, dg in enumerate(facts["diagnoses"])]
    meds = facts["medications"] or ["按呼吸与危重症医学科住院医嘱规律执行"]

    spo2_num = 94
    if facts["metrics"].get("spo2"):
        m_sp = re.search(r"(\d{2,3})", facts["metrics"]["spo2"])
        if m_sp:
            spo2_num = int(m_sp.group(1))

    built_nodes: list[dict[str, Any]] = []
    for idx, raw_n in enumerate(analysis["initialNodes"]):
        st_num = int(raw_n.get("stage", 1 if idx == 0 else 2))
        nid = f"{new_id}_init_{idx + 1}"
        built_nodes.append({
            "id": nid,
            "stage": st_num,
            "stageName": "阶段一：就诊前" if st_num == 1 else "阶段二：明确诊断与规范用药",
            "badge": sanitize_clinical_copy(raw_n.get("badge") or ("症状初现" if st_num == 1 else "入院评估"), max_len=8),
            "title": sanitize_clinical_copy(raw_n.get("title") or (f"{idx + 1} 入院建档与初步评估"), max_len=18),
            "date": "就诊前" if st_num == 1 else facts["admissionDate"][5:].replace("-", "月") + "日",
            "image": "/assets/scenes/night.png" if st_num == 1 else "/assets/scenes/consult.png",
            "artMode": "watercolor",
            "summaryLines": [sanitize_clinical_copy(x, max_len=18) for x in (raw_n.get("summaryLines") or [facts["chiefComplaint"]])[:3]],
            "physicalDetails": sanitize_clinical_copy(raw_n.get("physicalDetails") or f"临床诊断：{'；'.join(formatted_diags)}"),
            "psychologicalDetails": sanitize_clinical_copy(raw_n.get("psychologicalDetails") or "刚办理入院，等待医护与家属补充日常心声。"),
            "nursingNotes": f"过敏史：{facts['allergies']}；由 Step 1 确定性抽取 + Step 2 {'Gemini' if analysis['usedGemini'] else '本地临床'}解析建档。",
            "sourceType": "clinician",
            "sourceLabel": "科室建档（确定性抽取 + 语义解析）",
            "moodScore": 3,
            "moodLabel": "初入病房",
            "spo2": spo2_num if st_num == 2 else None,
            "reviewStatus": "draft",
            "nurseReviewedBy": "",
            "nurseReviewedAt": "",
            "deptApprovedBy": "",
            "deptApprovedAt": "",
            "rejectReason": "",
        })

    new_patient = {
        "id": new_id,
        "name": facts["name"],
        "nickname": facts["nickname"],
        "gender": facts["gender"],
        "age": facts["age"],
        "bedNo": facts["bedNo"],
        "admissionDate": facts["admissionDate"],
        "dischargeDate": "在院中",
        "isDischarged": False,
        "doctor": facts["doctor"],
        "assignedNurseId": nurse["id"],
        "assignedNurseName": nurse["name"],
        "avatar": "/assets/portraits/stardew_chen.png",
        "hasSeasonalRelapseRoute": facts["hasSeasonalRelapseRoute"],
        "smokingHistory": facts["smokingHistory"],
        "allergies": facts["allergies"],
        "highRiskAlerts": analysis["highRiskAlerts"],
        "chiefComplaint": analysis["chiefComplaintReadable"],
        "diagnoses": formatted_diags,
        "pastHistory": facts["pastHistory"],
        "keyExams": facts["keyExams"],
        "currentMedications": meds,
        "familyAccounts": family_accounts,
        "genogram": genogram,
        "reviewState": {
            "status": "draft",
            "version": 1,
            "lastUpdatedAt": now_str(),
            "nurseReviewedBy": "",
            "nurseReviewedAt": "",
            "deptApprovedBy": "",
            "deptApprovedAt": "",
            "changedNodeIds": [n["id"] for n in built_nodes],
            "rejectReason": "",
        },
        "nurseSummary": analysis["nurseWelcomeSummary"],
        "journeyNodes": built_nodes,
        "swimlane": {
            "subtitle": f"新建患者档案（{new_id} / {facts['bedNo']}）",
            "macroStages": [],
            "symptomTracks": [],
        },
        "postDischargeWeeks": [
            {"week": 1, "range": "出院第 1 周", "mood": "待续记", "spo2Avg": spo2_num, "summary": "出院后扫码即可继续填写居家指氧与用药情况。", "status": "green"},
            {"week": 2, "range": "出院第 2 周", "mood": "待续记", "spo2Avg": spo2_num, "summary": "记录活动耐力、吸药规律与换季保暖。", "status": "green"},
            {"week": 3, "range": "出院第 3 周", "mood": "待续记", "spo2Avg": spo2_num, "summary": "按约门诊复查并调整居家维持方案。", "status": "green"},
        ],
        "postDischargeLogs": [],
        "blessings": [],
        "dailyBriefs": [],
        "alerts": [],
        "handoverLogs": [],
        "nurseDailyLogs": [],
        "agentMessages": [
            {
                "id": f"ag_{new_id}_0",
                "role": "assistant",
                "text": f"{facts['name']}和家人们好！我是「呼吸守护助手」，已关联您的新档案（诊断：{facts['diagnoses'][0]}；过敏史：{facts['allergies']}）。住院及出院后有任何呼吸照护问题随时问我。",
                "urgency": "green",
                "createdAt": now_str(),
                "disclaimer": "AI 照护参考，不替代医生面诊与处方调整",
            },
        ],
        "managementFeedbacks": [],
    }
    new_patient["characterBible"] = build_character_bible(new_patient)
    for nd in new_patient["journeyNodes"]:
        nd["illustrationPrompt"] = build_scene_illustration_prompt(new_patient, nd, people_count=2)
    sync_patient_review_summary(new_patient)
    new_patient["swimlane"]["subtitle"] = f"新建患者档案（{new_id} / {facts['bedNo']}）"
    state["patients"].insert(0, new_patient)
    save_state(state)
    pat_auth = create_patient_auth_account(new_id, facts["name"], created_by=user["displayName"])
    record_audit(
        "CREATE_PATIENT",
        user,
        target=new_id,
        detail=f"两层解耦建档 {facts['name']}（Step1 脚本抽取 {facts['extractedFieldsCount']} 项硬事实 → Step2 {analysis['analyzerEngine']} 解析）",
    )
    return {
        "ok": True,
        "patient": new_patient,
        "extracted": facts,
        "analysis": analysis,
        "patientAuth": pat_auth,
        "state": filter_state_for_user(state, user),
    }


@app.post("/api/nurses/handover")
def nurse_handover(
    req: HandoverReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department", "nurse"), "仅科室管理员或当前责任护士可执行权限移交")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)
    target = next((n for n in state["nurses"] if n["id"] == req.toNurseId), None)
    if not target:
        raise HTTPException(status_code=404, detail="目标护士账号不存在")

    old_name = p["assignedNurseName"]
    latest_node = p["journeyNodes"][-1] if p["journeyNodes"] else {}
    pending_briefs = sum(1 for b in p["dailyBriefs"] if b["status"] == "pending")
    open_alerts = sum(1 for a in p["alerts"] if a["status"] == "open")

    summary_card = (
        f"高危提醒：{p['allergies']}；{p['highRiskAlerts'][0] if p['highRiskAlerts'] else '常规呼吸监护'}。"
        f"物理最新进展：{latest_node.get('title', '')}（{latest_node.get('badge', '')}）；"
        f"心理与照护待办：当前有 {pending_briefs} 份待读 AI 日报、{open_alerts} 条待处置预警，"
        f"地图审核状态为「{p['reviewState']['status']}」。"
    )
    p["assignedNurseId"] = target["id"]
    p["assignedNurseName"] = target["name"]
    log = {
        "id": f"ho_{int(dt.datetime.now().timestamp())}",
        "fromNurse": old_name,
        "toNurse": f"{target['name']}（{target['title']}）",
        "reason": req.reason or "排班换班权限移交",
        "time": now_str(),
        "summaryCard": summary_card,
    }
    p["handoverLogs"].insert(0, log)
    save_state(state)
    record_audit("NURSE_HANDOVER", user, target=p["id"], detail=f"{old_name} 移交至 {target['name']}（原因：{log['reason']}）")
    return {"ok": True, "handover": log, "state": filter_state_for_user(state, user)}


def extract_nurse_dual_models(
    raw_text: str, has_image: bool, next_day_num: int, api_key: Optional[str]
) -> dict[str, Any]:
    """
    严格职责解耦的护士每日日志处理流水线：
    - Step 1（100% 纯代码确定性抽取）：锁定具体日期、指氧 SpO2、体温、客观身体诊疗与护理事实句、基础生活事件，绝不由大模型篡改；
    - Step 2（大模型 `gemini-2.5-flash`，无 Key 时本地规则兜底）：基于 Step 1 锁定的事实专职做隐性情绪语义解析、人文关键词提炼与通俗患者短句改写。
    """
    txt = raw_text.strip()

    # ==========================================================================
    # Step 1：100% 纯代码确定性抽取（身体诊疗事实 + 体征指标 + 日期 + 生活事实基线）
    # ==========================================================================
    date_m = re.search(r"(\d{1,2}\s*月\s*\d{1,2}\s*日|\d{1,2}\.\d{1,2})", txt)
    date_str = date_m.group(1).replace(" ", "") if date_m else today_md()
    dm = re.match(r"^(\d{1,2})\.(\d{1,2})$", date_str)
    if dm:
        date_str = f"{int(dm.group(1))}月{int(dm.group(2))}日"
    locked_date_label = sanitize_clinical_copy(date_str, max_len=10)

    spo2_m = re.search(r"(?:SpO2|spo2|指氧|血氧)[^\d]{0,4}(\d{2,3})", txt)
    locked_spo2 = int(spo2_m.group(1)) if spo2_m else 95
    temp_m = re.search(r"(?:体温|T)[^\d]{0,3}(\d{2}(?:\.\d)?)", txt, re.I)
    locked_temp_str = f"{temp_m.group(1)}℃" if temp_m else "36.6℃"

    # 基础情绪基线（纯代码词典初判）
    if any(k in txt for k in ("开心", "高兴", "笑", "轻快", "痛快", "满面笑容")):
        base_mood_score, base_mood_label = 5, "开心"
    elif any(k in txt for k in ("踏实", "稳", "舒坦", "松快", "解闷", "香甜")):
        base_mood_score, base_mood_label = 4, "踏实"
    elif any(k in txt for k in ("害怕", "紧张", "发慌", "焦虑", "憋闷", "疼", "难受", "担心", "睡不着")):
        base_mood_score, base_mood_label = 2, "担忧"
    else:
        base_mood_score, base_mood_label = 3, "平稳"

    # 纯代码按句抽取客观身体/诊疗护理句与生活日常句
    clauses = [c.strip() for c in re.split(r"[。；;\n]+", txt) if c.strip()]
    phys_kw = (
        "指氧", "血氧", "SpO2", "体温", "呼吸", "痰", "吸氧", "面罩", "拍背",
        "查房", "复查", "肺", "抗感染", "调参", "拔管", "药", "血压", "心率",
        "护理", "CT", "血气", "分泌物", "咳嗽", "雾化", "缩唇",
    )
    psy_kw = (
        "吃", "肉夹馍", "小米", "粥", "探视", "来看望", "老伴", "女儿", "女婿",
        "小宝", "听戏", "画", "开心", "高兴", "思家", "想家", "情绪", "笑",
        "聊天", "热毛巾", "散步", "晒太阳", "踏实", "精神", "担心", "拖累",
    )

    phys_parts = [c for c in clauses if any(k in c for k in phys_kw)]
    psy_parts = [c for c in clauses if any(k in c for k in psy_kw)]
    if not phys_parts:
        phys_parts = [f"床旁生命体征监测平稳（指氧 {locked_spo2}%，体温 {locked_temp_str}）"]
    if not psy_parts:
        psy_parts = ["患者情绪总体平稳，配合当日照护安排"]

    ocr_note = "（已同步归档上传图片并执行 OCR/场景识别）" if has_image else ""
    locked_physical_model = sanitize_clinical_copy(
        "；".join(phys_parts) + f"（提取指标：SpO2 {locked_spo2}%、体温 {locked_temp_str}）" + ocr_note
    )

    # 本地兜底的心理总结与人文短句
    if "肉夹馍" in txt or "小米" in txt or "粥" in txt:
        fallback_badge = "暖心饮食与查房"
    elif "排痰" in txt or "缩唇" in txt:
        fallback_badge = "呼吸排痰锻炼"
    elif "探视" in txt or "看望" in txt or "老伴" in txt or "女儿" in txt:
        fallback_badge = "亲属探视陪伴"
    elif "听戏" in txt:
        fallback_badge = "听戏放松练气"
    elif "面罩" in txt or "调参" in txt:
        fallback_badge = "呼吸支持调护"
    else:
        fallback_badge = "每日照护记录"

    def clean_short(clause: str, limit: int = 24) -> str:
        subs = [s.strip() for s in re.split(r"[，,、]+", clause) if s.strip()]
        out = ""
        for s in subs:
            cand = f"{out}，{s}" if out else s
            if len(cand) <= limit:
                out = cand
            elif not out:
                out = s[:limit]
                break
            else:
                break
        return out or clause[:limit]

    fallback_psy_model = "；".join(psy_parts) + f"（情绪状态：{base_mood_score}/5 {base_mood_label}）"
    fallback_summary_lines = [
        clean_short(phys_parts[0], 24),
        clean_short(psy_parts[0], 24),
    ]
    quote_m = re.search(r"[“\"「]([^”\"」]{4,36})[”\"」]", txt)
    if quote_m:
        fallback_quote = clean_short(quote_m.group(1), 24)
    else:
        fallback_quote = clean_short(psy_parts[0], 22) if psy_parts else "今天配合照护，感觉稳当多了"

    # ==========================================================================
    # Step 2：大模型专职做「隐性情绪语义解析 + 医学人文改写」（严禁篡改 Step 1 客观事实）
    # ==========================================================================
    used_gemini = False
    final_badge = fallback_badge
    final_mood_score = base_mood_score
    final_mood_label = base_mood_label
    final_psy_model = fallback_psy_model
    final_summary_lines = fallback_summary_lines
    final_quote = fallback_quote

    ai_prompt = (
        f"{LLM_HUMANITIES_RULES_PROMPT}\n"
        "你是呼吸与危重症医学人文解析与改写助手。\n"
        "【以下客观身体与诊疗事实已由 Step 1 纯代码确定性抽取锁定，严禁篡改或重抽】：\n"
        f"- 日期：{locked_date_label}\n"
        f"- 体征数值：SpO2 {locked_spo2}%，体温 {locked_temp_str}\n"
        f"- 身体与诊疗事实：{locked_physical_model}\n\n"
        "请你仅负责「情绪与生活日常的深层语义解析 + 面向患者的温暖通俗改写」，严格输出合法 JSON（不要 markdown 代码块）：\n"
        '{"badge":"4-6字温和关键词","moodScore":4,"moodLabel":"开心/踏实/平稳/担忧",'
        '"psychologicalModel":"结合言外之意总结患者生活日常、陪伴与隐性情绪心声",'
        '"summaryLines":["给患者看的通俗短句1（10-14字）","给患者看的通俗短句2（10-14字）"],'
        '"chenQuote":"提炼一句温和的患者感受（10-14字）"}\n\n'
        f"护士上传原文：{txt or '上传了床旁护理与日常照片'}\n是否附带图片：{'是' if has_image else '否'}"
    )
    ai_raw = call_gemini_text(ai_prompt, api_key)
    if ai_raw:
        try:
            cleaned = re.sub(r"^```(?:json)?|```$", "", ai_raw.strip(), flags=re.M).strip()
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict) and (parsed.get("psychologicalModel") or parsed.get("summaryLines")):
                used_gemini = True
                if parsed.get("badge"):
                    final_badge = sanitize_clinical_copy(str(parsed["badge"]), max_len=8)
                if parsed.get("moodScore") is not None:
                    try:
                        final_mood_score = max(1, min(5, int(parsed["moodScore"])))
                    except Exception:
                        pass
                if parsed.get("moodLabel"):
                    final_mood_label = sanitize_clinical_copy(str(parsed["moodLabel"]), max_len=6)
                if parsed.get("psychologicalModel"):
                    final_psy_model = sanitize_clinical_copy(str(parsed["psychologicalModel"]))
                ai_lines = [
                    sanitize_clinical_copy(str(ln), max_len=16)
                    for ln in (parsed.get("summaryLines") or [])
                    if str(ln).strip()
                ][:3]
                if ai_lines:
                    final_summary_lines = ai_lines
                if parsed.get("chenQuote"):
                    final_quote = sanitize_clinical_copy(str(parsed["chenQuote"]), max_len=16)
        except Exception:
            pass

    return {
        "dateLabel": locked_date_label,
        "badge": sanitize_clinical_copy(final_badge, max_len=8),
        "spo2": locked_spo2,
        "temp": locked_temp_str,
        "moodScore": final_mood_score,
        "moodLabel": final_mood_label,
        "physicalModel": locked_physical_model,
        "psychologicalModel": sanitize_clinical_copy(final_psy_model),
        "summaryLines": [sanitize_clinical_copy(ln, max_len=16) for ln in final_summary_lines][:3],
        "chenQuote": sanitize_clinical_copy(final_quote, max_len=16),
        "extractionEngine": "deterministic_code",
        "analysisEngine": "gemini-2.5-flash" if used_gemini else "local_rules",
    }


@app.post("/api/nurse/daily-entry")
def nurse_daily_entry(
    req: NurseDailyEntryReq,
    x_gemini_key: Optional[str] = Header(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department", "nurse"), "仅科室管理员或责任护士可录入每日查房记录")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)
    snapshot_before_draft(p)
    actor_nurse_name = user["displayName"] if user["role"] == "nurse" else (req.nurseName or user["displayName"])

    day_nodes = [n for n in p["journeyNodes"] if n.get("stage") == 3]
    next_day_num = len(day_nodes) + 1

    merged_raw = req.rawText.strip() or "；".join(
        filter(None, [req.nursingProblem, req.nursingMeasure, req.dailyLifeLog, req.ocrRawText])
    )
    ext = extract_nurse_dual_models(merged_raw, bool(req.imageDataUrl), next_day_num, x_gemini_key)

    # 识别具体中文日期（例如 10月19日 / 10.19），没有则使用今天日期；每日日志仅单独生成当天旅程地图单元
    date_m = re.search(r"(\d{1,2})\s*月\s*(\d{1,2})\s*日", merged_raw)
    if not date_m:
        date_m = re.search(r"(?<!\d)(\d{1,2})\.(\d{1,2})(?!\d)", merged_raw)
    unit_date = f"{int(date_m.group(1))}月{int(date_m.group(2))}日" if date_m else today_md()

    final_title = req.dayLabel or ext["dateLabel"]
    final_badge = req.badge or ext["badge"]
    final_spo2 = req.spo2 if req.spo2 is not None else ext["spo2"]
    final_mood = req.moodScore if req.moodScore is not None else ext["moodScore"]

    # 若同一天已有待审核的独立单元则原地更新，否则新增一个独立的当日旅程地图单元（不影响历史已终审单元）
    existing_same_day = next(
        (
            n for n in p["journeyNodes"]
            if n.get("stage") == 3
            and n.get("date") == unit_date
            and n.get("reviewStatus", "published") != "published"
        ),
        None,
    )

    if existing_same_day is not None:
        new_node_id = existing_same_day["id"]
        existing_same_day.update({
            "badge": final_badge,
            "title": final_title,
            "image": req.imageDataUrl or existing_same_day.get("image") or "/assets/scenes/day6.png",
            "artMode": req.artMode,
            "summaryLines": ext["summaryLines"],
            "chenQuote": ext["chenQuote"],
            "physicalDetails": ext["physicalModel"],
            "psychologicalDetails": ext["psychologicalModel"],
            "nursingNotes": f"由 {actor_nurse_name} 上传每日查房记录，后台按代码抽取与人文解析两层解耦自动生成当日单元。",
            "sourceType": "clinician",
            "sourceLabel": f"{actor_nurse_name} 上传（当日独立单元）",
            "moodScore": final_mood,
            "moodLabel": ext["moodLabel"],
            "spo2": final_spo2,
            "reviewStatus": "draft",
            "nurseReviewedBy": "",
            "nurseReviewedAt": "",
            "deptApprovedBy": "",
            "deptApprovedAt": "",
            "rejectReason": "",
        })
        existing_same_day["illustrationPrompt"] = build_scene_illustration_prompt(p, existing_same_day, people_count=2)
        new_node = existing_same_day
    else:
        new_node_id = f"day_custom_{int(dt.datetime.now().timestamp())}"
        new_node = {
            "id": new_node_id,
            "stage": 3,
            "stageName": "阶段三：急性加重住院",
            "dayNum": next_day_num,
            "badge": final_badge,
            "title": final_title,
            "date": unit_date,
            "image": req.imageDataUrl or "/assets/scenes/day6.png",
            "artMode": req.artMode,
            "summaryLines": ext["summaryLines"],
            "chenQuote": ext["chenQuote"],
            "physicalDetails": ext["physicalModel"],
            "psychologicalDetails": ext["psychologicalModel"],
            "nursingNotes": f"由 {actor_nurse_name} 上传每日查房记录，后台按代码抽取与人文解析两层解耦自动生成当日单元。",
            "sourceType": "clinician",
            "sourceLabel": f"{actor_nurse_name} 上传（当日独立单元）",
            "moodScore": final_mood,
            "moodLabel": ext["moodLabel"],
            "spo2": final_spo2,
            "reviewStatus": "draft",
            "nurseReviewedBy": "",
            "nurseReviewedAt": "",
            "deptApprovedBy": "",
            "deptApprovedAt": "",
            "rejectReason": "",
        }
        new_node["illustrationPrompt"] = build_scene_illustration_prompt(p, new_node, people_count=2)
        p["journeyNodes"].append(new_node)

        # 同步在泳道矩阵表增加当天节点
        if len(p["swimlane"]["macroStages"]) >= 3:
            ms3 = p["swimlane"]["macroStages"][2]
            ms3["subStages"].append({
                "id": f"sub_{new_node_id}",
                "title": final_badge,
                "time": unit_date,
                "linkedNodeId": new_node_id,
                "moodScore": final_mood,
                "moodLabel": ext["moodLabel"],
                "moodNote": ext["chenQuote"][:10],
            })
            clean_phys = re.sub(r"^\d{1,2}\s*月\s*\d{1,2}\s*日[\s：:，,]*", "", ext["physicalModel"]).strip()
            clean_phys = re.sub(r"（提取指标：[^）]*）", "", clean_phys).strip(" ；;，,")
            ms3["clinicalTasks"].append(clean_phys[:36])

    p["nurseDailyLogs"].insert(0, {
        "id": f"ndl_{int(dt.datetime.now().timestamp())}",
        "date": now_str(),
        "nurseName": actor_nurse_name,
        "nursingProblem": ext["badge"],
        "nursingMeasure": ext["physicalModel"],
        "dailyLifeLog": ext["psychologicalModel"],
        "mediaType": "image_and_text" if req.imageDataUrl else "text",
        "ocrExtracted": f"SpO2 {final_spo2}% / 体温 {ext['temp']} / 心情 {final_mood}分",
        "modelRouting": {
            "physical": ext["physicalModel"],
            "psychological": ext["psychologicalModel"],
        },
    })

    # 仅将当天生成的这一单元置为待护士初审，不影响之前已终审投放的历史单元
    p["reviewState"]["version"] = p["reviewState"].get("version", 1) + 1
    p["reviewState"]["lastUpdatedAt"] = now_str()
    p["reviewState"]["rejectReason"] = ""
    sync_patient_review_summary(p)

    save_state(state)
    return {"ok": True, "node": new_node, "extracted": ext, "state": filter_state_for_user(state, user)}


@app.post("/api/patient-family/submit")
def patient_family_submit(
    req: PatientFamilySubmitReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("patient", "family"), "请使用患者本人或实名家属账号提交心情与居家打卡")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)

    if req.isPostDischarge and not bool(p.get("isDischarged", False)):
        raise HTTPException(
            status_code=403,
            detail="患者目前仍处于在院治疗阶段，出院居家随访暂未解锁（仅展示预览，不可填写），待医护确认办理出院后自动开启",
        )

    # 严格由服务端会话锁定本人与亲属代填身份，防止前端伪造
    auth_submit_type: Literal["patient", "family"] = "patient" if user["role"] == "patient" else "family"
    auth_submit_name = p["nickname"] if auth_submit_type == "patient" else user["displayName"]
    auth_relation = "本人" if auth_submit_type == "patient" else (user["titleOrRelation"] or "家属")

    combined = " ".join(filter(None, [req.moodText, req.needText, req.difficultyText, req.conditionText, req.blessingText]))
    urgency, signals, guidance = assess_clinical_risk(combined, req.spo2, req.oxygenFlow)

    source_tag = "[患者本人]" if auth_submit_type == "patient" else f"[家属代填：{auth_submit_name}（{auth_relation}）]"
    item_summary = f"{source_tag} 心情 {req.moodScore}/5"
    if req.conditionText:
        item_summary += f"，病情反馈：{req.conditionText}"
    if req.spo2 is not None:
        item_summary += f"，指氧 {req.spo2:g}%"
    if req.needText:
        item_summary += f"，需求：{req.needText}"
    if req.difficultyText:
        item_summary += f"，困难：{req.difficultyText}"
    if req.moodText:
        item_summary += f"，心声：{req.moodText}"

    # 1. 若有祝福则写入祝福墙（严格标注实名家属，支持真录音音频/照片/免费贴纸/文字）
    if req.blessingKind and (
        req.blessingText.strip()
        or req.blessingImageUrl
        or req.blessingAudioUrl
        or req.blessingKind == "sticker"
    ):
        default_copy = {
            "audio": "录制了一段亲属原声祝福",
            "image": "送上一张温暖照片与画作",
            "sticker": "送上一枚暖心祝福贴纸",
            "text": "送上一份温暖陪伴！",
        }.get(req.blessingKind, "送上一份温暖陪伴！")
        p["blessings"].insert(0, {
            "id": f"bl_{int(dt.datetime.now().timestamp())}",
            "authorName": f"{auth_relation}（{auth_submit_name}）" if auth_submit_type == "family" else f"{p['nickname']}本人",
            "authorType": auth_submit_type,
            "kind": req.blessingKind,
            "content": req.blessingText.strip() or default_copy,
            "audioDuration": (req.blessingAudioDuration or "15秒") if req.blessingKind == "audio" else None,
            "audioUrl": req.blessingAudioUrl if req.blessingKind == "audio" else None,
            "imageUrl": req.blessingImageUrl,
            "sticker": req.blessingSticker or "/assets/sticker_kite.jpg",
            "createdAt": now_str()[5:],
            "pinnedToMap": True,
        })

    # 2. 若为出院后 3 周提交，同步写入居家续记并滚动更新对应周次
    if req.isPostDischarge:
        log_entry = {
            "id": f"pdl_{int(dt.datetime.now().timestamp())}",
            "date": dt.datetime.now().strftime("%Y-%m-%d"),
            "week": req.week,
            "spo2": req.spo2 if req.spo2 is not None else 94,
            "oxygenFlow": req.oxygenFlow if req.oxygenFlow is not None else 1.5,
            "inhalerDone": req.inhalerDone,
            "sputum": req.sputum,
            "note": req.conditionText or req.moodText or "完成居家打卡",
            "submittedByType": auth_submit_type,
            "submittedByName": "本人" if auth_submit_type == "patient" else f"{auth_relation}（{auth_submit_name}）",
            "urgency": urgency,
            "aiVerdict": guidance,
        }
        p["postDischargeLogs"].insert(0, log_entry)
        for wk in p["postDischargeWeeks"]:
            if wk["week"] == req.week:
                if req.spo2 is not None:
                    wk["spo2Avg"] = round(req.spo2)
                wk["status"] = urgency
                wk["mood"] = {"red": "红线警示", "yellow": "轻度波动", "green": "平稳踏实"}[urgency]
                spo2_disp = f"{log_entry['spo2']:g}"
                wk["summary"] = f"{log_entry['submittedByName']}更新：指氧 {spo2_disp}%，{log_entry['sputum']}，{log_entry['note']}"

    # 3. 由 AI 简易整理生成「每日简报（带红/黄/绿紧急度）」提交给科室端与护士端查看！
    urgency_label = {"red": "紧急（红）", "yellow": "关注（黄）", "green": "平稳（绿）"}[urgency]
    headline = (
        f"高危异常！{'、'.join(signals[:2])}"
        if urgency == "red"
        else (f"需重点关注：{'、'.join(signals[:2])}" if urgency == "yellow" else f"{auth_submit_name}提交平稳日常与心理动态")
    )
    suggested_action = (
        "请立刻电话联系患者及家属，确认半坐位低流量吸氧并指导 120 急诊送医！"
        if urgency == "red"
        else ("建议责任护士今日查房或电话随访，回应患者困难并复核指氧与吸药。" if urgency == "yellow" else "常规知晓即可，可一键采纳温情素材进今日旅程地图。")
    )
    brief = {
        "id": f"br_{int(dt.datetime.now().timestamp())}",
        "patientId": p["id"],
        "patientName": p["name"],
        "bedNo": f"出院第 {req.week} 周" if req.isPostDischarge else p["bedNo"],
        "date": now_str(),
        "urgency": urgency,
        "urgencyLabel": urgency_label,
        "headline": headline,
        "patientOwnItems": [item_summary] if auth_submit_type == "patient" else [],
        "familyProxyItems": [item_summary] if auth_submit_type == "family" else [],
        "blessingsCount": 1 if req.blessingKind else 0,
        "aiSuggestedAction": suggested_action,
        "status": "pending",
        "handledNote": "",
    }
    p["dailyBriefs"].insert(0, brief)

    # 4. 红灯或黄灯警报：独立实时通道绕过审核，立即向患者端弹窗 + 向医院后台写入警报！
    created_alert = None
    if urgency in ("red", "yellow"):
        created_alert = {
            "id": f"al_{int(dt.datetime.now().timestamp())}",
            "patientId": p["id"],
            "patientName": p["name"],
            "bedNo": f"出院第 {req.week} 周" if req.isPostDischarge else p["bedNo"],
            "severity": urgency,
            "title": "送医红线紧急警报！" if urgency == "red" else "指标与症状波动关注提醒",
            "source": f"{'出院 3 周续记' if req.isPostDischarge else '院内每日提交'}（{source_tag}）",
            "detectedSignals": signals,
            "rawInput": combined or f"指氧 {req.spo2}%",
            "patientGuidance": guidance,
            "createdAt": now_str(),
            "status": "open",
            "resolutionNote": "",
        }
        p["alerts"].insert(0, created_alert)

    save_state(state)
    return {
        "ok": True,
        "urgency": urgency,
        "signals": signals,
        "guidance": guidance,
        "brief": brief,
        "alert": created_alert,
        "state": filter_state_for_user(state, user),
    }


@app.post("/api/daily-briefs/{brief_id}/action")
def handle_brief_action(
    brief_id: str,
    req: BriefActionReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department", "nurse"), "仅医护人员可处置每日简报")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)
    target = next((b for b in p["dailyBriefs"] if b["id"] == brief_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="未找到对应 AI 日报")

    target["status"] = req.action
    target["handledNote"] = req.note or {"handled": "医护已读并跟进", "adopted_nursing": "已引用转入今日护理记录", "adopted_map": "已采纳入今日旅程地图草稿"}[req.action]

    if req.action == "adopted_map":
        text_src = (target["patientOwnItems"] + target["familyProxyItems"] or [target["headline"]])[0]
        if p["journeyNodes"]:
            last = p["journeyNodes"][-1]
            snapshot_node_before_edit(last)
            last["psychologicalDetails"] = f"{last['psychologicalDetails']}；{text_src}"
            last["reviewStatus"] = "draft"
            last["nurseReviewedBy"] = ""
            last["nurseReviewedAt"] = ""
            last["deptApprovedBy"] = ""
            last["deptApprovedAt"] = ""
            last["rejectReason"] = ""
            p["reviewState"]["lastUpdatedAt"] = now_str()
            sync_patient_review_summary(p)

    save_state(state)
    return {"ok": True, "state": filter_state_for_user(state, user)}


@app.post("/api/review/transition")
def review_transition(
    req: ReviewTransitionReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department", "nurse"), "仅责任护士或科室管理员可执行逐日单元审核")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)
    ensure_node_review_fields(p)
    rs = p["reviewState"]
    ts = now_str()

    if req.nodeId:
        target_nodes = [n for n in p["journeyNodes"] if n["id"] == req.nodeId]
        if not target_nodes:
            raise HTTPException(status_code=404, detail="未找到对应的每日旅程地图单元")
    else:
        # 兼容未传 nodeId 的旧调用：仅处理当前待本角色审核的单元
        if user["role"] == "nurse":
            target_nodes = [n for n in p["journeyNodes"] if n.get("reviewStatus") == "draft"]
        else:
            target_nodes = [n for n in p["journeyNodes"] if n.get("reviewStatus") in ("draft", "nurse_reviewed")]

    for node in target_nodes:
        if user["role"] == "nurse":
            if req.decision == "approve":
                node["reviewStatus"] = "nurse_reviewed"
                node["nurseReviewedBy"] = user["displayName"]
                node["nurseReviewedAt"] = ts
                node["rejectReason"] = ""
                rs["nurseReviewedBy"] = user["displayName"]
                rs["nurseReviewedAt"] = ts
                record_audit("UNIT_NURSE_APPROVE", user, target=f"{p['id']}:{node['id']}", detail=f"初审通过 {node.get('date', '')} 单元「{node.get('badge', '')}」")
            else:
                node["reviewStatus"] = "draft"
                node["rejectReason"] = req.note or "护士暂存继续修改"
        else:
            if req.decision == "approve":
                node["reviewStatus"] = "published"
                node["deptApprovedBy"] = f"{user['displayName']}（呼吸与危重症医学科）"
                node["deptApprovedAt"] = ts
                node["rejectReason"] = ""
                node.pop("_publishedSnapshot", None)
                rs["deptApprovedBy"] = f"{user['displayName']}（呼吸与危重症医学科）"
                rs["deptApprovedAt"] = ts
                record_audit("UNIT_DEPT_PUBLISH", user, target=f"{p['id']}:{node['id']}", detail=f"终审投放 {node.get('date', '')} 单元「{node.get('badge', '')}」至患者/家属端")
            else:
                node["reviewStatus"] = "draft"
                node["nurseReviewedBy"] = ""
                node["nurseReviewedAt"] = ""
                node["rejectReason"] = req.note or "科室退回，请核对当日单元图文内容后再报"
                record_audit("UNIT_DEPT_REJECT", user, target=f"{p['id']}:{node['id']}", detail=f"退回 {node.get('date', '')} 单元「{node.get('badge', '')}」：{node['rejectReason']}")

    rs["lastUpdatedAt"] = ts
    sync_patient_review_summary(p)
    save_state(state)
    return {"ok": True, "reviewState": p["reviewState"], "updatedCount": len(target_nodes), "state": filter_state_for_user(state, user)}


@app.post("/api/nodes/update")
def update_node(
    req: NodeUpdateReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department", "nurse"), "仅医护人员可编辑旅程单元")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)
    ensure_node_review_fields(p)
    idx = next((i for i, n in enumerate(p["journeyNodes"]) if n["id"] == req.nodeId), None)
    if idx is None:
        raise HTTPException(status_code=404, detail="未找到旅程单元")

    if req.deleteNode:
        p["journeyNodes"].pop(idx)
    else:
        node = p["journeyNodes"][idx]
        snapshot_node_before_edit(node)
        if req.title is not None:
            node["title"] = sanitize_clinical_copy(req.title)
        if req.badge is not None:
            node["badge"] = sanitize_clinical_copy(req.badge, max_len=10)
        if req.summaryLines is not None:
            node["summaryLines"] = [sanitize_clinical_copy(s) for s in req.summaryLines if s.strip()]
        if req.chenQuote is not None:
            node["chenQuote"] = sanitize_clinical_copy(req.chenQuote, max_len=20)
        if req.artMode is not None:
            node["artMode"] = req.artMode
        if req.image is not None:
            node["image"] = req.image
        node["illustrationPrompt"] = build_scene_illustration_prompt(p, node, people_count=2)
        # 仅将该单个单元置为待护士初审，其余单元不受影响
        node["reviewStatus"] = "draft"
        node["nurseReviewedBy"] = ""
        node["nurseReviewedAt"] = ""
        node["deptApprovedBy"] = ""
        node["deptApprovedAt"] = ""
        node["rejectReason"] = ""

    p["reviewState"]["lastUpdatedAt"] = now_str()
    sync_patient_review_summary(p)
    save_state(state)
    return {"ok": True, "state": filter_state_for_user(state, user)}


@app.post("/api/nodes/ai-rewrite")
def ai_rewrite_node(
    req: NodeAiRewriteReq,
    x_gemini_key: Optional[str] = Header(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department", "nurse"), "仅医护人员可调用 AI 润色单元")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)
    ensure_node_review_fields(p)
    node = next((n for n in p["journeyNodes"] if n["id"] == req.nodeId), None)
    if not node:
        raise HTTPException(status_code=404, detail="未找到旅程单元")

    snapshot_node_before_edit(node)
    prompt = (
        f"{LLM_HUMANITIES_RULES_PROMPT}\n"
        f"你是北京大学医学部医学人文图形医学助手。请按医护指令改写下面患者旅程地图节点的短句文案，输出 2 行，每行 10–14 字。\n"
        f"原标题：{node['title']}\n原短句：{' / '.join(node['summaryLines'])}\n原临床背景：{node['physicalDetails']}\n"
        f"医护修改指令：{req.instruction}"
    )
    ai_out = call_gemini_text(prompt, x_gemini_key)
    if ai_out:
        new_lines = [sanitize_clinical_copy(ln.lstrip("-•1234567890.、 ").strip(), max_len=18) for ln in ai_out.splitlines() if ln.strip()][:3]
    else:
        inst = req.instruction
        if any(k in inst for k in ("通俗", "温柔", "温和", "去术语", "老人")):
            new_lines = [
                sanitize_clinical_copy(re.sub(r"BiPAP|PSV|SBT|SpO2|FEV1/FVC", "呼吸监测", node["summaryLines"][0]) + "（医护暖心守护）", max_len=18),
                "一步步稳稳调理，呼吸越来越轻松踏实",
            ]
        elif any(k in inst for k in ("精简", "缩短", "简短")):
            new_lines = [sanitize_clinical_copy(ln, max_len=14) for ln in node["summaryLines"][:2]]
        else:
            new_lines = [sanitize_clinical_copy(f"{node['summaryLines'][0]}（已按“{inst[:10]}”润色）", max_len=18)] + node["summaryLines"][1:2]

    node["summaryLines"] = new_lines
    node["illustrationPrompt"] = build_scene_illustration_prompt(p, node, people_count=2)
    node["reviewStatus"] = "draft"
    node["nurseReviewedBy"] = ""
    node["nurseReviewedAt"] = ""
    node["deptApprovedBy"] = ""
    node["deptApprovedAt"] = ""
    node["rejectReason"] = ""
    p["reviewState"]["lastUpdatedAt"] = now_str()
    sync_patient_review_summary(p)
    save_state(state)
    return {"ok": True, "node": node, "usedGemini": bool(ai_out), "state": filter_state_for_user(state, user)}


@app.get("/api/rules/manual")
def get_builtin_rules_manual(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """返回平台内置的《PCCM 患者旅程地图分步 AI 生成、逐日审核与 A3 打印合成规则手册 V2.0》。"""
    return {"ok": True, **get_rules_summary_payload()}


@app.get("/api/rules/swimlane-manual")
def get_builtin_swimlane_rules_manual(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """返回平台内置的《PCCM 患者旅程泳道矩阵表：文本抽取、双模型同步与结构化转换规则 V2.0》。"""
    require_role(user, ("department", "nurse"), "仅科室管理员与责任护士可查看泳道矩阵内部规则")
    return {"ok": True, **get_swimlane_rules_manual_payload()}


class SwimlaneExtractReq(BaseModel):
    rawText: str
    provenance: Literal["clinical", "research"] = "clinical"
    granularity: Literal["compact", "daily"] = "daily"


@app.get("/api/patients/{patient_id}/swimlane-matrix")
def get_patient_swimlane_matrix(
    patient_id: str,
    granularity: Literal["compact", "daily"] = "daily",
    provenance: Literal["clinical", "research"] = "clinical",
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """实时按 V2.0 规则同源派生患者结构化泳道矩阵 JSON + 8 项程序化自动质检报告（严格仅医护可见）。"""
    require_role(user, ("department", "nurse"), "泳道矩阵表属于临床内部专业视图，仅科室端与护士端可见")
    state = load_state()
    p = find_patient(state, patient_id)
    check_patient_access(user, p)
    res = build_structured_swimlane_matrix(p, granularity=granularity, provenance=provenance)
    return {"ok": True, **res}


@app.get("/api/patients/{patient_id}/swimlane-matrix/export")
def export_patient_swimlane_matrix(
    patient_id: str,
    format: Literal["xlsx", "csv", "png"] = "xlsx",
    granularity: Literal["compact", "daily"] = "daily",
    provenance: Literal["clinical", "research"] = "clinical",
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    """将实时构建的患者泳道矩阵表导出为 XLSX / CSV / 高清 PNG（严格仅医护可见）。"""
    require_role(user, ("department", "nurse"), "泳道矩阵表属于临床内部专业视图，仅科室端与护士端可导出")
    state = load_state()
    p = find_patient(state, patient_id)
    check_patient_access(user, p)
    res = build_structured_swimlane_matrix(p, granularity=granularity, provenance=provenance)
    matrix = res["matrix"]
    safe_name = re.sub(r'[\\/:*?"<>|\s]+', "", str(p.get("name") or patient_id)) or patient_id

    if format == "xlsx":
        payload = export_swimlane_xlsx(matrix)
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ext = "xlsx"
    elif format == "csv":
        payload = export_swimlane_csv(matrix)
        media_type = "text/csv; charset=utf-8"
        ext = "csv"
    else:
        payload = export_swimlane_png(matrix)
        media_type = "image/png"
        ext = "png"

    filename = f"{safe_name}_全周期旅程泳道矩阵.{ext}"
    encoded_name = urllib.parse.quote(filename)
    return Response(
        content=payload,
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename=\"swimlane.{ext}\"; filename*=UTF-8''{encoded_name}",
            "Cache-Control": "no-store",
        },
    )


@app.post("/api/patients/{patient_id}/swimlane-matrix/extract")
def extract_text_into_swimlane_matrix(
    patient_id: str,
    req: SwimlaneExtractReq,
    x_gemini_key: Optional[str] = Header(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """
    严格职责解耦的泳道文本处理流水线：
    - Step 1（100% 纯代码确定性脚本）：完成隐私脱敏、客观诊疗/用药/指标抽取、症状事实抽取与阶段判定，大模型严禁篡改；
    - Step 2（大模型 `gemini-2.5-flash`，无 Key 时本地规则兜底）：基于 Step 1 锁定的事实专职执行患者需求解析、痛点分析、改进机会提炼与温和改写。
    """
    require_role(user, ("department", "nurse"), "仅科室管理员与责任护士可从原始文本更新泳道矩阵")
    raw = (req.rawText or "").strip()
    if len(raw) < 6:
        raise HTTPException(status_code=400, detail="请粘贴至少 6 个字的病历、护理记录或访谈文本")

    state = load_state()
    p = find_patient(state, patient_id)
    check_patient_access(user, p, write=True)

    # ==========================================================================
    # Step 1：100% 纯代码确定性抽取（阶段定位 + 客观诊疗措施 + 客观症状事实）
    # ==========================================================================
    facts = extract_medical_record_deterministic(raw)

    if any(k in raw for k in ("出院", "居家", "随访", "回家", "复诊")):
        locked_stage_idx = 3
    elif any(k in raw for k in ("住院", "呼吸机", "插管", "病重", "ICU", "查房", "吸氧", "床头", "抗感染")):
        locked_stage_idx = 2
    elif any(k in raw for k in ("急诊", "抢救", "转入", "入院")):
        locked_stage_idx = 1
    else:
        locked_stage_idx = 0

    med_snip = "、".join(facts["medications"][:2]) if facts["medications"] else ""
    metric_snip = "，".join(f"{k} {v}" for k, v in list(facts["metrics"].items())[:2])
    # 从原文中纯代码提取客观处置动作句
    action_sentences = [
        seg.strip()
        for seg in re.split(r"[。；！\n]+", facts["desensitizedRawText"])
        if seg.strip()
        and any(
            kw in seg
            for kw in ("予", "改用", "停", "抬高", "吸氧", "雾化", "抗感染", "复查", "监测", "拔管", "脱机", "查房", "使用")
        )
    ]
    if action_sentences:
        locked_clinical_task = normalize_medical_symbols(action_sentences[0])[:32]
    else:
        combined_fact = "；".join(filter(None, [med_snip, metric_snip])) or facts["chiefComplaint"][:24]
        locked_clinical_task = normalize_medical_symbols(combined_fact)[:32]
    locked_symptom_update = normalize_medical_symbols(facts["chiefComplaint"])[:36]

    # ==========================================================================
    # Step 2：大模型专职做「分析、解析与改写」（只输出需求/痛点/机会，不篡改 Step 1 客观事实）
    # ==========================================================================
    used_gemini = False
    ai_prompt = (
        f"{SWIMLANE_GEMINI_SYSTEM_PROMPT}\n\n"
        f"当前患者已有档案：{p['name']}（{p['gender']}，{p['age']}岁，{p['bedNo']}，诊断：{'；'.join(p['diagnoses'])}）。\n"
        f"【以下硬事实已由 Step 1 代码脚本锁定，严禁篡改或重抽】：\n"
        f"- 阶段索引：{locked_stage_idx}\n"
        f"- 客观诊疗事实：{locked_clinical_task}\n"
        f"- 客观症状事实：{locked_symptom_update}\n"
        f"- 抽取指标：{facts['metrics']}，用药：{facts['medications']}\n\n"
        "请你仅负责「语义分析、痛点解析与人文改写」，不要输出诊疗/数值抽取字段，严格输出合法 JSON（不要 markdown 代码块）：\n"
        '{"patientNeed":"≤24字深度解析患者潜在诉求与心理需求","difficulty":"≤24字提炼临床或照护痛点阻力",'
        '"opportunity":"≤32字给出医院服务或人文改进机会"}\n\n'
        f"新增脱敏文本：{facts['desensitizedRawText'][:600]}"
    )
    ai_raw = call_gemini_text(ai_prompt, x_gemini_key)
    parsed_analysis: dict[str, Any] | None = None
    if ai_raw:
        try:
            cleaned = re.sub(r"^```(?:json)?|```$", "", ai_raw.strip(), flags=re.M).strip()
            obj = json.loads(cleaned)
            if isinstance(obj, dict) and (obj.get("patientNeed") or obj.get("difficulty") or obj.get("opportunity")):
                parsed_analysis = obj
                used_gemini = True
        except Exception:
            parsed_analysis = None

    if not parsed_analysis:
        parsed_analysis = {
            "patientNeed": "希望症状尽快缓解，清晰了解每步检查与用药安排",
            "difficulty": normalize_medical_symbols(f"围绕{facts['diagnoses'][0]}存在照护与症状波动阻力")[:26],
            "opportunity": "强化床旁可视化沟通与规范随访交接",
        }

    parsed_inc = {
        "targetStageIndex": locked_stage_idx,
        "clinicalTask": locked_clinical_task,
        "symptomUpdate": locked_symptom_update,
        "patientNeed": normalize_medical_symbols(str(parsed_analysis.get("patientNeed", "")))[:28],
        "difficulty": normalize_medical_symbols(str(parsed_analysis.get("difficulty", "")))[:28],
        "opportunity": normalize_medical_symbols(str(parsed_analysis.get("opportunity", "")))[:38],
    }

    ms_list = (p.get("swimlane") or {}).get("macroStages") or []
    t_idx = max(0, min(len(ms_list) - 1, locked_stage_idx)) if ms_list else 0
    if ms_list:
        target_ms = ms_list[t_idx]
        ct = parsed_inc["clinicalTask"]
        if ct and ct not in target_ms.get("clinicalTasks", []):
            target_ms.setdefault("clinicalTasks", []).insert(0, ct)
        pn = parsed_inc["patientNeed"]
        if pn and pn not in target_ms.get("patientNeeds", []):
            target_ms.setdefault("patientNeeds", []).insert(0, pn)
            target_ms["patientNeeds"] = target_ms["patientNeeds"][:3]
        df = parsed_inc["difficulty"]
        if df and df not in target_ms.get("difficulties", []):
            target_ms.setdefault("difficulties", []).insert(0, df)
            target_ms["difficulties"] = target_ms["difficulties"][:3]
        if parsed_inc["opportunity"]:
            target_ms["opportunities"] = parsed_inc["opportunity"]

    save_state(state)
    record_audit(
        "SWIMLANE_EXTRACT",
        user,
        target=p["id"],
        detail=f"泳道两层解耦入表（Step1 纯代码抽取 → Step2 {'gemini-2.5-flash' if used_gemini else 'local_rules'} 分析改写，口径：{req.provenance}）",
    )
    built = build_structured_swimlane_matrix(p, granularity=req.granularity, provenance=req.provenance)
    return {
        "ok": True,
        "usedGemini": used_gemini,
        "extractionEngine": "deterministic_code",
        "analysisEngine": "gemini-2.5-flash" if used_gemini else "local_rules",
        "extractedFactsCount": facts["extractedFieldsCount"],
        "appliedSummary": parsed_inc,
        **built,
        "state": filter_state_for_user(state, user),
    }


@app.get("/api/patients/{patient_id}/a3-preflight")
def get_patient_a3_preflight(
    patient_id: str,
    scope: Literal["published", "all"] = "published",
    postDischargeMode: Literal["filled", "blank"] = "filled",
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """执行手册 6.5 规定的 8 项打印前自动 QA 自检（Pre-Flight Check）。"""
    state = load_state()
    p = find_patient(state, patient_id)
    check_patient_access(user, p)
    ensure_node_review_fields(p)
    include_unapproved = (scope == "all") and user["role"] in ("department", "nurse")
    render_patient = copy.deepcopy(p)
    if not include_unapproved:
        pub_nodes: list[dict[str, Any]] = []
        for n in p.get("journeyNodes", []):
            if n.get("reviewStatus", "published") == "published":
                cp = copy.deepcopy(n)
                cp.pop("_publishedSnapshot", None)
                pub_nodes.append(cp)
            elif isinstance(n.get("_publishedSnapshot"), dict):
                snap = copy.deepcopy(n["_publishedSnapshot"])
                snap["reviewStatus"] = "published"
                pub_nodes.append(snap)
        render_patient["journeyNodes"] = pub_nodes
    report = run_a3_preflight_checks(
        render_patient,
        include_unapproved=include_unapproved,
        post_discharge_mode=postDischargeMode,
    )
    return {"ok": True, **report}


_A3_PREVIEW_CACHE: dict[tuple[str, str, str, bool], tuple[bytes, int, dict[str, Any]]] = {}


@app.get("/api/patients/{patient_id}/a3-preview")
def generate_patient_a3_preview(
    patient_id: str,
    scope: Literal["published", "all"] = "published",
    postDischargeMode: Literal["filled", "blank"] = "filled",
    fullRes: bool = False,
    forceRefresh: bool = False,
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    """点击「预览并打印」时合成当前患者标准 A3 开放式地图叙事满幅大图（PNG），默认复用已生成缓存，仅在显式点击「更新」时重绘。"""
    state = load_state()
    p = find_patient(state, patient_id)
    check_patient_access(user, p)
    ensure_node_review_fields(p)

    # 患者端与家属端严格只允许合成已终审投放的每日单元；医护端可自由切换已终审版 / 含待审校对版
    include_unapproved = (scope == "all") and user["role"] in ("department", "nurse")
    eff_scope = "all" if include_unapproved else "published"
    cache_key = (patient_id, eff_scope, postDischargeMode, bool(fullRes))

    if not forceRefresh and cache_key in _A3_PREVIEW_CACHE:
        png_bytes, unit_count, qa_report = _A3_PREVIEW_CACHE[cache_key]
    else:
        render_patient = copy.deepcopy(p)
        if not include_unapproved:
            pub_nodes: list[dict[str, Any]] = []
            for n in p.get("journeyNodes", []):
                if n.get("reviewStatus", "published") == "published":
                    cp = copy.deepcopy(n)
                    cp.pop("_publishedSnapshot", None)
                    pub_nodes.append(cp)
                elif isinstance(n.get("_publishedSnapshot"), dict):
                    snap = copy.deepcopy(n["_publishedSnapshot"])
                    snap["reviewStatus"] = "published"
                    pub_nodes.append(snap)
            render_patient["journeyNodes"] = pub_nodes

        qa_report = run_a3_preflight_checks(
            render_patient,
            include_unapproved=include_unapproved,
            post_discharge_mode=postDischargeMode,
        )
        png_bytes, unit_count = render_patient_a3_png(
            render_patient,
            include_unapproved=include_unapproved,
            post_discharge_mode=postDischargeMode,
            full_res=fullRes,
        )
        if len(_A3_PREVIEW_CACHE) >= 12:
            _A3_PREVIEW_CACHE.pop(next(iter(_A3_PREVIEW_CACHE)))
        _A3_PREVIEW_CACHE[cache_key] = (png_bytes, unit_count, qa_report)
        # 强制更新预览图时，顺带清除对应 300 DPI 原图缓存
        if forceRefresh and not fullRes:
            _A3_PREVIEW_CACHE.pop((patient_id, eff_scope, postDischargeMode, True), None)

    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={
            "Cache-Control": "no-store",
            "X-A3-Included-Units": str(unit_count),
            "X-A3-Scope": eff_scope,
            "X-A3-Post-Mode": postDischargeMode,
            "X-A3-QA-Passed": str(qa_report["passedCount"]),
            "X-A3-QA-Total": str(qa_report["totalCount"]),
            "X-A3-Aggregated": "1" if qa_report["didAggregateLongStay"] else "0",
        },
    )


@app.post("/api/alerts/{alert_id}/resolve")
def resolve_alert(
    alert_id: str,
    req: AlertResolveReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(user, ("department", "nurse"), "仅医护人员可闭环处置预警")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)
    al = next((a for a in p["alerts"] if a["id"] == alert_id), None)
    if not al:
        raise HTTPException(status_code=404, detail="未找到警报记录")
    al["status"] = "resolved"
    al["resolutionNote"] = f"[{now_str()} {user['displayName']}] {req.resolutionNote or '已电话随访并指导处置闭环'}"
    save_state(state)
    return {"ok": True, "state": filter_state_for_user(state, user)}


@app.post("/api/management-feedback")
def submit_management_feedback(
    req: ManagementFeedbackSubmitReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """患者或亲属直通科室管理层的医院改进反馈（严格屏蔽责任护士，不进入每日简报与护士端视图）。"""
    require_role(user, ("patient", "family"), "仅患者本人或实名亲属可向科室管理层提交改进反馈")
    content = req.content.strip()
    if not content:
        raise HTTPException(status_code=400, detail="请填写具体意见或改进建议后再提交")
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p, write=True)

    auth_type: Literal["patient", "family"] = "patient" if user["role"] == "patient" else "family"
    relation = user.get("titleOrRelation") or "家属"
    real_label = f"{p['nickname']}（患者本人）" if auth_type == "patient" else f"{relation}（{user['displayName']}）"
    display_author = ("匿名患者" if auth_type == "patient" else "匿名亲属") if req.isAnonymous else real_label

    fb_item = {
        "id": f"mfb_{int(dt.datetime.now().timestamp() * 1000)}",
        "patientId": p["id"],
        "patientName": p["name"],
        "bedNo": p["bedNo"],
        "authorUserId": user["id"],
        "authorType": auth_type,
        "authorName": display_author,
        "isAnonymous": bool(req.isAnonymous),
        "category": (req.category or "服务沟通").strip()[:20],
        "satisfaction": max(1, min(5, int(req.satisfaction))),
        "content": content[:1200],
        "expectation": req.expectation.strip()[:600],
        "status": "pending",
        "departmentReply": "",
        "repliedBy": "",
        "repliedAt": "",
        "createdAt": now_str(),
    }
    p.setdefault("managementFeedbacks", []).insert(0, fb_item)
    save_state(state)
    record_audit(
        "SUBMIT_MANAGEMENT_FEEDBACK",
        user,
        target=p["id"],
        detail=f"向科室管理层提交医院改进反馈（类别：{fb_item['category']}，{'匿名' if req.isAnonymous else '实名'}）",
    )
    return {"ok": True, "feedback": fb_item, "state": filter_state_for_user(state, user)}


@app.post("/api/management-feedback/{feedback_id}/reply")
def reply_management_feedback(
    feedback_id: str,
    req: ManagementFeedbackReplyReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """仅科室管理层可查阅并回复改进反馈（责任护士无权访问）。"""
    require_role(user, ("department",), "仅科室管理层可查看与回复患者及亲属改进反馈")
    state = load_state()
    p = find_patient(state, req.patientId)
    fbs = p.setdefault("managementFeedbacks", [])
    fb = next((item for item in fbs if item.get("id") == feedback_id), None)
    if not fb:
        raise HTTPException(status_code=404, detail="未找到对应的反馈记录")

    fb["status"] = req.status
    if req.departmentReply.strip():
        fb["departmentReply"] = req.departmentReply.strip()[:1200]
        fb["repliedBy"] = user["displayName"]
        fb["repliedAt"] = now_str()
    elif not fb.get("repliedBy"):
        fb["repliedBy"] = user["displayName"]
        fb["repliedAt"] = now_str()

    save_state(state)
    record_audit(
        "REPLY_MANAGEMENT_FEEDBACK",
        user,
        target=feedback_id,
        detail=f"科室管理层更新改进反馈状态为 {req.status}",
    )
    return {"ok": True, "feedback": fb, "state": filter_state_for_user(state, user)}


@app.post("/api/patients/{patient_id}/discharge-status")
def update_discharge_status(
    patient_id: str,
    req: DischargeStatusReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """仅科室管理或责任护士可确认办理出院（解锁出院居家随访）或恢复在院锁定状态。"""
    require_role(user, ("department", "nurse"), "仅科室管理或责任护士可操作出院状态与居家随访解锁")
    state = load_state()
    p = find_patient(state, patient_id)
    check_patient_access(user, p, write=True)

    p["isDischarged"] = bool(req.isDischarged)
    if req.isDischarged:
        custom_date = (req.dischargeDate or "").strip()
        if custom_date:
            p["dischargeDate"] = custom_date
        elif p.get("id") == "D40826":
            p["dischargeDate"] = "2026-10-18"
        else:
            p["dischargeDate"] = dt.datetime.now().strftime("%Y-%m-%d")
    else:
        p["dischargeDate"] = "在院中（预计 2026-10-18 出院）" if p.get("id") == "D40826" else "在院中"

    save_state(state)
    record_audit(
        "UPDATE_DISCHARGE_STATUS",
        user,
        target=patient_id,
        detail=f"{'确认办理出院并解锁出院居家随访' if req.isDischarged else '恢复为在院治疗状态（锁定出院居家随访）'}（出院日期：{p['dischargeDate']}）",
    )
    return {"ok": True, "isDischarged": p["isDischarged"], "dischargeDate": p["dischargeDate"], "state": filter_state_for_user(state, user)}


@app.post("/api/agent/chat")
def agent_chat(
    req: AgentChatReq,
    x_gemini_key: Optional[str] = Header(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    state = load_state()
    p = find_patient(state, req.patientId)
    check_patient_access(user, p)
    actual_sender = (
        p["nickname"]
        if user["role"] == "patient"
        else (f"{user['titleOrRelation']}（{user['displayName']}）" if user["role"] == "family" else user["displayName"])
    )

    session_id = (req.sessionId or "default").strip() or "default"
    user_message = (req.message or "").strip()
    has_image = bool(req.imageDataUrl and req.imageDataUrl.strip())
    if not user_message and not has_image:
        raise HTTPException(status_code=400, detail="请输入文字或上传一张图片后再发送")

    if not user_message and has_image:
        user_message = "请帮我看看这张图片里的数值或内容"

    # 1. 多轮上下文记忆：获取同会话最近 10 条消息
    session_history = get_session_history(p, session_id, limit=10)
    history_ctx = infer_context_from_history(session_history)

    # 2. 多模态图片解析（解码、大小防护 + 离线 OCR 文字提取用于硬规则安全筛查）
    image_mime: Optional[str] = None
    image_b64: Optional[str] = None
    ocr_text = ""
    ocr_engine = ""
    stored_image_url: Optional[str] = None
    if has_image and req.imageDataUrl:
        image_mime, raw_img_bytes = _parse_data_url(req.imageDataUrl)
        if len(raw_img_bytes) > 3 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="上传图片过大，请控制在 3MB 以内")
        image_b64 = base64.b64encode(raw_img_bytes).decode("ascii")
        stored_image_url = req.imageDataUrl
        ocr_text, ocr_engine = extract_image_text_offline(raw_img_bytes, image_mime)

    # 3. 联合文字 + 图片 OCR 做临床数值抽取与硬规则安全初筛（先于大模型）
    combined_for_risk = " ".join(filter(None, [user_message, ocr_text]))
    metrics = extract_clinical_metrics(combined_for_risk)
    urgency, signals, guidance = assess_clinical_risk(
        combined_for_risk,
        metrics["spo2"],
        metrics["oxygenFlow"],
    )

    # 4. 写入用户消息（保留 sessionId 与图片附件）
    user_msg_obj: dict[str, Any] = {
        "id": f"ag_u_{int(dt.datetime.now().timestamp() * 1000)}",
        "sessionId": session_id,
        "role": "user",
        "senderName": actual_sender,
        "text": user_message,
        "createdAt": now_str(),
    }
    if stored_image_url:
        user_msg_obj["imageUrl"] = stored_image_url
        user_msg_obj["imageName"] = (req.imageName or "问诊照片").strip()
    if ocr_text:
        user_msg_obj["ocrText"] = ocr_text[:240]
    p["agentMessages"].append(user_msg_obj)

    # 5. 权限感知工具调用与页面联动执行（可真落库打卡/记心情、开旅程卡片、开急救卡、切大字等）
    executed_actions, _ = detect_and_execute_tools(
        message=user_message,
        combined_text=combined_for_risk,
        metrics=metrics,
        urgency=urgency,
        signals=signals,
        guidance=guidance,
        patient=p,
        user=user,
        actual_sender=actual_sender,
        now_str_fn=now_str,
    )

    # 6. 红/黄风险实时写入医院后台预警队列
    triggered_alert = None
    if urgency in ("red", "yellow"):
        raw_desc = user_message
        if has_image and ocr_text:
            raw_desc = f"{user_message}（图片识别：{ocr_text[:100]}）"
        triggered_alert = {
            "id": f"al_chat_{int(dt.datetime.now().timestamp() * 1000)}",
            "patientId": p["id"],
            "patientName": p["name"],
            "bedNo": p["bedNo"],
            "severity": urgency,
            "title": "问诊对话触发送医红线警报！" if urgency == "red" else "问诊对话识别波动风险",
            "source": f"呼吸守护助手{'（含图片识别）' if has_image else ''}（{actual_sender}）",
            "detectedSignals": signals,
            "rawInput": raw_desc,
            "patientGuidance": guidance,
            "createdAt": now_str(),
            "status": "open",
            "resolutionNote": "",
        }
        p["alerts"].insert(0, triggered_alert)

    # 7. 构造多轮 + 多模态 + 工具回执系统提示词，优先纯 Gemini 2.5 Flash，离线回退本地专科引擎
    actions_brief = (
        "；".join(f"{a['title']}（{a['detail']}）" for a in executed_actions)
        if executed_actions
        else "无"
    )
    system_prompt = (
        f"你是北京大学医学部呼吸与危重症医学科「呼吸守护助手」。\n"
        f"当前患者个人档案：\n"
        f"- 患者：{p['name']}（{p['gender']}，{p['age']}岁，床号 {p['bedNo']}，状态：{'已出院居家随访' if p.get('isDischarged') else '在院治疗中'}）\n"
        f"- 临床诊断：{'；'.join(p['diagnoses'])}\n"
        f"- 过敏史与高危红线：{p['allergies']}；{'；'.join(p['highRiskAlerts'])}\n"
        f"- 当前用药与氧疗：{'；'.join(p['currentMedications'])}\n"
        f"- 最近居家周总结：{p['postDischargeWeeks'][-1]['summary'] if p['postDischargeWeeks'] else '在院中'}\n"
        f"- 系统安全初筛：风险等级={urgency}，信号={signals}\n"
        f"- 本轮系统已自动执行的操作：{actions_brief}\n\n"
        f"回答铁律：\n"
        f"1. 请结合前几轮对话上下文连贯作答；用温和、适老、清晰易懂的简体中文分条回复（150字以内），绝不用中圆点与刺激性字眼；\n"
        f"2. 若用户上传了血氧仪、药盒或化验单照片，请先准确报出图中关键数值或药名再给建议；\n"
        f"3. 若系统已执行页面操作或代打卡，请简短确认结果，不要重复编造未执行的操作；\n"
        f"4. 若风险等级为 red，第一句必须明确提示立刻拨打 120 送医及半坐低流量吸氧；\n"
        f"5. 绝不擅自建议患者停药、改药量或自行调大吸氧流量。"
    )
    current_prompt_text = f"{actual_sender}提问：{user_message}"
    if ocr_text:
        current_prompt_text += f"\n（附带图片文字识别参考：{ocr_text[:200]}）"

    ai_reply = call_gemini_multiturn(
        system_prompt=system_prompt,
        history=session_history,
        current_user_text=current_prompt_text,
        image_mime=image_mime,
        image_b64=image_b64,
        api_key=x_gemini_key,
    )
    if not ai_reply:
        ai_reply = build_local_enhanced_reply(
            patient=p,
            question=user_message,
            urgency=urgency,
            signals=signals,
            guidance=guidance,
            metrics=metrics,
            ocr_text=ocr_text,
            has_image=has_image,
            history_ctx=history_ctx,
            executed_actions=executed_actions,
            fallback_base_reply_fn=local_medical_agent_reply,
        )

    reply_msg: dict[str, Any] = {
        "id": f"ag_a_{int(dt.datetime.now().timestamp() * 1000)}",
        "sessionId": session_id,
        "role": "assistant",
        "text": ai_reply,
        "urgency": urgency,
        "signals": signals,
        "actions": executed_actions,
        "memoryTurns": history_ctx["turnsCount"],
        "ocrEngine": ocr_engine if has_image else "",
        "createdAt": now_str(),
        "disclaimer": "内容仅供参考，不替代医生面诊与处方调整",
        "usedGemini": bool(x_gemini_key or os.environ.get("GEMINI_API_KEY")),
    }
    p["agentMessages"].append(reply_msg)
    save_state(state)

    return {
        "ok": True,
        "reply": reply_msg,
        "urgency": urgency,
        "actions": executed_actions,
        "memoryTurns": history_ctx["turnsCount"],
        "triggeredAlert": triggered_alert,
        "state": filter_state_for_user(state, user),
    }


class OcrExtractReq(BaseModel):
    imageDataUrl: str


class AsrTranscribeReq(BaseModel):
    audioDataUrl: str


def _parse_data_url(data_url: str) -> tuple[str, bytes]:
    m = re.match(r"^data:([^;,]+)(?:;[^;,]+)*;base64,(.+)$", data_url.strip(), flags=re.S)
    if not m:
        raise HTTPException(status_code=400, detail="媒体数据格式无效，需要合法的 DataURL")
    mime_type = m.group(1).strip()
    try:
        raw = base64.b64decode(m.group(2))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Base64 解码失败：{e}")
    return mime_type, raw


def _call_gemini_multimodal(prompt: str, mime_type: str, b64_data: str, api_key: Optional[str]) -> Optional[str]:
    key = (api_key or os.environ.get("GEMINI_API_KEY") or "").strip()
    if not key:
        return None
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={key}"
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": mime_type, "data": b64_data}},
                ]
            }
        ],
        "generationConfig": {"temperature": 0.15, "maxOutputTokens": 900},
    }
    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=22) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            txt = "".join(p.get("text", "") for p in parts).strip()
            return txt or None
    except Exception:
        return None


@app.post("/api/ocr/extract")
def ocr_extract(
    req: OcrExtractReq,
    x_gemini_key: Optional[str] = Header(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """真实图片 OCR 识别：优先纯 Gemini 多模态，未配 Key 时自动调用本机 macOS Vision 高精度中文 OCR。"""
    mime_type, raw_bytes = _parse_data_url(req.imageDataUrl)
    b64_data = base64.b64encode(raw_bytes).decode("ascii")

    ocr_prompt = (
        "你是呼吸与危重症医学科护理单 OCR 识别助手。请准确提取图片中的全部中文文字、手写记录、化验或监护仪数值（如体温、SpO2、心率、血压、用药、日期），"
        "整理为一段简洁清晰的简体中文护理记录原文输出（只输出识别后的正文，不要额外寒暄，不要 markdown 符号，不要中圆点）。"
        "若图片中完全没有可读文字，请仅回复：NO_TEXT"
    )
    gem_text = _call_gemini_multimodal(ocr_prompt, mime_type, b64_data, x_gemini_key)
    if gem_text:
        if gem_text.strip().upper() == "NO_TEXT":
            return {"ok": True, "text": "", "engine": "Gemini 2.5 Flash 视觉"}
        return {"ok": True, "text": gem_text.strip(), "engine": "Gemini 2.5 Flash 视觉"}

    offline_text, offline_engine = extract_image_text_offline(raw_bytes, mime_type)
    if offline_engine:
        return {"ok": True, "text": offline_text, "engine": offline_engine}

    raise HTTPException(
        status_code=400,
        detail="当前服务器未检测到离线 OCR 引擎且未配置 Gemini Key，无法执行图片识别。",
    )


_WHISPER_MODEL: Any = None


def _get_local_whisper():
    global _WHISPER_MODEL
    if _WHISPER_MODEL is None:
        from faster_whisper import WhisperModel
        _WHISPER_MODEL = WhisperModel("small", device="cpu", compute_type="int8", local_files_only=True)
    return _WHISPER_MODEL


def _normalize_pccm_asr_text(raw: str) -> str:
    txt = raw.strip().replace(",", "，").replace(";", "；")
    replacements = [
        ("值养", "指氧"),
        ("指养", "指氧"),
        ("血养", "血氧"),
        ("护测", "复测"),
        ("缩纯呼吸", "缩唇呼吸"),
        ("缩纯", "缩唇"),
        ("拍谈", "排痰"),
        ("排谈", "排痰"),
        ("制养机", "制氧机"),
        ("吸养", "吸氧"),
        ("慢阻费", "慢阻肺"),
    ]
    for src, dst in replacements:
        txt = txt.replace(src, dst)
    return txt


@app.post("/api/asr/transcribe")
def asr_transcribe(
    req: AsrTranscribeReq,
    x_gemini_key: Optional[str] = Header(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """中文护理语音转文字：优先纯 Gemini 2.5 Flash，未配 Key 时自动走本机离线 faster-whisper-small。"""
    mime_type, raw_bytes = _parse_data_url(req.audioDataUrl)
    b64_data = base64.b64encode(raw_bytes).decode("ascii")
    asr_prompt = (
        "请将这段中文护理口述音频准确转写为简洁通顺的简体中文护理记录文本（补充必要标点，不要多余解释，不要中圆点）。"
    )
    txt = _call_gemini_multimodal(asr_prompt, mime_type, b64_data, x_gemini_key)
    if txt:
        return {"ok": True, "text": _normalize_pccm_asr_text(txt), "engine": "Gemini 2.5 Flash 语音转写"}

    try:
        import faster_whisper  # noqa: F401
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="云端服务器当前未配置 Gemini API Key，无法执行离线语音转文字；请在页面右上角填写 Gemini API Key 后重试。",
        )

    # 零 API Key 本机离线 faster-whisper-small 高精度中文转写
    ext = ".webm"
    if "mp4" in mime_type or "m4a" in mime_type:
        ext = ".m4a"
    elif "wav" in mime_type:
        ext = ".wav"
    elif "mpeg" in mime_type or "mp3" in mime_type:
        ext = ".mp3"
    elif "ogg" in mime_type:
        ext = ".ogg"

    tmp_in = None
    tmp_wav = None
    try:
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tf:
            tf.write(raw_bytes)
            tmp_in = tf.name
        audio_path = tmp_in
        ffmpeg_bin = "/Users/admin/.local/bin/ffmpeg"
        if os.path.exists(ffmpeg_bin):
            tmp_wav = tmp_in + ".16k.wav"
            conv = subprocess.run(
                [ffmpeg_bin, "-y", "-i", tmp_in, "-ar", "16000", "-ac", "1", tmp_wav],
                capture_output=True,
                timeout=20,
            )
            if conv.returncode == 0 and os.path.exists(tmp_wav):
                audio_path = tmp_wav

        model = _get_local_whisper()
        segments, _ = model.transcribe(
            audio_path,
            language="zh",
            beam_size=3,
            vad_filter=True,
            initial_prompt="呼吸与危重症医学科查房护理记录，包含体温、指氧SpO2、慢阻肺、缩唇呼吸、排痰、吸氧流量、老陈、老伴、女儿、肉夹馍、小米汤。",
        )
        merged = _normalize_pccm_asr_text("".join(seg.text for seg in segments))
        return {"ok": True, "text": merged, "engine": "本机离线 Whisper 中文语音引擎"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"本机离线语音转写失败：{e}")
    finally:
        for pth in (tmp_in, tmp_wav):
            if pth and os.path.exists(pth):
                try:
                    os.unlink(pth)
                except OSError:
                    pass


class TtsSpeakReq(BaseModel):
    text: str
    rate: int = 175


from tts_engine import synthesize_natural_chinese_speech, warmup_tts_model_async


@app.post("/api/tts/speak")
def tts_speak_chinese(
    req: TtsSpeakReq,
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    """使用温暖自然的标贝神经女声（Matcha-TTS + Vocos 22kHz）/ 云端神经语音实时合成清晰中文音频。"""
    clean = re.sub(r"\s+", " ", (req.text or "").strip())
    if not clean:
        raise HTTPException(status_code=400, detail="待播报文本不能为空")
    rate = max(120, min(240, int(req.rate or 175)))
    result = synthesize_natural_chinese_speech(clean, rate=rate)
    if result is None:
        raise HTTPException(status_code=501, detail="当前环境暂未启用神经语音引擎，自动切换浏览器自然中文声线")
    audio_bytes, media_type, engine_tag = result
    return Response(
        content=audio_bytes,
        media_type=media_type,
        headers={
            "Cache-Control": "private, max-age=86400",
            "X-TTS-Engine": engine_tag,
        },
    )


warmup_tts_model_async()


# ==============================================================================
# 前端静态站点同源托管（生产部署单端口直出 React SPA + /api/*）
# ==============================================================================
_DEFAULT_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
FRONTEND_DIST_DIR = Path(os.environ.get("FRONTEND_DIST_DIR", str(_DEFAULT_DIST)))
if FRONTEND_DIST_DIR.exists() and (FRONTEND_DIST_DIR / "index.html").exists():
    _dist_assets = FRONTEND_DIST_DIR / "assets"
    if _dist_assets.exists():
        app.mount("/assets", StaticFiles(directory=str(_dist_assets)), name="frontend_assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_frontend(full_path: str) -> Response:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        target = (FRONTEND_DIST_DIR / full_path).resolve()
        dist_root = FRONTEND_DIST_DIR.resolve()
        if full_path and target.is_file() and str(target).startswith(str(dist_root)):
            return FileResponse(str(target))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))


if os.environ.get("VERCEL"):
    try:
        init_db()
    except Exception:
        # 云端数据库首次冷唤醒偶发超时时，推迟到首个请求自动重试，避免模块导入失败
        pass


if __name__ == "__main__":
    import uvicorn
    init_db()
    port = int(os.environ.get("PORT", "8018"))
    uvicorn.run(app, host="0.0.0.0", port=port)
