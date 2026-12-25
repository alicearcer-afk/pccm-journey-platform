"""
呼吸守护智能体核心引擎（多轮上下文记忆 + 多模态看图/OCR + 角色权限感知工具调用）
"""
from __future__ import annotations

import base64
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Any, Callable, Optional


# ==============================================================================
# 1. 跨平台离线图片 OCR（macOS Vision / Linux Tesseract，带血氧仪数字增强预处理）
# ==============================================================================
def _preprocess_image_for_ocr(raw_bytes: bytes, out_path: str) -> bool:
    """用 Pillow 对拍照/截图做灰度、对比度拉伸与放大，提高血氧仪数字与中文小字识别率。"""
    try:
        from io import BytesIO
        from PIL import Image, ImageOps

        img = Image.open(BytesIO(raw_bytes))
        img = ImageOps.exif_transpose(img).convert("L")
        w, h = img.size
        if max(w, h) < 1200:
            scale = min(2.2, 1200.0 / max(1, max(w, h)))
            img = img.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)
        img = ImageOps.autocontrast(img, cutoff=1)
        img.save(out_path, format="PNG")
        return True
    except Exception:
        return False


def extract_image_text_offline(raw_bytes: bytes, mime_type: str = "image/png") -> tuple[str, str]:
    """
    离线提取图片中的中英文与数字。
    返回 (extracted_text, engine_name)。
    """
    ext = ".png"
    if "jpeg" in mime_type or "jpg" in mime_type:
        ext = ".jpg"
    elif "webp" in mime_type:
        ext = ".webp"

    tmp_raw = None
    tmp_pre = None
    try:
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tf:
            tf.write(raw_bytes)
            tmp_raw = tf.name

        # 1) macOS 本机 Vision 高精度中文 OCR
        if sys.platform == "darwin":
            ocr_bin = Path(__file__).resolve().parent / "mac_vision_ocr"
            ocr_swift = Path(__file__).resolve().parent / "mac_vision_ocr.swift"
            cmd = [str(ocr_bin), tmp_raw] if ocr_bin.exists() else ["swift", str(ocr_swift), tmp_raw]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=25)
            if proc.returncode == 0:
                lines = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
                return "，".join(lines), "macOS Vision 中文高精度 OCR"

        # 2) Linux / 跨平台 Tesseract 中英文 OCR（阿里云服务器已安装）
        tess_bin = shutil.which("tesseract")
        if tess_bin:
            tmp_pre = tmp_raw + ".pre.png"
            target_path = tmp_pre if _preprocess_image_for_ocr(raw_bytes, tmp_pre) else tmp_raw
            proc = subprocess.run(
                [tess_bin, target_path, "stdout", "-l", "chi_sim+eng", "--psm", "6"],
                capture_output=True,
                text=True,
                timeout=22,
            )
            if proc.returncode == 0:
                lines = [
                    re.sub(r"\s+", " ", ln).strip()
                    for ln in proc.stdout.splitlines()
                    if ln.strip()
                ]
                merged = "，".join(lines)
                return merged, "Tesseract 中英文 OCR"

        return "", ""
    except Exception:
        return "", ""
    finally:
        for pth in (tmp_raw, tmp_pre):
            if pth and os.path.exists(pth):
                try:
                    os.unlink(pth)
                except OSError:
                    pass


# ==============================================================================
# 2. 临床指标与中文数字解析
# ==============================================================================
CN_NUM_MAP = {
    "零": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4,
    "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10,
}


def _parse_cn_or_arabic_int(token: str) -> Optional[int]:
    token = token.strip()
    if not token:
        return None
    if token.isdigit():
        return int(token)
    if token == "十":
        return 10
    if len(token) == 1 and token in CN_NUM_MAP:
        return CN_NUM_MAP[token]
    if "十" in token:
        parts = token.split("十", 1)
        tens = CN_NUM_MAP.get(parts[0], 1) if parts[0] else 1
        ones = CN_NUM_MAP.get(parts[1], 0) if parts[1] else 0
        return tens * 10 + ones
    return None


