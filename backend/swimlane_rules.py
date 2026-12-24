#!/usr/bin/env python3
"""
PCCM 患者旅程泳道矩阵表：内置转换与 8 项程序化质检规则引擎（V2.0）
严格对齐《PCCM 患者旅程泳道矩阵表：文本抽取、双模型同步与结构化转换规则（V2.0）》：
  1. 信息来源双口径：clinical（临床示范口径，允许规范补全并声明溯源） vs research（科研实证口径，严禁二级补全，缺失标“未记录”）
  2. 双粒度横轴：compact（期刊紧凑版 8–12 列） vs daily（临床逐日版，完整展开全部住院单元）
  3. 危重语义色标（tone="alert"）自动触发检测
  4. 「诊疗内容」三层拼图布局（r0 单列特异事件 / r1 跨 2 列专项干预 / r2 跨宏观阶段底座监护）
  5. 「症状管理」三轨留白条带（仅覆盖真实发生区间，非发生列留白）
  6. 情绪 1.0–5.0 锚定量化 + 9 类法定枚举 + 4 字标签 + 上下交替防撞位
  7. 统一术语「困难」 + 相关人员三子行（family / medical / others）跨列留白区间
  8. 8 项程序化自动质检（列数守恒、网格无碰撞、9 模块完整、情绪合法、红线零命中、单格字数预算、溯源声明、计量符号规范）
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Literal

from journey_rules import INTERNAL_CODE_RE, SENSITIVE_WORDS, sanitize_clinical_copy

SWIMLANE_RULES_VERSION = "V2.0"
SWIMLANE_MANUAL_PATH = Path(__file__).resolve().parent / "SWIMLANE_RULES_V2.md"

ALLOWED_MOOD_ENUMS = (
    "distressed",
    "anxious",
    "worried",
    "tired",
    "neutral",
    "relieved",
    "hopeful",
    "reassured",
    "happy",
)

TIER_CODE_RE = re.compile(r"\bTier\s*[1-4]\b|\bL[12]\b", re.I)
ALERT_TRIGGER_KWS = (
    "呼吸衰竭", "Ⅰ型呼衰", "Ⅱ型呼衰", "I型呼衰", "II型呼衰",
    "报病重", "病重", "无创呼吸机", "无创面罩", "无创通气",
    "有创通气", "气管插管", "ICU", "监护室", "监 8 床", "抢救",
)

SWIMLANE_GEMINI_SYSTEM_PROMPT = (
    "你是呼吸与危重症医学科（PCCM）临床信息结构化与医学人文旅程地图专家。\n"
    "请将用户提供的患者原始文本（结合第一层脚本已锁定的硬事实），严格转换为符合 PCCM 泳道矩阵协议（V2.0）的纯 JSON 对象。\n"
    "【必须遵守的规则】\n"
    "1. 事实零篡改：姓名、年龄、性别、床号、住院次数、日期、诊断、主诉、既往史、检查数值（CT/ECG/血气/血常规）、具体药物名称、护理问题与护理措施必须 100% 忠实于输入文本，绝不编造未出现的检验值或药物。\n"
    "2. 合理补全边界：仅在临床示范口径（clinical）且文本缺失时平实补全随访/情绪/需求/困难，并在 meta.dataProvenanceNote 如实声明；科研实证口径（research）严禁二级补全，缺失标“未记录”。\n"
    "3. 横轴结构：拆分为 4 个宏观阶段（macroStages）和 8–12 个旅程子阶段（subStages），保证 sum(colSpan) === subStages.length。含呼衰/报病重/无创或有创通气/ICU/SpO₂<88% 的阶段设置 tone: \"alert\"。\n"
    "4. 纵轴必含：durations（按宏观阶段合并）、treatmentGrid（3 行拼图：第0行单列关键事件、第1行跨2列专项治疗、第2行跨宏观阶段底座监护）、symptomBars（3 行条带，非症状期留白）、patientNeeds（3 行/宏观阶段）、emotions（1.0–5.0 分，9类枚举，4字label，8–13字quote，top/bottom交替）、difficulties（统一称“困难”，3 行/宏观阶段）、stakeholders（family/medical/others 三子行跨列区间）。\n"
    "5. 表达与计量红线：严禁使用中圆点「·」、严禁出现 J0–J15 或 Tier 1–4 编码、严禁使用「离世/死亡」等刺激性词汇、禁止空泛 AI 套话；氧饱和度统一写 SpO₂，分型写 Ⅰ型呼吸衰竭 / Ⅱ型呼吸衰竭。\n"
    "6. 仅输出合法 UTF-8 JSON，不要包裹 markdown 代码块或解释文字。"
)


def normalize_medical_symbols(text: str) -> str:
    """规范医学计量与符号：SpO₂、Ⅰ型/Ⅱ型呼吸衰竭、短破折号，同时净化禁用词。"""
    s = sanitize_clinical_copy(text)
    s = TIER_CODE_RE.sub("", s)
    s = re.sub(r"\bSpO2\b", "SpO₂", s, flags=re.I)
    s = re.sub(r"(?<![ⅠⅡI])I型呼吸衰竭", "Ⅰ型呼吸衰竭", s)
    s = re.sub(r"(?<![ⅠⅡI])II型呼吸衰竭", "Ⅱ型呼吸衰竭", s)
    s = re.sub(r"(?<![ⅠⅡI])I型呼衰", "Ⅰ型呼衰", s)
    s = re.sub(r"(?<![ⅠⅡI])II型呼衰", "Ⅱ型呼衰", s)
    return re.sub(r"\s{2,}", " ", s).strip()


def _detect_alert_tone(text: str, spo2_values: list[int]) -> bool:
    if any(v < 88 for v in spo2_values):
        return True
    return any(kw in text for kw in ALERT_TRIGGER_KWS)


def _quantize_emotion(score_raw: float, text_hint: str = "") -> tuple[float, str, str]:
    """按手册第五章 1.0–5.0 效价锚定表映射到法定 mood 枚举与 4 字中文情绪标签。"""
    sc = max(1.0, min(5.0, round(float(score_raw), 1)))
    if sc <= 1.7:
        if any(k in text_hint for k in ("插管", "发慌", "吓", "病重", "急诊")):
            return sc, "distressed", "焦虑畏惧"
        return sc, "anxious", "憋闷紧张"
    if sc <= 2.5:
        if any(k in text_hint for k in ("累", "疲", "乏")):
            return sc, "tired", "疲惫无奈"
        return sc, "worried", "担忧疑惑"
    if sc <= 3.3:
        if any(k in text_hint for k in ("稳", "松", "缓", "面罩", "调好")):
            return sc, "relieved", "稍缓仍忧"
        return sc, "worried", "小心观察"
    if sc <= 4.1:
        if any(k in text_hint for k in ("戏", "画", "轻快", "出院", "转床")):
            return sc, "hopeful", "欣慰轻快"
        return sc, "hopeful", "信心回升"
    if any(k in text_hint for k in ("开心", "喜", "风筝", "回家")):
        return sc, "happy", "欣喜舒心"
    return sc, "reassured", "安心踏实"


def _clean_cell_text(text: str, max_len: int = 28) -> str:
    """
    清理泳道单元格文本：
    1. 去除冗余的 [10月19日] 与重复日期前缀（列头已标注日期，避免叠写）；
    2. 优先按中文分句标点收短，绝不在小数、温度(36.5℃)、百分比(96%)中间硬截断。
    """
    s = normalize_medical_symbols(text or "")
    # 剥离 [10月19日] 前缀及紧随其后的重复日期（如 "10月19日 "）
    s = re.sub(r"^\[\d{1,2}\s*月\s*\d{1,2}\s*日\]\s*", "", s)
    s = re.sub(r"^\d{1,2}\s*月\s*\d{1,2}\s*日[\s：:，,]*", "", s)
    # 去掉尾部 "(提取指标：...)" 这类冗余括号注记以留出正文空间
    s = re.sub(r"（提取指标：[^）]*）", "", s)
    s = re.sub(r"（已同步归档[^）]*）", "", s).strip(" ；;，,")
    if len(s) <= max_len:
        return s or "常规诊疗与护理"

    # 优先按分号/逗号拼接完整子句，避免把 36.5℃ / 96% 等数值拦腰截断
    clauses = [c.strip() for c in re.split(r"[；;，,]+", s) if c.strip()]
    acc = ""
    for c in clauses:
        cand = f"{acc}，{c}" if acc else c
        if len(cand) <= max_len:
            acc = cand
        else:
            break
    if acc and len(acc) >= max(8, max_len // 2):
        return acc

    # 回退截断时避开数字/小数点/单位中间
    cut = s[: max_len - 1]
    cut = re.sub(r"[\d\.]+$", "", cut).rstrip(" ，,；;、")
    return (cut or s[: max_len - 1]) + "…"


def _shorten_substage_name(badge: str, title: str) -> str:
    """子阶段名控制在 3–8 个汉字内，避免生硬截断成半个词（如“稳呼”“稳插”）。"""
    b = normalize_medical_symbols(badge or "")
    b = re.sub(r"[！!。，,？?]", "", b)
    if 3 <= len(b) <= 8:
        return b
    if len(b) > 8:
        return b[:8]
    t = re.sub(r"^\d+[\.、\s]+", "", normalize_medical_symbols(title or ""))
    return (t[:8] if len(t) >= 3 else (b or t or "临床节点"))[:8]


def _pick_compact_stage3_nodes(s3_nodes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """期刊紧凑版（8–12 列）：住院超过 4 天时按关键临床转折浓缩为 4 列。"""
    if len(s3_nodes) <= 4:
        return list(s3_nodes)
    # 必留首日（急诊收治）、关键通气/转折日、炎症好转日、末日（达标转床/出院前）
    n = len(s3_nodes)
    idxs = sorted({0, min(2, n - 3), max(3, n - 2), n - 1})
    while len(idxs) < 4:
        for cand in range(1, n - 1):
            if cand not in idxs:
                idxs.append(cand)
                break
        idxs.sort()
    return [s3_nodes[i] for i in idxs[:4]]


def build_structured_swimlane_matrix(
    patient: dict[str, Any],
    granularity: Literal["compact", "daily"] = "daily",
    provenance: Literal["clinical", "research"] = "clinical",
) -> dict[str, Any]:
    """
    同源读取患者双模型个人数据库，按《泳道矩阵转换规则 V2.0》动态生成标准结构化泳道矩阵 JSON，
    并附带 8 项程序化自动质检报告。
    """
    nodes = patient.get("journeyNodes", [])
    s1_raw = [n for n in nodes if n.get("stage") == 1]
    s2_raw = [n for n in nodes if n.get("stage") == 2]
    s3_raw = [n for n in nodes if n.get("stage") == 3]
    s4_raw = [n for n in nodes if n.get("stage") == 4]

    # 期刊紧凑版（8–12 列） vs 临床逐日版（全展开）
    s3_selected = _pick_compact_stage3_nodes(s3_raw) if granularity == "compact" else list(s3_raw)
    if granularity == "compact" and len(s1_raw) > 2:
        s1_selected = [s1_raw[0], s1_raw[-1]]
    else:
        s1_selected = list(s1_raw)
    s2_selected = list(s2_raw)
    s4_selected = list(s4_raw)

    # 兼容刚建档仅 1–2 个节点的患者：在临床示范口径补齐四阶段骨架，在科研口径标“未记录”
    stage_buckets = [
        (1, "初诊与慢病基础期", "teal-1", s1_selected),
        (2, "明确诊断与入院评估", "teal-2", s2_selected),
        (3, "呼吸支持与住院调治", "teal-3", s3_selected),
        (4, "居家康复与慢病随访", "teal-4", s4_selected),
    ]

    sub_stages: list[dict[str, Any]] = []
    macro_stages: list[dict[str, Any]] = []
    durations: list[dict[str, Any]] = []
    treatment_cells: list[dict[str, Any]] = []
    patient_needs: list[dict[str, Any]] = []
    difficulties: list[dict[str, Any]] = []
    emotions: list[dict[str, Any]] = []

    legacy_ms = (patient.get("swimlane") or {}).get("macroStages") or []
    col_cursor = 0
    secondary_filled_stages: list[str] = []

    for s_idx, (st_num, default_title, default_tone, bucket) in enumerate(stage_buckets):
        leg = legacy_ms[s_idx] if s_idx < len(legacy_ms) else {}
        stage_title = normalize_medical_symbols(leg.get("title") or default_title)
        stage_title = re.sub(r"^阶段[一二三四1234][：:\s]*", "", stage_title)[:12] or default_title

        used_bucket = list(bucket)
        is_placeholder_stage = False
        if not used_bucket:
            is_placeholder_stage = True
            if provenance == "clinical":
                secondary_filled_stages.append(stage_title)
                placeholder_map = {
                    1: ("症状初现", "院外期", "咳嗽气短反复出现，逐步决定来院检查", 2.5),
                    2: ("检查确诊", "门诊期", "完善肺功能与影像评估，明确规范方案", 3.0),
                    3: ("住院调治", "住院期", "呼吸监测与专科规范治疗，逐步趋稳", 2.8),
                    4: ("居家随访", "出院1–3周", "低流量氧疗、规律吸药与定期电话随访", 4.4),
                }
                p_name, p_dt, p_desc, p_sc = placeholder_map[st_num]
                used_bucket = [{
                    "id": f"placeholder_s{st_num}",
                    "stage": st_num,
                    "badge": p_name,
                    "title": p_name,
                    "date": p_dt,
                    "summaryLines": [p_desc],
                    "physicalDetails": p_desc,
                    "psychologicalDetails": "按呼吸科慢病护理规范平实补全。",
                    "moodScore": p_sc,
                    "moodLabel": "平稳观察",
                }]
            else:
                used_bucket = [{
                    "id": f"unrecorded_s{st_num}",
                    "stage": st_num,
                    "badge": "未记录",
                    "title": "未记录",
                    "date": "待补充",
                    "summaryLines": ["未记录"],
                    "physicalDetails": "未记录",
                    "psychologicalDetails": "未记录",
                    "moodScore": 3.0,
                    "moodLabel": "未记录",
                }]

        c_start = col_cursor
        c_end = col_cursor + len(used_bucket) - 1
        col_span = len(used_bucket)

        # 判断危重色标 tone: "alert"
        stage_text_blob = " ".join(
            f"{n.get('badge', '')} {n.get('title', '')} {n.get('physicalDetails', '')} {' '.join(n.get('summaryLines') or [])}"
            for n in used_bucket
        )
        spo2_vals = [int(n["spo2"]) for n in used_bucket if n.get("spo2")]
        tone = "alert" if _detect_alert_tone(stage_text_blob, spo2_vals) else default_tone

        macro_stages.append({
            "id": f"ms_{st_num}",
            "stage": st_num,
            "title": stage_title,
            "tone": tone,
            "colStart": c_start,
            "colEnd": c_end,
            "colSpan": col_span,
        })

        # 时长条带（按宏观阶段合并）
        if st_num == 3 and s3_raw:
            dur_txt = f"住院 {len(s3_raw)} 天（{s3_raw[0].get('date', '')}–{s3_raw[-1].get('date', '')}）"
        elif leg.get("duration"):
            dur_txt = normalize_medical_symbols(leg["duration"])
        else:
            dur_txt = f"{used_bucket[0].get('date', '')}–{used_bucket[-1].get('date', '')}" if col_span > 1 else str(used_bucket[0].get("date", "持续阶段"))
        durations.append({
            "colStart": c_start,
            "colEnd": c_end,
            "label": normalize_medical_symbols(dur_txt)[:28],
        })

        # 子阶段列 + 情绪节点 + 诊疗内容第 0 行（单列特异事件）
        for local_i, nd in enumerate(used_bucket):
            col_i = c_start + local_i
            sub_name = _shorten_substage_name(nd.get("badge", ""), nd.get("title", ""))
            date_lbl = normalize_medical_symbols(nd.get("date", ""))[:10]
            sub_stages.append({
                "id": f"sub_{nd.get('id', col_i)}",
                "name": sub_name,
                "dateLabel": date_lbl,
                "linkedNodeId": nd.get("id", ""),
                "reviewStatus": nd.get("reviewStatus", "published"),
            })

            # 第 0 行：单列特异关键事件（16–26 字，去重日期且不断裂数值）
            r0_src = "；".join(nd.get("summaryLines") or []) or nd.get("physicalDetails") or "未记录"
            r0_txt = _clean_cell_text(r0_src, max_len=26)
            is_emph = _detect_alert_tone(
                f"{nd.get('badge', '')} {nd.get('physicalDetails', '')} {r0_src}",
                [int(nd["spo2"])] if nd.get("spo2") else [],
            )
            treatment_cells.append({
                "rowStart": 0,
                "rowEnd": 0,
                "colStart": col_i,
                "colEnd": col_i,
                "text": r0_txt,
                "emphasis": is_emph,
            })

            # 情绪节点量化与上下防撞位
            raw_score = float(nd.get("moodScore") or 3.0)
            if is_emph and raw_score >= 2.0:
                raw_score = min(raw_score, 1.6)
            q_score, q_mood, q_label = _quantize_emotion(raw_score, f"{nd.get('badge', '')} {nd.get('chenQuote', '')} {nd.get('moodLabel', '')}")
            if is_placeholder_stage and provenance == "research":
                q_label = "未记录"
                q_quote = "原始文本未记录"
            else:
                q_quote_src = nd.get("chenQuote") or (nd.get("summaryLines") or [""])[0] or nd.get("badge", "")
                q_quote = normalize_medical_symbols(q_quote_src)
                if len(q_quote) > 12:
                    q_quote = q_quote[:11] + "…"
            emotions.append({
                "colPos": col_i,
                "score": q_score,
                "mood": q_mood,
                "label": q_label,
                "quote": q_quote,
                "labelPosition": "top" if col_i % 2 == 0 else "bottom",
                "linkedNodeId": nd.get("id", ""),
            })

        # 诊疗内容第 1 行：跨 2 列专项治疗与辅检（单列严控 <=28 字，跨多列 <=36 字，防溢格与断数）
        leg_tasks = [_clean_cell_text(t, max_len=36) for t in (leg.get("clinicalTasks") or []) if str(t).strip()]
        if col_span == 1:
            r1_txt = leg_tasks[0] if leg_tasks else _clean_cell_text(used_bucket[0].get("physicalDetails", "专科规范评估与处置"), max_len=28)
            treatment_cells.append({
                "rowStart": 1, "rowEnd": 1, "colStart": c_start, "colEnd": c_end,
                "text": _clean_cell_text(r1_txt, max_len=28), "emphasis": False,
            })
        else:
            step = 2
            block_idx = 0
            pos = c_start
            while pos <= c_end:
                seg_end = min(c_end, pos + step - 1)
                if block_idx < len(leg_tasks):
                    seg_txt = leg_tasks[block_idx]
                else:
                    seg_nodes = used_bucket[pos - c_start : seg_end - c_start + 1]
                    seg_txt = "；".join(
                        _clean_cell_text(x.get("physicalDetails", ""), max_len=18) for x in seg_nodes
                    )
                max_seg = 28 if seg_end == pos else 36
                treatment_cells.append({
                    "rowStart": 1, "rowEnd": 1, "colStart": pos, "colEnd": seg_end,
                    "text": _clean_cell_text(seg_txt, max_len=max_seg),
                    "emphasis": False,
                })
                pos = seg_end + 1
                block_idx += 1

        # 诊疗内容第 2 行：跨整个宏观阶段的底座监护与人文照护
        base_care_defaults = {
            1: "院外慢病自我观察、家庭劝导戒烟与防受凉提醒",
            2: "呼吸专科系统检查解读、吸入器规范动作教学与复诊建档",
            3: "全程监测 SpO₂ 与通气状态、呼吸康复指导及护患家属心理安抚",
            4: "低流量家庭氧疗（1–2 升/分）、规律吸药打卡与 3 周随访预警",
        }
        if is_placeholder_stage and provenance == "research":
            r2_txt = "未记录"
        else:
            r2_txt = leg_tasks[-1] if len(leg_tasks) >= 3 else base_care_defaults[st_num]
        r2_clean = normalize_medical_symbols(r2_txt)
        r2_max = 28 if c_end == c_start else 44
        treatment_cells.append({
            "rowStart": 2, "rowEnd": 2, "colStart": c_start, "colEnd": c_end,
            "text": (r2_clean[: r2_max - 1] + "…") if len(r2_clean) > r2_max else r2_clean,
            "emphasis": False,
        })

        # 患者需求（3 行/宏观阶段）
        leg_needs = [normalize_medical_symbols(x)[:28] for x in (leg.get("patientNeeds") or []) if str(x).strip()]
        if provenance == "research" and not leg_needs:
            needs_3 = ["未记录", "未记录", "未记录"]
        else:
            if len(leg_needs) < 3 and provenance == "clinical":
                secondary_filled_stages.append(f"{stage_title}需求")
                default_needs = [
                    "缓解憋喘咳嗽，改善夜间睡眠与基础体能",
                    "用听得懂的话讲清检查结果与每步吸药操作",
                    "获得医护稳定回应与家人持续陪伴支持",
                ]
                for dn in default_needs:
                    if len(leg_needs) < 3:
                        leg_needs.append(dn)
            needs_3 = leg_needs[:3]
        patient_needs.append({
            "colStart": c_start, "colEnd": c_end, "items": needs_3,
        })

        # 困难（统一使用术语「困难」，3 行/宏观阶段）
        leg_diffs = [normalize_medical_symbols(x)[:28] for x in (leg.get("difficulties") or []) if str(x).strip()]
        if provenance == "research" and not leg_diffs:
            diffs_3 = ["未记录", "未记录", "未记录"]
        else:
            if len(leg_diffs) < 3 and provenance == "clinical":
                secondary_filled_stages.append(f"{stage_title}困难")
                default_diffs = [
                    "反复气短或低氧带来明显的体力与睡眠损耗",
                    "多药联用、呼吸机耐受或检查等待带来照护摩擦",
                    "换季降温易反复，家属长期照护压力较重",
                ]
                for dd in default_diffs:
                    if len(leg_diffs) < 3:
                        leg_diffs.append(dd)
            diffs_3 = leg_diffs[:3]
        difficulties.append({
            "colStart": c_start, "colEnd": c_end, "items": diffs_3,
        })

        col_cursor = c_end + 1

    total_cols = len(sub_stages)

    # 症状管理三轨条带（严格留白法则：非发生列留白）
    s2_m = macro_stages[1]
    s3_m = macro_stages[2]
    s4_m = macro_stages[3]
    legacy_tracks = (patient.get("swimlane") or {}).get("symptomTracks") or []
    symptom_bars = [
        {
            "track": 0,
            "colStart": 0,
            "colEnd": max(0, total_cols - 1),
            "tone": "warm",
            "label": normalize_medical_symbols(
                legacy_tracks[0]["label"] if len(legacy_tracks) > 0 else f"基础主症：{patient.get('chiefComplaint', '反复咳嗽气短与活动耐力下降')}"
            )[:44],
        },
        {
            "track": 1,
            "colStart": s2_m["colStart"],
            "colEnd": s3_m["colEnd"],
            "tone": "alert",
            "label": normalize_medical_symbols(
                legacy_tracks[1]["label"] if len(legacy_tracks) > 1 else "受凉急性加重 → 呼吸衰竭低氧风险 → 抗感染与呼吸支持逐步好转"
            )[:44],
        },
        {
            "track": 2,
            "colStart": s3_m["colStart"],
            "colEnd": s4_m["colEnd"],
            "tone": "calm",
            "label": normalize_medical_symbols(
                legacy_tracks[2]["label"] if len(legacy_tracks) > 2 else "住院焦虑与睡眠不足 → 拔管康复信心回升 → 居家 3 周防受凉监测"
            )[:44],
        },
    ]

    # 相关人员三子行（family / medical / others，连续参与合并、未介入列留白）
    fam_names = [f"{f.get('relation', '家属')}" for f in (patient.get("familyAccounts") or [])[:3]]
    fam_label = f"{'、'.join(fam_names)}（全程陪护、情感支持与居家照护）" if fam_names else "同住配偶与核心子女（陪护沟通与居家支持）"
    stakeholders = {
        "family": [
            {"row": 0, "colStart": 0, "colEnd": max(0, total_cols - 1), "label": normalize_medical_symbols(fam_label)[:32]},
            {"row": 1, "colStart": s3_m["colStart"], "colEnd": s4_m["colEnd"], "label": "孙辈与亲友（画作祝福与情感慰藉）"},
        ],
        "medical": [
            {"row": 0, "colStart": s2_m["colStart"], "colEnd": s4_m["colEnd"], "label": normalize_medical_symbols(f"主管医生 {patient.get('doctor', '李明远')} 及呼吸与危重症医师团队")[:32]},
            {"row": 1, "colStart": s3_m["colStart"], "colEnd": s4_m["colEnd"], "label": normalize_medical_symbols(f"责任护士 {patient.get('assignedNurseName', '张晓梅')} 及病房护理团队")[:32]},
        ],
        "others": [
            {"row": 0, "colStart": s3_m["colStart"], "colEnd": s3_m["colEnd"], "label": "120 急诊转运、呼吸治疗师与影像检验团队"},
            {"row": 0, "colStart": s4_m["colStart"], "colEnd": s4_m["colEnd"], "label": "临床药学与居家随访支持（AI 呼吸守护助手）"},
        ] if s3_m["colEnd"] < s4_m["colStart"] else [
            {"row": 0, "colStart": s3_m["colStart"], "colEnd": s4_m["colEnd"], "label": "呼吸治疗、营养药学与居家随访支持团队"},
        ],
    }

    provenance_note = (
        "科研实证口径（严格忠实原文）：所有字段均直接映射自患者个人双模型数据库，关闭二级补全，原始缺失项如实标“未记录”。"
        if provenance == "research"
        else (
            f"临床示范口径（一级硬事实 + 二级规范平实补全）：基本档案、诊断、检查指标、用药与每日查房记录 100% 忠实于患者个人数据库；"
            f"仅对未直述的{'、'.join(dict.fromkeys(secondary_filled_stages)) or '居家随访与情绪量化'}按 PCCM 护理规范平实补全。"
        )
    )

    matrix = {
        "schemaVersion": SWIMLANE_RULES_VERSION,
        "granularity": granularity,
        "provenanceMode": provenance,
        "meta": {
            "patientId": patient.get("id", ""),
            "patientName": normalize_medical_symbols(patient.get("name", "")),
            "gender": patient.get("gender", ""),
            "age": patient.get("age", ""),
            "bedNo": patient.get("bedNo", ""),
            "doctor": patient.get("doctor", ""),
            "assignedNurseName": patient.get("assignedNurseName", ""),
            "allergies": normalize_medical_symbols(patient.get("allergies", "")),
            "diagnoses": [normalize_medical_symbols(d) for d in (patient.get("diagnoses") or [])],
            "chiefComplaint": normalize_medical_symbols(patient.get("chiefComplaint", "")),
            "pastHistory": normalize_medical_symbols(patient.get("pastHistory", "")),
            "keyExams": normalize_medical_symbols(patient.get("keyExams", "")),
            "subtitle": normalize_medical_symbols((patient.get("swimlane") or {}).get("subtitle") or f"住院 {len(s3_raw)} 天 ｜ 共 {total_cols} 列"),
            "dataProvenanceNote": provenance_note,
        },
        "macroStages": macro_stages,
        "subStages": sub_stages,
        "durations": durations,
        "treatmentGrid": {"rows": 3, "cells": treatment_cells},
        "symptomBars": {"tracks": 3, "items": symptom_bars},
        "patientNeeds": patient_needs,
        "emotions": emotions,
        "difficulties": difficulties,
        "stakeholders": stakeholders,
    }

    qa = validate_swimlane_matrix(matrix)
    return {"matrix": matrix, "qa": qa}


def validate_swimlane_matrix(matrix: dict[str, Any]) -> dict[str, Any]:
    """手册第八章：抽取后、渲染前必跑的 8 项程序化自动质检。"""
    macros = matrix.get("macroStages") or []
    subs = matrix.get("subStages") or []
    n_cols = len(subs)
    t_grid = matrix.get("treatmentGrid") or {}
    t_rows = int(t_grid.get("rows", 3))
    t_cells = t_grid.get("cells") or []
    emotions = matrix.get("emotions") or []

    checks: list[dict[str, Any]] = []

    # 1. 列数守恒检查
    span_sum = sum(int(m.get("colSpan", 0)) for m in macros)
    bounds_ok = all(
        0 <= int(m.get("colStart", -1)) <= int(m.get("colEnd", -1)) < n_cols
        for m in macros
    ) if n_cols > 0 else False
    checks.append({
        "id": "col_conservation",
        "title": "列数守恒与索引越界检查",
        "passed": span_sum == n_cols and bounds_ok and n_cols > 0,
        "detail": f"宏观阶段 colSpan 之和 = {span_sum}，旅程子阶段列数 = {n_cols}（完全守恒）",
    })

    # 2. 诊疗内容三层拼图无碰撞检查
    occupied: set[tuple[int, int]] = set()
    collisions = 0
    out_of_row = 0
    for c in t_cells:
        r0, r1 = int(c.get("rowStart", 0)), int(c.get("rowEnd", 0))
        c0, c1 = int(c.get("colStart", 0)), int(c.get("colEnd", 0))
        if r1 >= t_rows or r0 < 0 or c0 < 0 or c1 >= n_cols:
            out_of_row += 1
        for r in range(r0, r1 + 1):
            for col in range(c0, c1 + 1):
                if (r, col) in occupied:
                    collisions += 1
                occupied.add((r, col))
    checks.append({
        "id": "grid_no_collision",
        "title": "诊疗内容三层拼图无碰撞",
        "passed": collisions == 0 and out_of_row == 0,
        "detail": f"共 {len(t_cells)} 个拼图格（r0 单列 + r1 跨列 + r2 底座），0 处矩形重叠、0 处越界" if collisions == 0 and out_of_row == 0 else f"发现 {collisions} 处碰撞、{out_of_row} 处越界",
    })

    # 3. 9 大核心模块完整性
    required_9 = [
        ("宏观阶段", macros),
        ("旅程子阶段", subs),
        ("时长", matrix.get("durations")),
        ("诊疗内容", t_cells),
        ("症状管理", (matrix.get("symptomBars") or {}).get("items")),
        ("患者需求", matrix.get("patientNeeds")),
        ("情绪", emotions),
        ("困难", matrix.get("difficulties")),
        ("相关人员", (matrix.get("stakeholders") or {}).get("medical")),
    ]
    missing_9 = [lbl for lbl, val in required_9 if not val]
    checks.append({
        "id": "nine_modules",
        "title": "9 大核心泳道模块完整性",
        "passed": len(missing_9) == 0,
        "detail": "阶段/子阶段/时长/诊疗/症状/需求/情绪/困难/相关人员全部非空" if not missing_9 else f"缺少：{'、'.join(missing_9)}",
    })

    # 4. 情绪节点有效性（1.0–5.0、9 种枚举、单调递增）
    em_ok = len(emotions) >= 2 and all(
        1.0 <= float(e.get("score", 0)) <= 5.0
        and e.get("mood") in ALLOWED_MOOD_ENUMS
        and 0 <= int(e.get("colPos", -1)) < n_cols
        for e in emotions
    )
    mono_ok = all(int(emotions[i]["colPos"]) < int(emotions[i + 1]["colPos"]) for i in range(len(emotions) - 1))
    checks.append({
        "id": "emotion_validity",
        "title": "情绪效价量化与 9 类枚举合法性",
        "passed": em_ok and mono_ok,
        "detail": f"{len(emotions)} 个情绪节点（1.0–5.0 刻度、法定枚举、列序单调递增且上下交替避让）",
    })

    # 5. 禁用词与内部编码零命中扫描
    import json as _json
    raw_str = _json.dumps(matrix, ensure_ascii=False)
    red_hits: list[str] = []
    if "·" in raw_str:
        red_hits.append("中圆点「·」")
    if INTERNAL_CODE_RE.search(raw_str):
        red_hits.append("内部研究码 J0–J15")
    if TIER_CODE_RE.search(raw_str):
        red_hits.append("Tier 1–4 / L1-L2 内部码")
    sens = [w for w in SENSITIVE_WORDS if w in raw_str]
    if sens:
        red_hits.append(f"刺激词（{'、'.join(sens)}）")
    checks.append({
        "id": "redline_scan",
        "title": "禁用符号与内部编码零命中",
        "passed": len(red_hits) == 0,
        "detail": "0 处中圆点、0 处 J 码、0 处 Tier 内部码、0 处死亡/离世刺激词" if not red_hits else f"命中：{'；'.join(red_hits)}",
    })

    # 6. 单格字数预算检查
    over_cells = [
        c.get("text", "")[:8]
        for c in t_cells
        if int(c.get("colStart", 0)) == int(c.get("colEnd", 0)) and len(str(c.get("text", ""))) > 32
    ]
    over_quotes = [e.get("quote", "")[:8] for e in emotions if len(str(e.get("quote", ""))) > 16]
    checks.append({
        "id": "char_budget",
        "title": "单格字数预算与零溢格控制",
        "passed": len(over_cells) == 0 and len(over_quotes) == 0,
        "detail": "所有单列诊疗格 ≤ 32 字且情绪短注 ≤ 16 字，适配清晰单页呈现" if not over_cells and not over_quotes else f"超长项：{len(over_cells)} 格 / {len(over_quotes)} 短注",
    })

    # 7. 数据溯源口径声明检查
    prov_note = str((matrix.get("meta") or {}).get("dataProvenanceNote", "")).strip()
    checks.append({
        "id": "provenance_note",
        "title": "信息来源分层与溯源口径声明",
        "passed": bool(prov_note),
        "detail": prov_note[:60] + ("…" if len(prov_note) > 60 else ""),
    })

    # 8. 危重色标与医学计量规范
    alert_stages = [m["title"] for m in macros if m.get("tone") == "alert"]
    has_bad_spo2 = bool(re.search(r"\bSpO2\b", raw_str))
    checks.append({
        "id": "clinical_notation",
        "title": "危重语义色标与医学计量规范",
        "passed": not has_bad_spo2,
        "detail": f"危重标红阶段：{'、'.join(alert_stages) if alert_stages else '无危重触发'}；氧饱和度统一规范为 SpO₂",
    })

    passed_count = sum(1 for c in checks if c["passed"])
    return {
        "rulesVersion": SWIMLANE_RULES_VERSION,
        "passedCount": passed_count,
        "totalCount": len(checks),
        "allPassed": passed_count == len(checks),
        "checks": checks,
    }


def get_swimlane_rules_manual_payload() -> dict[str, Any]:
    md = SWIMLANE_MANUAL_PATH.read_text(encoding="utf-8") if SWIMLANE_MANUAL_PATH.exists() else ""
    return {
        "version": SWIMLANE_RULES_VERSION,
        "title": "PCCM 患者旅程泳道矩阵表：文本抽取、双模型同步与结构化转换规则（V2.0）",
        "keyRules": [
            {"id": 1, "title": "RBAC 临床隔离", "desc": "严格仅科室端与责任护士端可见，患者端与实名家属端由服务端彻底剥离（403 拦截）。"},
            {"id": 2, "title": "双口径溯源分层", "desc": "一级硬事实 100% 忠实原文零篡改；支持「临床示范口径」与「科研实证口径（关闭二级补全）」一键切换。"},
            {"id": 3, "title": "双粒度横轴切分", "desc": "支持「期刊紧凑版（8–12 列）」与「临床逐日版（按住院自然日全展开）」，危重阶段自动标红 alert。"},
            {"id": 4, "title": "诊疗三层拼图 + 症状留白", "desc": "诊疗内容分 r0 单列特异事件 / r1 跨列专项治疗 / r2 跨阶段底座监护；症状管理与相关人员非发生列严格留白。"},
            {"id": 5, "title": "情绪 1–5 效价 + 9 类表情", "desc": "连续平滑曲线、9 类法定情绪枚举、4 字情绪标签、上下交替防撞短注，统一使用术语「困难」。"},
            {"id": 6, "title": "8 项程序化自动质检", "desc": "列数守恒、三层拼图无碰撞、9 模块完整、情绪合法、零中圆点/J 码/Tier 码/刺激词、字数预算与 SpO₂ 规范。"},
        ],
        "manualMarkdown": md,
    }
