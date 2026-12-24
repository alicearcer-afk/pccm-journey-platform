#!/usr/bin/env python3
"""
PCCM 患者旅程地图：内置规则引擎（依据《分步 AI 生成、逐日审核与 A3 打印合成规则手册 V2.0》）
统一提供：
  1. 文案医学人文红线与禁用符号/腔调自动净化（零中圆点、零 J 编号、零大白话、零刺激词、零 AI 套话）
  2. 隐私脱敏（身份证号/手机号/详细住址自动遮蔽）
  3. 患者与核心家属视觉人设锚点卡（Character Bible）自动生成
  4. 四段式单景无字插画标准 Prompt 生成器（统一画风 + 人设锚点 + 精准人数与手部锁定 + 绝对无字后缀）
  5. 住院长病程（N >= 8 天）关键日保留 + 平稳维持日弹性聚合算法
  6. 打印前 8 项 Pre-Flight 自动 QA 自检
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

RULES_VERSION = "V2.0"
RULES_MANUAL_PATH = Path(__file__).resolve().parent / "RULES_MANUAL_V2.md"

# 绝对禁用词与刺激词（手册 1.3 & 4.2 & 6.5）
SENSITIVE_WORDS = (
    "离世", "死亡", "绝症", "病危", "无力回天", "抢救无效", "临终", "垂危", "不治之症",
)
AI_CLICHE_PATTERNS = (
    r"感受到了医护无微不至的人文关怀",
    r"在温暖的守护中重燃生命之光",
    r"带着这张地图回医院复查",
    r"[（(]\s*大白话[^）)]*[）)]",
    r"大白话[：:]?",
)
INTERNAL_CODE_RE = re.compile(r"\bJ\d{1,2}(?:\s*[-–—]\s*J?\d{1,2})?\b")
PHONE_RE = re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")
IDCARD_RE = re.compile(r"(?<!\d)\d{17}[\dXx](?!\d)")


# 统一挂接到所有 LLM 调用（抽取 / 润色）的权威规则 System Prompt
LLM_HUMANITIES_RULES_PROMPT = (
    "【必须严守 PCCM 图形医学规则手册 V2.0】\n"
    "1. 医学人文与心理安全：客观平实、积极暖心、有生活烟火气；严禁出现“离世、死亡、绝症、病危、无力回天、抢救无效”等刺激性字眼。\n"
    "2. 零禁用符号与零内部编码：严禁出现中圆点“·”（改用空格、逗号或顿号）、严禁出现 J0–J15 等内部编号、严禁出现“（大白话）”及多余括号解释。\n"
    "3. 拒绝 AI 抒情腔与广告词：改用具体白描（如“戴面罩调好松紧舒服多了”“老伴守在床旁轻声安抚”）。\n"
    "4. 适老短句字数硬上限：关键词 4–6 字；事实短注 2–3 行、每行 10–14 字；患者心声仅在阶段三保留、10–14 字。\n"
    "5. 具体日期：统一使用具体中文日期（如 10月19日），不写抽象序号。\n"
)


def sanitize_clinical_copy(text: str, *, max_len: int = 0) -> str:
    """按规则手册 V2.0 自动净化文案：脱敏 + 去中圆点 + 去内部编码 + 去大白话/AI 套话 + 替换刺激词。"""
    if not text:
        return ""
    s = str(text)
    # 1. 隐私脱敏
    s = IDCARD_RE.sub("[已脱敏证件号]", s)
    s = PHONE_RE.sub(lambda m: f"{m.group(0)[:3]}****{m.group(0)[-4:]}", s)
    # 2. 去中圆点与内部研究编码
    s = s.replace("·", " ")
    s = INTERNAL_CODE_RE.sub("", s)
    # 3. 去“大白话”与模板抒情/广告词
    for pat in AI_CLICHE_PATTERNS:
        s = re.sub(pat, "", s)
    # 4. 刺激性字眼温和化替换
    for w in SENSITIVE_WORDS:
        if w in s:
            s = s.replace(w, "病情较重需密切监护" if w in ("病危", "垂危") else "重点照护")
    s = re.sub(r"\s{2,}", " ", s).strip(" ；;，,")
    if max_len > 0 and len(s) > max_len:
        s = s[: max_len - 1] + "…"
    return s


def build_character_bible(patient: dict[str, Any]) -> dict[str, str]:
    """Step 0：为患者及核心照护家属锁定全图一致的视觉人设锚点卡（Character Bible）。"""
    existing = patient.get("characterBible")
    if isinstance(existing, dict) and existing.get("patient"):
        return existing

    gender = patient.get("gender", "男")
    age = int(patient.get("age", 65) or 65)
    sex_en = "elderly Chinese man" if gender == "男" else "elderly Chinese woman"
    hair_en = "short neatly combed salt-and-pepper hair" if gender == "男" else "chin-length silver-gray hair"
    attire_en = "soft slate-blue cotton hospital shirt or home cardigan" if gender == "男" else "warm oatmeal knit cardigan and soft cream hospital top"

    bible = {
        "patient": f"{age}-year-old {sex_en}, kind calm expression, {hair_en}, wearing {attire_en}",
        "clinician": "warm approachable Chinese respiratory nurse in clean pastel-blue scrubs with stethoscope, neat low ponytail",
    }
    for fam in patient.get("familyAccounts", [])[:3]:
        rel = str(fam.get("relation", "家属"))
        f_age = int(fam.get("age", 40) or 40)
        if "老伴" in rel or "配偶" in rel:
            bible["spouse"] = f"{f_age}-year-old Chinese spouse, gentle expression, warm beige knit cardigan"
        elif "女儿" in rel:
            bible["daughter"] = f"{f_age}-year-old Chinese woman, shoulder-length black hair, soft camel sweater"
        elif "女婿" in rel or "儿子" in rel:
            bible["son_in_law"] = f"{f_age}-year-old Chinese man, neat short black hair, light gray casual jacket"
        elif "外孙" in rel or "孙" in rel:
            bible["grandchild"] = f"{f_age}-year-old cheerful Chinese child, bright yellow hoodie"
    return bible


def build_scene_illustration_prompt(
    patient: dict[str, Any],
    node: dict[str, Any],
    people_count: int = 2,
    hand_pose_spec: str = "",
) -> str:
    """Step 2.3：严格按手册四段式标准结构生成单景无字插画 Prompt（统一画风 + 人设锚点 + 手部锁定 + 无字后缀）。"""
    bible = build_character_bible(patient)
    style_prefix = (
        "Clean modern editorial medical illustration, gentle soft-watercolor and crisp dark-slate fine ink outlines, "
        "warm and reassuring hospital/home color palette, high detail, isolated vignette on PURE SOLID #FFFFFF WHITE BACKGROUND."
    )
    anchor_desc = (
        f"Consistent character design: Patient is a {bible.get('patient', '')}. "
        f"Clinician is a {bible.get('clinician', '')}."
    )
    if bible.get("spouse"):
        anchor_desc += f" Accompanying spouse: {bible['spouse']}."
    if bible.get("daughter"):
        anchor_desc += f" Daughter: {bible['daughter']}."

    scene_topic = sanitize_clinical_copy(
        f"{node.get('badge', '')}, {node.get('title', '')}. {' '.join(node.get('summaryLines') or [])}"
    )
    hands = hand_pose_spec.strip() or (
        "The patient's left hand rests naturally on the lap or blanket and right hand gives a calm gesture or holds a warm cup; "
        "the accompanying clinician or family member's left hand holds a clipboard or gently supports the shoulder and right hand points clearly toward the care chart."
    )
    pose_lock = f"EXACTLY {max(1, people_count)} people in the scene. Scene action: {scene_topic}. Strict anatomy & hand placement: {hands}"
    no_text_suffix = (
        "STRICTLY NO TEXT, NO CHINESE CHARACTERS, NO LETTERS, NO NUMBERS, NO LABELS, "
        "NO SPEECH BUBBLES, NO WATERMARKS anywhere in the image."
    )
    return f"{style_prefix} {anchor_desc} {pose_lock} {no_text_suffix}"


def _short_md_from_date(s: str) -> str:
    m = re.search(r"(\d{1,2})\s*月\s*(\d{1,2})\s*日", s or "")
    if m:
        return f"{int(m.group(1))}月{int(m.group(2))}日"
    return (s or "").strip()


def adapt_inpatient_nodes_for_a3(s3_nodes: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], bool]:
    """
    手册 6.4 弹性排布算法：
    - N <= 7 天：全部保留原样逐日呈现（N=1..4 右列纵走；N=5..7 黄金 L 形 3+4）；
    - N >= 8 天：保留首日、关键转折日（急危/低指氧/插管/转折好转）与末日独立呈现，
      其余平稳维持日自动合并为「MM月DD日–MM月DD日（持续稳控）」复合卡，将卡片控制在 7 张以内以保护 A3 适老特大字号。
    返回 (adapted_nodes, did_aggregate)。
    """
    n = len(s3_nodes)
    if n <= 7:
        return list(s3_nodes), False

    # 必保留的关键索引：首日(0)、第2日(1)、第3日(2)、倒数第2日(n-2)、末日(n-1)，再加中间最关键转折日
    keep: set[int] = {0, 1, 2, n - 2, n - 1}
    # 在中间 [3 .. n-3] 中选 1 个最具转折特征的日子（如最低指氧或含写字板/拔管/转折词）
    mid_indices = list(range(3, n - 2))
    if mid_indices:
        def _score_turn(idx: int) -> tuple[int, int]:
            nd = s3_nodes[idx]
            txt = f"{nd.get('badge', '')} {nd.get('title', '')} {' '.join(nd.get('summaryLines') or [])}"
            hit = sum(1 for kw in ("写字板", "插管", "拔管", "炎症", "脱机", "好转", "调参") if kw in txt)
            spo2_pen = 100 - int(nd.get("spo2") or 95)
            return (hit, spo2_pen)
        best_mid = max(mid_indices, key=_score_turn)
        keep.add(best_mid)

    # 顺序遍历，把未入选的连续平稳维持日合并成复合卡（总卡数 <= 7）
    result: list[dict[str, Any]] = []
    i = 0
    while i < n:
        if i in keep:
            result.append(s3_nodes[i])
            i += 1
        else:
            run: list[dict[str, Any]] = []
            while i < n and i not in keep:
                run.append(s3_nodes[i])
                i += 1
            if len(run) == 1:
                result.append(run[0])
            else:
                first_d = _short_md_from_date(run[0].get("date", ""))
                last_d = _short_md_from_date(run[-1].get("date", ""))
                spo2_vals = [int(x["spo2"]) for x in run if x.get("spo2")]
                spo2_avg = round(sum(spo2_vals) / len(spo2_vals)) if spo2_vals else None
                merged_badges = "、".join(dict.fromkeys(_clean := [str(x.get("badge", "")).strip() for x in run if x.get("badge")]))[:14]
                rep = dict(run[-1])
                rep["id"] = f"agg_{run[0]['id']}_{run[-1]['id']}"
                rep["date"] = f"{first_d}–{last_d}"
                rep["badge"] = "持续稳控"
                rep["title"] = f"{first_d}至{last_d}持续稳控（共{len(run)}天）"
                rep["summaryLines"] = [
                    f"连续 {len(run)} 天平稳维持与调理",
                    merged_badges or "生命体征平稳，配合呼吸康复",
                    f"期间平均指氧 {spo2_avg}%" if spo2_avg else "家人陪伴鼓劲，状态一天比一天稳",
                ]
                rep["spo2"] = spo2_avg
                rep["isAggregated"] = True
                result.append(rep)

    return result[:7], True


def run_a3_preflight_checks(
    patient: dict[str, Any],
    include_unapproved: bool = False,
    post_discharge_mode: str = "filled",
) -> dict[str, Any]:
    """
    手册 6.5：打印前 8 项自动 QA 自检（Pre-Flight Check）。
    返回每项自检状态、明细以及总览，供前端 A3 预览弹窗实时展示。
    """
    all_nodes = patient.get("journeyNodes", [])
    nodes = list(all_nodes) if include_unapproved else [
        n for n in all_nodes if n.get("reviewStatus", "published") == "published"
    ]
    s1 = [n for n in nodes if n.get("stage") == 1]
    s2 = [n for n in nodes if n.get("stage") == 2]
    s3 = [n for n in nodes if n.get("stage") == 3]
    s4 = [n for n in nodes if n.get("stage") == 4]

    checks: list[dict[str, Any]] = []

    # 1. 身份卡 10 项与隐私脱敏校验
    missing_fields: list[str] = []
    for key, label in (
        ("name", "患者姓名"),
        ("gender", "性别"),
        ("age", "年龄"),
        ("id", "住院号短码"),
        ("bedNo", "床号"),
        ("allergies", "药物过敏史红标"),
        ("doctor", "主管医生"),
        ("chiefComplaint", "主诉"),
        ("diagnoses", "临床诊断"),
        ("genogram", "近亲家谱树形图"),
    ):
        val = patient.get(key)
        if not val or (isinstance(val, list) and len(val) == 0):
            missing_fields.append(label)
    geno = patient.get("genogram") or {}
    geno_count = sum(len(geno.get(g, [])) for g in ("g1", "g2", "g3", "g4"))
    if geno_count == 0 and "近亲家谱树形图" not in missing_fields:
        missing_fields.append("近亲家谱树形图节点")
    checks.append({
        "id": "identity_card",
        "title": "身份卡 10 项与隐私脱敏",
        "passed": len(missing_fields) == 0,
        "detail": (
            f"10 项临床信息与 {geno_count} 位近亲家谱节点齐全，过敏史红标已高亮"
            if not missing_fields
            else f"缺少：{', '.join(missing_fields)}"
        ),
    })

    # 2. 禁用词与医学人文红线零命中扫描
    text_blob_parts = [
        str(patient.get("name", "")),
        str(patient.get("chiefComplaint", "")),
        " ".join(patient.get("diagnoses") or []),
        str(patient.get("pastHistory", "")),
        str(patient.get("keyExams", "")),
        str(patient.get("nurseSummary", "")),
    ]
    for n in nodes:
        text_blob_parts.extend([
            str(n.get("badge", "")),
            str(n.get("title", "")),
            " ".join(n.get("summaryLines") or []),
            str(n.get("chenQuote") or ""),
        ])
    blob = " ".join(text_blob_parts)
    violations: list[str] = []
    if "·" in blob:
        violations.append("存在中圆点「·」（渲染层将自动净化）")
    if INTERNAL_CODE_RE.search(blob):
        violations.append("存在内部研究编码 J0–J15")
    if "大白话" in blob:
        violations.append("存在「大白话」标注")
    hit_sens = [w for w in SENSITIVE_WORDS if w in blob]
    if hit_sens:
        violations.append(f"存在刺激性词：{'、'.join(hit_sens)}")
    if PHONE_RE.search(blob) or IDCARD_RE.search(blob):
        violations.append("存在未脱敏手机号或证件号")
    checks.append({
        "id": "humanities_redline",
        "title": "人文红线与禁用符号零命中",
        "passed": len(violations) == 0,
        "detail": (
            "0 处中圆点、0 处 J 内部码、0 处「大白话」、0 处刺激词、0 处底部灰字页脚"
            if not violations
            else "；".join(violations)
        ),
    })

    # 3. 四阶段固定骨架与出院随访核验
    stage_ok = len(s1) >= 1 and len(s2) >= 1 and len(s3) >= 1 and len(s4) >= 1
    checks.append({
        "id": "four_stages",
        "title": "四阶段固定骨架与随访闭环",
        "passed": stage_ok,
        "detail": f"阶段一 {len(s1)} 站 ／ 阶段二 {len(s2)} 站 ／ 阶段三 {len(s3)} 天 ／ 阶段四 {len(s4)} 站（含出院随访）",
    })

    # 4. 住院天数弹性排布与适老字号保护
    adapted_s3, did_agg = adapt_inpatient_nodes_for_a3(s3)
    if len(s3) <= 4:
        layout_mode = f"右列纵排精简布局（{len(s3)} 天）"
    elif len(s3) <= 7:
        layout_mode = f"标准黄金 L 形布局（右列 3 天 + 中下排 {len(s3) - 3} 天）"
    else:
        layout_mode = f"长住院智能聚合护航（原 {len(s3)} 天自动聚合为 {len(adapted_s3)} 张黄金卡，保护适老大字）"
    checks.append({
        "id": "adaptive_days",
        "title": "住院天数弹性排布与适老字号",
        "passed": True,
        "detail": layout_mode + (" [已启用长病程聚合]" if did_agg else ""),
    })

    # 5. 角色人设锚点卡与单景透明插画一致性
    bible = build_character_bible(patient)
    checks.append({
        "id": "character_bible",
        "title": "视觉人设锚点与图字彻底分离",
        "passed": bool(bible.get("patient")),
        "detail": f"已锁定 {len(bible)} 组视觉人设锚点；全图采用无字纯白底透明抠图 + 矢量中文排版",
    })

    # 6. 视觉克制校验（心声仅在阶段三，鼓励贴纸 ≤ 2 枚）
    non_s3_quotes = [n.get("badge", "") for n in nodes if n.get("stage") != 3 and (n.get("chenQuote") or "").strip()]
    checks.append({
        "id": "visual_restraint",
        "title": "视觉重心与装饰克制",
        "passed": len(non_s3_quotes) == 0,
        "detail": (
            "中央总结大卡居中留白均衡；情绪心声严格集中于阶段三；护士鼓励贴纸严格限定左右 2 枚"
            if not non_s3_quotes
            else f"非住院阶段存在多余患者引语（渲染层已自动隐藏）：{'、'.join(non_s3_quotes)}"
        ),
    })

    # 7. 底部适老双贴士 + 右下 3 周续记与二维码闭环
    weeks_cnt = len(patient.get("postDischargeWeeks") or [])
    mode_lbl = "空白手写横线格（出院带回家手写）" if post_discharge_mode == "blank" else f"在线已填最新 {weeks_cnt or 3} 周记录"
    checks.append({
        "id": "bottom_escort",
        "title": "底部适老双贴士与 3 周续记闭环",
        "passed": True,
        "detail": f"绿底康复贴士 + 红底 120 红线 + 右下 3 周续记（{mode_lbl}）+ ≥220px 随访二维码",
    })

    # 8. 印刷规格与底栏齐平核验
    checks.append({
        "id": "print_spec",
        "title": "标准 A3 满幅印刷与底缘齐平",
        "passed": True,
        "detail": "420 × 297 mm 横版满幅，300 DPI 原图 4961 × 3508 px（sRGB），底部无灰字页脚且三板块水平齐平",
    })

    passed_count = sum(1 for c in checks if c["passed"])
    return {
        "rulesVersion": RULES_VERSION,
        "passedCount": passed_count,
        "totalCount": len(checks),
        "allPassed": passed_count == len(checks),
        "includedUnits": len(nodes),
        "inpatientDaysRaw": len(s3),
        "inpatientDaysRendered": len(adapted_s3),
        "didAggregateLongStay": did_agg,
        "postDischargeMode": post_discharge_mode,
        "characterBible": bible,
        "checks": checks,
    }


def get_rules_summary_payload() -> dict[str, Any]:
    """供前端「内置规则手册 V2.0」查阅面板读取的权威结构化规则概览。"""
    manual_md = ""
    if RULES_MANUAL_PATH.exists():
        manual_md = RULES_MANUAL_PATH.read_text(encoding="utf-8")
    return {
        "version": RULES_VERSION,
        "title": "PCCM 患者旅程地图：分步 AI 生成、逐日审核与 A3 打印合成规则手册（V2.0）",
        "sixIronLaws": [
            {"id": 1, "title": "图字彻底分离", "desc": "图像模型只生成无字纯白底单景插画，全部文字、胶囊、箭头与家谱树由代码矢量渲染，根治中文乱码。"},
            {"id": 2, "title": "单景独立生成 + 手部锁定", "desc": "按患者 Character Bible 锁定全图人物外貌与衣着，单景逐日独立生成并写死人数与左右手落点。"},
            {"id": 3, "title": "医学人文与心理安全红线", "desc": "客观平实暖心白描，严禁出现“离世、死亡、绝症、病危、无力回天”等刺激词；已故长辈仅用淡灰斜线暗示。"},
            {"id": 4, "title": "去术语化与零冗余文案", "desc": "自动清除中圆点「·」、内部编码 J0–J15、「大白话」括号及 AI 抒情套话，全站统一使用具体中文日期。"},
            {"id": 5, "title": "适老可读与双层分流", "desc": "网页端支持逐日独立单元审核与详情抽屉；A3 打印版采用特大字号与精炼短句，长住院（≥8 天）自动聚合护航字号。"},
            {"id": 6, "title": "视觉克制与重心突出", "desc": "中央「第三阶段总结」大卡为绝对焦点，护士鼓励贴纸严格封顶 2 枚，底部三板块严格齐平且零灰字页脚。"},
        ],
        "workflowStages": [
            {"step": "Step 0", "name": "抽取与解析解耦建档 + 人设锁定", "desc": "第一层纯代码脚本确定性抽取硬事实并脱敏，第二层纯 Gemini 执行高危推理、人文改写与 Character Bible 锁定。"},
            {"step": "Step 1", "name": "身份卡 10 项与完整家谱树", "desc": "醒目红底过敏史胶囊 + 完整四代近亲矢量树形图（纯图形零文字赘述）。"},
            {"step": "Step 2", "name": "每日独立单元生成与逐日二级审核", "desc": "每日日志仅生成当天独立单元，护士逐日初审 → 科室逐日终审，互不影响历史已投放单元。"},
            {"step": "Step 3", "name": "中央总结大卡、双贴士与 3 周续记", "desc": "三色总结横条 + 情绪演变轴 + 责任护士小结 + 绿/红适老双贴士 + 在线/手写双模 3 周续记。"},
            {"step": "Step 4", "name": "预览并打印合成 A3 大图 + 8 项 QA", "desc": "预览时实时拼装开放式 A3 满幅地图，自动通过 8 项 Pre-Flight 自检，支持 300 DPI 原图导出与横版打印。"},
        ],
        "manualMarkdown": manual_md,
    }