def extract_clinical_metrics(text: str) -> dict[str, Optional[float]]:
    """从对话文本或图片 OCR 文本中提取指氧 SpO2、氧流量、心率、体温。"""
    src = text or ""
    spo2: Optional[float] = None
    m_spo2 = re.search(
        r"(?:血氧|指氧|氧饱和度|spo2|SpO2|SPO2|%SpO2)[^\d]{0,6}(\d{2,3})(?:\s*%)?",
        src,
        flags=re.I,
    )
    if not m_spo2:
        # 兼容血氧仪屏幕上数字在前单位在后的写法，如 "85 %SpO2"
        m_spo2 = re.search(r"(\d{2,3})\s*%?\s*(?:spo2|SpO2|SPO2)", src, flags=re.I)
    if m_spo2:
        val = float(m_spo2.group(1))
        if 50 <= val <= 100:
            spo2 = val

    oxygen_flow: Optional[float] = None
    m_flow = re.search(
        r"(?:流量|吸氧|制氧机|调到|调至|开到|调高到)[^\d]{0,6}(\d+(?:\.\d+)?)\s*(?:升|L|l)",
        src,
    )
    if not m_flow:
        m_flow = re.search(r"(\d+(?:\.\d+)?)\s*(?:升/分|升|L/min|l/min)", src)
    if m_flow:
        val = float(m_flow.group(1))
        if 0.5 <= val <= 15:
            oxygen_flow = val

    heart_rate: Optional[float] = None
    m_hr = re.search(r"(?:心率|脉率|PR|HR)[^\d]{0,5}(\d{2,3})", src, flags=re.I)
    if m_hr:
        val = float(m_hr.group(1))
        if 35 <= val <= 220:
            heart_rate = val

    temperature: Optional[float] = None
    m_temp = re.search(r"(?:体温|发烧|发热)[^\d]{0,5}(3\d(?:\.\d)?|4[0-2](?:\.\d)?)", src)
    if not m_temp:
        m_temp = re.search(r"(3[5-9](?:\.\d)?|4[0-1](?:\.\d)?)\s*(?:℃|度|°C)", src)
    if m_temp:
        temperature = float(m_temp.group(1))

    return {
        "spo2": spo2,
        "oxygenFlow": oxygen_flow,
        "heartRate": heart_rate,
        "temperature": temperature,
    }


def _infer_mood_score(text: str) -> int:
    pos = ("开心", "不错", "挺好", "很好", "舒服", "睡得香", "踏实", "高兴", "好转", "轻松", "精神", "稳", "满意")
    neg = ("难受", "害怕", "焦虑", "憋", "闷", "睡不着", "失眠", "痛", "疼", "烦", "想家", "低落", "担心", "紧张", "累")
    very_neg = ("喘不上气", "叫不醒", "嗜睡", "发紫", "胸痛", "非常难受", "受不了")
    if any(k in text for k in very_neg):
        return 1
    p_cnt = sum(1 for k in pos if k in text)
    n_cnt = sum(1 for k in neg if k in text)
    if p_cnt > n_cnt:
        return 4 if p_cnt == 1 else 5
    if n_cnt > p_cnt:
        return 2
    return 3


# ==============================================================================
# 3. 多轮上下文记忆管理
# ==============================================================================
def get_session_history(patient: dict[str, Any], session_id: str, limit: int = 10) -> list[dict[str, Any]]:
    """按 sessionId 提取该患者当前会话的最近 N 条消息（兼容早期未带 sessionId 的历史消息）。"""
    all_msgs = patient.get("agentMessages", [])
    matched = [
        m for m in all_msgs
        if (m.get("sessionId") or "default") == session_id
    ]
    return matched[-limit:]


TOPIC_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("oxygen_flow", ("流量", "调大", "调高", "制氧机", "吸氧", "4升", "5升", "1-2升", "低流量")),
    ("inhaler", ("吸药", "吸入", "漱口", "激素", "发苦", "嘴里", "鹅口疮", "停药")),
    ("breathing_rehab", ("缩唇", "呼吸操", "慢走", "锻炼", "散步", "康复", "运动")),
    ("drowsiness_red", ("嗜睡", "叫不醒", "犯困", "迷糊", "二氧化碳", "潴留", "意识")),
    ("sputum_infection", ("咳痰", "黄痰", "脓痰", "咳嗽", "发烧", "发热", "复诊", "感染")),
    ("night_orthopnea", ("平躺", "垫高", "枕头", "夜间", "夜里", "气短", "睡不着")),
    ("cold_weather", ("降温", "出门", "感冒", "换季", "受凉", "冷空气")),
]

FOLLOWUP_CUES = (
    "那明天", "然后呢", "怎么办", "怎么处理", "再具体", "再详细", "步骤", "还有吗", "需要注意什么",
    "能自己", "可以停吗", "刚才", "上面", "那个", "这个", "如果不", "要是还", "持续", "多久", "为什么",
    "那如果", "还用", "需要去医院吗", "要紧吗",
)


def infer_topic_from_text(text: str) -> Optional[str]:
    for topic, kws in TOPIC_KEYWORDS:
        if any(k in text for k in kws):
            return topic
    return None


def infer_context_from_history(history: list[dict[str, Any]]) -> dict[str, Any]:
    """从同会话前几轮消息中提取上一轮话题与最近数值，支撑多轮追问连贯作答。"""
    last_topic: Optional[str] = None
    last_spo2: Optional[float] = None
    last_flow: Optional[float] = None
    last_user_q = ""
    for m in reversed(history[-8:]):
        txt = m.get("text") or ""
        if m.get("role") == "user" and not last_user_q:
            last_user_q = txt
        if last_topic is None:
            t = infer_topic_from_text(txt)
            if t:
                last_topic = t
        metrics = extract_clinical_metrics(txt)
        if last_spo2 is None and metrics["spo2"] is not None:
            last_spo2 = metrics["spo2"]
        if last_flow is None and metrics["oxygenFlow"] is not None:
            last_flow = metrics["oxygenFlow"]
    return {
        "lastTopic": last_topic,
        "lastSpo2": last_spo2,
        "lastFlow": last_flow,
        "lastUserQuestion": last_user_q,
        "turnsCount": len([m for m in history if m.get("role") == "user"]),
    }


# ==============================================================================
# 4. 权限感知工具调用与页面联动执行
# ==============================================================================
def _get_visible_nodes_for_role(patient: dict[str, Any], role: str) -> list[dict[str, Any]]:
    nodes = patient.get("journeyNodes", [])
    if role in ("department", "nurse"):
        return nodes
    visible = []
    for n in nodes:
        if n.get("reviewStatus", "published") == "published":
            visible.append(n)
        elif isinstance(n.get("_publishedSnapshot"), dict):
            visible.append(n["_publishedSnapshot"])
    return visible


def _match_journey_node(message: str, nodes: list[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if not nodes:
        return None
    msg = message.strip()

    # 1. 最新/最后/第一天
    if any(k in msg for k in ("最新一天", "最后一天", "最近一天", "最新的卡片", "最新卡片")):
        return nodes[-1]
    if any(k in msg for k in ("第一天", "第1天", "最初", "入院那天")):
        for n in nodes:
            if n.get("dayNum") == 1:
                return n
        return nodes[0]

    # 2. 第 N 天（阿拉伯或中文数字）
    m_day = re.search(r"第\s*([0-9一二两三四五六七八九十]{1,3})\s*[天日站卡]", msg)
    if m_day:
        num = _parse_cn_or_arabic_int(m_day.group(1))
        if num is not None:
            for n in nodes:
                if n.get("dayNum") == num:
                    return n
            if 1 <= num <= len(nodes):
                return nodes[num - 1]

    # 3. 具体日期，如 10月14日 / 10-14 / 10.14
    m_date = re.search(r"(\d{1,2})\s*[月.\-/]\s*(\d{1,2})", msg)
    if m_date:
        mm, dd = int(m_date.group(1)), int(m_date.group(2))
        candidates = (f"{mm}月{dd}日", f"{mm:02d}-{dd:02d}", f"{mm}/{dd}")
        for n in nodes:
            d_str = str(n.get("date") or "")
            if any(c in d_str for c in candidates):
                return n

    # 4. 节点标题/徽标关键词匹配
    best_node = None
    best_score = 0
    for n in nodes:
        title = str(n.get("title") or "")
        badge = str(n.get("badge") or "")
        score = 0
        for kw in (title, badge):
            if kw and len(kw) >= 2 and kw in msg:
                score += len(kw) * 3
        # 拆分常用事件词
        for event_kw in ("面罩", "插管", "拔管", "写字板", "转普", "急诊", "抢救", "出院", "吸氧", "复查", "慢走", "缩唇", "爬楼", "餐桌"):
            if event_kw in msg and (event_kw in title or event_kw in badge or event_kw in " ".join(n.get("summaryLines", []))):
                score += 4
        if score > best_score:
            best_score = score
            best_node = n
    if best_score >= 4:
        return best_node
    return None


def detect_and_execute_tools(
    *,
    message: str,
    combined_text: str,
    metrics: dict[str, Optional[float]],
    urgency: str,
    signals: list[str],
    guidance: str,
    patient: dict[str, Any],
    user: dict[str, Any],
    actual_sender: str,
    now_str_fn: Callable[[], str],
) -> tuple[list[dict[str, Any]], Optional[dict[str, Any]]]:
    """
    识别用户指令并真实执行页面联动 / 数据写入 / 结构化查询。
    返回 (executed_actions, extra_alert_if_created)。
    """
    msg = message.strip()
    role = user["role"]
    is_clinician = role in ("department", "nurse")
    actions: list[dict[str, Any]] = []
    extra_alert: Optional[dict[str, Any]] = None

    # --- 工具 1：切换适老大字模式 ---
    if re.search(r"(大字模式|字体太小|字太小|放大字体|把字放大|字放大|调大字|适老模式|字号放大)", msg):
        turn_off = any(k in msg for k in ("关闭", "关掉", "取消", "退出", "恢复标准", "调小"))
        actions.append({
            "type": "toggle_elder_mode",
            "status": "executed",
            "title": "已恢复标准字号模式" if turn_off else "已为您开启适老大字模式",
            "detail": "全站字号与按钮已即时调整，方便阅读操作。" if not turn_off else "已切换回默认字号布局。",
            "payload": {"elderMode": not turn_off},
            "ctaLabel": "恢复标准字号" if not turn_off else "再次开启大字模式",
        })
    elif re.search(r"(关闭大字|关掉大字|退出大字|恢复标准字号|恢复默认字号|字太大)", msg):
        actions.append({
            "type": "toggle_elder_mode",
            "status": "executed",
            "title": "已恢复标准字号模式",
            "detail": "全站字号已切回标准清晰视图。",
            "payload": {"elderMode": False},
        })

    # --- 工具 2：打开 120 急救速查卡 ---
    if re.search(r"(打开|查看|调出|显示|给我看).{0,6}(急救卡|120|急救速查|急救信息)", msg) or msg in ("急救卡", "120急救卡"):
        actions.append({
            "type": "open_emergency_card",
            "status": "executed",
            "title": "已为您打开 120 急救速查卡",
            "detail": f"已汇总 {patient['name']} 的核心诊断、过敏史与规律用药，可直接出示给医生或语音播报。",
            "payload": {"openEmergency": True},
            "ctaLabel": "再次打开急救卡",
        })

    # --- 工具 3：打开患者个人信息与家谱档案 ---
    if re.search(r"(打开|查看|看看|显示).{0,6}(患者信息|个人信息|患者档案|家谱|基本信息)", msg):
        actions.append({
            "type": "open_patient_profile",
            "status": "executed",
            "title": f"已打开 {patient['name']} 的个人档案",
            "detail": f"床号 {patient['bedNo']}，主管医生 {patient['doctor']}，责任护士 {patient['assignedNurseName']}。",
            "payload": {"openProfile": True},
            "ctaLabel": "查看个人档案",
        })

    # --- 工具 4：打开指定天的旅程卡片 ---
    want_open_day = bool(
        re.search(r"(打开|看看|查看|跳转|定位|翻到|带我看).{0,10}(第\s*[0-9一二两三四五六七八九十]{1,3}\s*[天日站卡]|旅程卡|旅程地图|那一天|那天|最新一天|\d{1,2}\s*[月.\-/]\s*\d{1,2})", msg)
        or re.search(r"第\s*[0-9一二两三四五六七八九十]{1,3}\s*天.{0,6}(卡片|旅程|发生了什么|怎么样|记录)", msg)
    )
    if want_open_day:
        visible_nodes = _get_visible_nodes_for_role(patient, role)
        matched_node = _match_journey_node(msg, visible_nodes)
        if matched_node:
            day_tag = f"第 {matched_node['dayNum']} 天" if matched_node.get("dayNum") else (matched_node.get("date") or "")
            actions.append({
                "type": "open_journey_day",
                "status": "executed",
                "title": f"已为您打开旅程卡片：{matched_node.get('title')}",
                "detail": f"{day_tag}（{matched_node.get('date', '')}）｜{matched_node.get('badge', '')}",
                "payload": {"section": "map", "nodeId": matched_node["id"]},
                "ctaLabel": "打开该天卡片",
            })
        elif visible_nodes:
            actions.append({
                "type": "navigate_view",
                "status": "executed",
                "title": "已切换到患者旅程地图",
                "detail": f"当前您可查看共 {len(visible_nodes)} 张旅程卡片，可直接点击任意日期展开详情。",
                "payload": {"section": "map"},
                "ctaLabel": "前往旅程地图",
            })
        else:
            actions.append({
                "type": "open_journey_day",
                "status": "blocked",
                "title": "暂无已投放的旅程卡片",
                "detail": "医护正在整理与审核每日旅程卡片，终审投放后会第一时间呈现在旅程地图中。",
            })

    # --- 工具 5：导航切换功能模块（严格权限隔离） ---
    if not any(a["type"] in ("open_journey_day", "navigate_view") for a in actions):
        if re.search(r"(打开|切换|去|看|进入|查看).{0,6}(泳道矩阵|泳道表|矩阵表)", msg):
            if is_clinician:
                actions.append({
                    "type": "navigate_view",
                    "status": "executed",
                    "title": "已切换到泳道矩阵视图",
                    "detail": f"正在展示 {patient['name']} 的全周期临床泳道矩阵表，支持导出 XLSX/CSV/PNG。",
                    "payload": {"section": "swimlane"},
                    "ctaLabel": "打开泳道矩阵",
                })
            else:
                actions.append({
                    "type": "navigate_view",
                    "status": "blocked",
                    "title": "泳道矩阵仅向实名医护开放",
                    "detail": "为保护临床结构化数据边界，患者与亲属端可通过「旅程地图」查看通俗图文历程。",
                    "payload": {"section": "map"},
                    "ctaLabel": "打开旅程地图",
                })
        elif re.search(r"(打开|切换|去|看|进入|查看).{0,6}(每日简报|简报)", msg):
            if is_clinician:
                pending_b = sum(1 for b in patient.get("dailyBriefs", []) if b.get("status") == "pending")
                actions.append({
                    "type": "navigate_view",
                    "status": "executed",
                    "title": "已切换到每日简报",
                    "detail": f"当前共有 {pending_b} 份待读简报等待查阅处理。",
                    "payload": {"section": "briefs"},
                    "ctaLabel": "打开每日简报",
                })
            else:
                actions.append({
                    "type": "navigate_view",
                    "status": "blocked",
                    "title": "每日简报为医护查房专用页面",
                    "detail": "您提交的心情、指氧与居家打卡会自动整理后同步给主管医护。",
                })
        elif re.search(r"(打开|切换|去|看|进入|查看).{0,6}(数字孪生|3D|病房回放|2D)", msg):
            actions.append({
                "type": "navigate_view",
                "status": "executed",
                "title": "已切换到数字孪生病房体验",
                "detail": "可交互浏览呼吸重症监护与普通病房的 2D/3D 空间回放。",
                "payload": {"section": "b6"},
                "ctaLabel": "打开数字孪生",
            })
        elif re.search(r"(打开|切换|去|看|进入|查看).{0,6}(旅程地图|地图)", msg):
            actions.append({
                "type": "navigate_view",
                "status": "executed",
                "title": "已切换到患者旅程地图",
                "detail": f"当前展示 {patient['name']} 的全周期图文旅程地图。",
                "payload": {"section": "map"},
                "ctaLabel": "前往旅程地图",
            })
        elif re.search(r"(回到|返回|打开|切换).{0,6}(工作台|首页|随访)", msg):
            jump_fu = "随访" in msg or "打卡" in msg
            actions.append({
                "type": "navigate_view",
                "status": "executed",
                "title": "已切换到居家随访区" if jump_fu else "已返回工作台首页",
                "detail": "您可以在此查看待办事项或提交今日记录。",
                "payload": {"section": "workbench", "jumpFollowup": jump_fu},
                "ctaLabel": "前往工作台",
            })

    # --- 工具 6：代填今日居家打卡 / 代记今日心情与心声（真实落库，严格避免误触发导航/开关指令） ---
    want_checkin = bool(
        re.search(
            r"(记录一下|记一下|填一下|提交一下|打个卡|打卡|随访打卡|记今日|写日记|记心情|记录心情|记录今天|帮我记|代我记|替我记|帮我填|代我填|替我填|帮我打卡|代我打卡|替我打卡)",
            msg,
        )
    )
    if want_checkin and not re.search(r"(怎么打卡|如何打卡|什么是打卡)", msg):
        auth_submit_type = "family" if role == "family" else "patient"
        auth_relation = "本人" if auth_submit_type == "patient" else (user.get("titleOrRelation") or "家属")
        is_discharged = bool(patient.get("isDischarged", False))
        want_home_log = any(k in msg for k in ("居家", "随访", "打卡", "出院"))

        mood_score = _infer_mood_score(combined_text)
        spo2_val = metrics["spo2"]
        flow_val = metrics["oxygenFlow"]
        inhaler_done = not any(k in msg for k in ("忘吸", "漏吸", "没吸药", "没用药", "忘记吸药"))
        sputum = "黄绿脓痰" if "黄绿" in msg else ("黄痰偏多" if "黄痰" in msg else ("痰略增多" if "痰多" in msg else "少量白粘痰"))

        clean_note = re.sub(r"^(请|帮我|替我|代我)?(打卡|记录一下|记一下|填一下|提交一下|记今日心情|记录今天|居家打卡|随访打卡)[：:，,\s]*", "", msg).strip() or msg
        source_tag = (
            "[患者本人·助手代记]"
            if role == "patient"
            else (f"[家属代填：{user['displayName']}（{auth_relation}）·助手代记]" if role == "family" else f"[{user['displayName']}·助手代记]")
        )
        summary_parts = [f"{source_tag} 心情 {mood_score}/5"]
        if spo2_val is not None:
            summary_parts.append(f"指氧 {spo2_val:g}%")
        if flow_val is not None:
            summary_parts.append(f"吸氧 {flow_val:g} 升/分")
        summary_parts.append(f"记录：{clean_note}")
        item_summary = "，".join(summary_parts)

        # 写入每日简报，让医护端立即看到
        urgency_label = {"red": "紧急（红）", "yellow": "关注（黄）", "green": "平稳（绿）"}[urgency]
        brief = {
            "id": f"br_ag_{int(dt.datetime.now().timestamp())}",
            "patientId": patient["id"],
            "patientName": patient["name"],
            "bedNo": "出院居家随访" if (want_home_log and is_discharged) else patient["bedNo"],
            "date": now_str_fn(),
            "urgency": urgency,
            "urgencyLabel": urgency_label,
            "headline": (
                f"高危异常！{'、'.join(signals[:2])}"
                if urgency == "red"
                else (f"需重点关注：{'、'.join(signals[:2])}" if urgency == "yellow" else f"{actual_sender}通过呼吸守护助手完成今日记录")
            ),
            "patientOwnItems": [item_summary] if auth_submit_type == "patient" else [],
            "familyProxyItems": [item_summary] if auth_submit_type == "family" else [],
            "blessingsCount": 0,
            "aiSuggestedAction": (
                "请立刻联系患者及家属并指导 120 送医！"
                if urgency == "red"
                else ("建议责任护士关注本次波动记录并复核指氧与吸药。" if urgency == "yellow" else "常规知晓即可，已同步留档。")
            ),
            "status": "pending",
            "handledNote": "",
        }
        patient["dailyBriefs"].insert(0, brief)

        if want_home_log and is_discharged:
            target_week = 1
            m_wk = re.search(r"第\s*([123一二三])\s*周", msg)
            if m_wk:
                target_week = _parse_cn_or_arabic_int(m_wk.group(1)) or 1
            elif patient.get("postDischargeWeeks"):
                target_week = int(patient["postDischargeWeeks"][-1].get("week", 1))
            log_entry = {
                "id": f"pdl_ag_{int(dt.datetime.now().timestamp())}",
                "date": dt.datetime.now().strftime("%Y-%m-%d"),
                "week": target_week,
                "spo2": spo2_val if spo2_val is not None else 94,
                "oxygenFlow": flow_val if flow_val is not None else 1.5,
                "inhalerDone": inhaler_done,
                "sputum": sputum,
                "note": clean_note,
                "submittedByType": auth_submit_type,
                "submittedByName": actual_sender,
                "urgency": urgency,
                "aiVerdict": guidance,
            }
            patient["postDischargeLogs"].insert(0, log_entry)
            for wk in patient.get("postDischargeWeeks", []):
                if wk.get("week") == target_week:
                    if spo2_val is not None:
                        wk["spo2Avg"] = round(spo2_val)
                    wk["status"] = urgency
                    wk["mood"] = {"red": "红线警示", "yellow": "轻度波动", "green": "平稳踏实"}[urgency]
                    wk["summary"] = f"{actual_sender}更新：指氧 {log_entry['spo2']:g}%，{sputum}，{clean_note}"

            detail_bits = [f"出院第 {target_week} 周", f"指氧 {log_entry['spo2']:g}%", f"氧流量 {log_entry['oxygenFlow']:g} 升/分", "已吸药" if inhaler_done else "未/漏吸药"]
            actions.append({
                "type": "record_home_checkin",
                "status": "executed",
                "title": "已代填今日出院居家打卡",
                "detail": " ｜ ".join(detail_bits),
                "payload": {"section": "workbench", "jumpFollowup": True},
                "ctaLabel": "查看打卡记录",
            })
        else:
            extra_tip = "（当前为在院阶段，已自动归入今日院内自述并同步值班医护）" if (want_home_log and not is_discharged) else "（已同步生成今日简报供责任医护知晓）"
            detail_bits = [f"心情 {mood_score}/5 分"]
            if spo2_val is not None:
                detail_bits.append(f"指氧 {spo2_val:g}%")
            if flow_val is not None:
                detail_bits.append(f"吸氧 {flow_val:g} 升/分")
            actions.append({
                "type": "record_patient_mood",
                "status": "executed",
                "title": "已记录今日心情与状态",
                "detail": f"{' ｜ '.join(detail_bits)} {extra_tip}",
                "payload": {"section": "briefs" if is_clinician else "workbench"},
                "ctaLabel": "查看简报" if is_clinician else "回到工作台",
            })

    # --- 工具 7：结构化查询用药、审核进度、近期状态/日程 ---
    want_schedule_query = bool(
        re.search(r"(查一下|查询|看看|告诉我|有哪些|列出).{0,8}(用药|吃什么药|药物|药单|氧疗|审核进度|待审|待办|日程|随访进度|指氧趋势|最近记录)", msg)
        or re.search(r"(我现在|每天|目前).{0,6}(吃哪些药|用什么药|吸什么药|审核到哪|还有几天没审)", msg)
    )
    if want_schedule_query:
        nodes = patient.get("journeyNodes", [])
        published_cnt = sum(1 for n in nodes if n.get("reviewStatus", "published") == "published")
        nurse_rev_cnt = sum(1 for n in nodes if n.get("reviewStatus") == "nurse_reviewed")
        draft_cnt = sum(1 for n in nodes if n.get("reviewStatus") == "draft")
        meds_str = "；".join(patient.get("currentMedications", [])) or "暂无记录"
        if is_clinician:
            detail = f"旅程卡片共 {len(nodes)} 天（已终审 {published_cnt} / 待终审 {nurse_rev_cnt} / 待初审 {draft_cnt}）；当前用药：{meds_str}"
        else:
            visible_cnt = len(_get_visible_nodes_for_role(patient, role))
            detail = f"已投放旅程卡片 {visible_cnt} 天；当前医嘱用药与氧疗：{meds_str}"
        actions.append({
            "type": "query_patient_schedule",
            "status": "info",
            "title": "已调取当前患者档案进度与用药",
            "detail": detail,
            "payload": {"section": "map"},
            "ctaLabel": "查看旅程地图",
        })

    return actions, extra_alert


# ==============================================================================
# 5. 多轮 + 多模态 Gemini 调用 & 本地专科增强引擎
# ==============================================================================
def call_gemini_multiturn(
    *,
    system_prompt: str,
    history: list[dict[str, Any]],
    current_user_text: str,
    image_mime: Optional[str],
    image_b64: Optional[str],
    api_key: Optional[str],
) -> Optional[str]:
    """多轮 + 多模态纯 Gemini 2.5 Flash 调用。"""
    key = (api_key or os.environ.get("GEMINI_API_KEY") or "").strip()
    if not key:
        return None

    contents: list[dict[str, Any]] = []
    for m in history[-8:]:
        role_tag = "user" if m.get("role") == "user" else "model"
        txt = (m.get("text") or "").strip()
        if not txt:
            continue
        contents.append({"role": role_tag, "parts": [{"text": txt}]})

    cur_parts: list[dict[str, Any]] = [{"text": current_user_text}]
    if image_mime and image_b64:
        cur_parts.append({"inline_data": {"mime_type": image_mime, "data": image_b64}})
    contents.append({"role": "user", "parts": cur_parts})

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={key}"
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.35, "maxOutputTokens": 700},
    }
    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=18) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            txt = "".join(p.get("text", "") for p in parts).strip()
            return txt or None
    except Exception:
        return None


def build_local_enhanced_reply(
    *,
    patient: dict[str, Any],
    question: str,
    urgency: str,
    signals: list[str],
    guidance: str,
    metrics: dict[str, Optional[float]],
    ocr_text: str,
    has_image: bool,
    history_ctx: dict[str, Any],
    executed_actions: list[dict[str, Any]],
    fallback_base_reply_fn: Callable[[dict[str, Any], str, str, list[str], str], str],
) -> str:
    """
    未配置 Gemini Key 或网络回退时的多轮 + 多模态 + 工具联动专科回复引擎。
    """
    q = question.strip()
    name = patient.get("nickname") or patient["name"]
    blocks: list[str] = []

    # 1) 红色危重优先前置，绝不稀释急救指令
    if urgency == "red":
        blocks.append(
            f"{guidance}\n"
            f"已关联 {name} 档案（诊断：{'；'.join(patient['diagnoses'])}；过敏史：{patient['allergies']}），"
            f"监测到：{'、'.join(signals)}。"
        )
        if has_image and ocr_text:
            blocks.append(f"图片中识别到关键文字：{ocr_text[:120]}")
        return "\n\n".join(blocks)

    # 2) 图片识别摘要（如果有传图）
    if has_image:
        metric_bits = []
        if metrics["spo2"] is not None:
            metric_bits.append(f"指氧 {metrics['spo2']:g}%")
        if metrics["heartRate"] is not None:
            metric_bits.append(f"心率 {metrics['heartRate']:g} 次/分")
        if metrics["oxygenFlow"] is not None:
            metric_bits.append(f"氧流量 {metrics['oxygenFlow']:g} 升/分")
        if metrics["temperature"] is not None:
            metric_bits.append(f"体温 {metrics['temperature']:g}℃")

        if metric_bits:
            blocks.append(f"已从您上传的图片中读出：{'、'.join(metric_bits)}。")
        elif ocr_text:
            blocks.append(f"已识别图片中的文字信息：「{ocr_text[:110]}{'…' if len(ocr_text) > 110 else ''}」。")
        else:
            blocks.append("已收到您上传的图片，图片中暂未检出清晰印刷体数值；如果拍的是血氧仪屏幕、药盒或化验单，建议对准数字近距离重拍，或直接补充说明数值。")

    # 3) 如果刚执行了明确页面操作或代办，直接给出清晰简练的操作确认与医学提醒
    if executed_actions:
        act_lines = []
        for act in executed_actions:
            if act["type"] == "query_patient_schedule":
                meds = "\n".join(f"- {m}" for m in patient.get("currentMedications", []))
                act_lines.append(
                    f"已为您调取 {name} 的当前记录：\n"
                    f"1. 规律用药与氧疗：\n{meds}\n"
                    f"2. 进度摘要：{act['detail'].split('；当前用药')[0]}"
                )
            elif act["status"] == "blocked":
                act_lines.append(f"{act['title']}。{act['detail']}")
            else:
                act_lines.append(f"{act['title']}（{act['detail']}）。")
        blocks.append("\n".join(act_lines))
        if urgency == "yellow":
            blocks.append(f"同时监测到轻度波动信号（{'、'.join(signals)}）：{guidance}")
        return "\n\n".join(blocks)

    # 4) 多轮上下文承接判断（如果当前问题很短或含指代词，承接上一轮话题）
    cur_topic = infer_topic_from_text(q + " " + ocr_text)
    is_followup = (
        history_ctx.get("turnsCount", 0) > 0
        and cur_topic is None
        and (len(q) <= 18 or any(cue in q for cue in FOLLOWUP_CUES))
    )
    prev_topic = history_ctx.get("lastTopic")

    if is_followup and prev_topic:
        if prev_topic == "oxygen_flow":
            blocks.append(
                f"接着刚才聊的吸氧流量问题补充提醒：即使明天仍觉得略憋气，也不要自行把制氧机拧到 2 升/分以上。"
                f"正确步骤是先静坐 15 分钟复测指氧——若仍在 90%–92% 以上就继续维持 1–2 升/分低流量吸氧并配合缩唇呼吸；若跌破 88% 或人发困迷糊，请立刻就医。"
            )
            return "\n\n".join(blocks)
        if prev_topic == "inhaler":
            blocks.append(
                f"接着刚才说的吸入用药继续提醒：即使感觉不喘了，也不能擅自停用或减量，否则容易在换季或受凉时复发加重。"
                f"每次吸完记得深漱口并吐掉，若口腔还是发干或出现白斑，下次复诊时请主治医生（{patient['doctor']}医生）当面评估。"
            )
            return "\n\n".join(blocks)
        if prev_topic == "breathing_rehab":
            blocks.append(
                f"接着刚才的居家康复计划：每天分早晚两次、每次练 5–8 分钟缩唇呼吸就足够，不用一次练太久。"
                f"如果走几步就觉得气短或指氧降到 88% 以下，立刻停下来靠坐休息，把今天的情况顺手让我帮您打卡记下来。"
            )
            return "\n\n".join(blocks)
        if prev_topic == "sputum_infection":
            blocks.append(
                f"接着刚才的咳嗽咳痰情况：如果观察 1–2 天痰色越来越黄绿粘稠、痰量增多或出现发烧，不要硬扛，建议尽早挂呼吸科门诊复查血常规和胸片，出门记得带上近期旅程记录和药单。"
            )
            return "\n\n".join(blocks)
        if prev_topic == "night_orthopnea":
            blocks.append(
                f"接着刚才夜间平躺气短的问题：晚上睡觉可以垫两个软枕保持半卧位、床头备好指氧仪，睡前少喝浓茶和过多水。"
                f"如果连续两晚被迫坐起来喘气、或伴有双脚浮肿，请尽快联系医生复诊排查心肺负荷变化。"
            )
            return "\n\n".join(blocks)
        if prev_topic == "cold_weather":
            blocks.append(
                f"接着刚才的换季保暖提醒：明后天如果气温仍低，尽量改在室内慢走和练呼吸操，室内每天中午短暂开窗通风 15 分钟即可，避免冷风直吹。"
            )
            return "\n\n".join(blocks)

    # 5) 专项补充：夜间平躺气短 / 痰黄复诊
    if cur_topic == "night_orthopnea":
        blocks.append(
            f"夜间平躺气短、需要垫高枕头是值得重视的信号，建议{name}：\n"
            f"1. 今晚先采取半卧位（垫高上身约 30°），保持 1–2 升/分低流量吸氧并立即测一次指氧；\n"
            f"2. 留意双脚脚踝有没有按压凹陷的水肿、夜里是否频繁憋醒；\n"
            f"3. 建议尽快在呼吸科/心内科门诊复诊评估，若指氧低于 88% 或明显喘不过气请立即急诊。"
        )
        return "\n\n".join(blocks)

    if cur_topic == "sputum_infection":
        blocks.append(
            f"出院后如果咳嗽咳痰比平时加重、尤其痰色变黄或黄绿粘稠，通常提示气道感染可能有所抬头：\n"
            f"1. 建议尽早预约复诊（带好近期指氧记录与药单），不要自行买抗生素乱吃；\n"
            f"2. 多饮温水、按医嘱坚持规律吸药与有效拍背排痰；\n"
            f"3. 若伴随发烧、静息指氧低于 88% 或说话不成句，请直接急诊就医。"
        )
        return "\n\n".join(blocks)

    # 6) 默认回退到原专科回复引擎
    base_txt = fallback_base_reply_fn(patient, q or ocr_text, urgency, signals, guidance)
    blocks.append(base_txt)
    return "\n\n".join(blocks)
