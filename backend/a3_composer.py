#!/usr/bin/env python3
"""
动态开放式标准 A3 横版满幅患者旅程地图合成引擎（原生 4961 × 3508 px，420 × 297 mm）。
100% 延续已定稿《方案 2 A3 满幅大字重构版》的开放式地图叙事排版与图形医学范式：
- 无死板网格方框，纯宣纸底色上的开放式手绘路径流 + 2× 超采样彩色蛇形矢量箭头
- 顶栏暖金流波 + 动态 4 格病程概览 + 图例
- 左上：患者个人信息卡 + 完整四代近亲家谱树形图
- 阶段一（左列纵走 3 站）→ 跨列大蓝线 → 阶段二（顶部横走 2 站）→ 红箭 →
  阶段三（右列纵走 3 天 + 中央「第三阶段总结」大卡/ICU 主图/小宝蜡笔画/责任护士小结 + 中下排从右向左回环，
  动态适配 4 天经典版或新增 5+ 天）→ 绿箭 → 阶段四（下方 3 站）→ 换季防复发橙虚线回环 + 右下「出院后 3 周居家续记」与扫码区
- 底部横贯适老超大双贴士（「康复与居家贴士」+「送医红线与急救」）+ 2 枚精选护士鼓励便利贴
"""

from __future__ import annotations

import base64
import io
import math
import os
import re
import sys
from pathlib import Path
from typing import Any, Optional

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import a3_base as base  # noqa: E402
from journey_rules import adapt_inpatient_nodes_for_a3, sanitize_clinical_copy  # noqa: E402

HD_SCENES = base.HD_SCENES
PAPER = base.PAPER
COL_MED, COL_PAT, COL_FAM, COL_WEB = base.COL_MED, base.COL_PAT, base.COL_FAM, base.COL_WEB
fw3, fw6, tsize = base.fw3, base.fw6, base.tsize
draw_rounded = base.draw_rounded
draw_pill = base.draw_pill
draw_punch_word = base.draw_punch_word
draw_micro_chip = base.draw_micro_chip
draw_brush_banner = base.draw_brush_banner
draw_time_tag = base.draw_time_tag
draw_badge_icon_circle = base.draw_badge_icon_circle
draw_mood_face = base.draw_mood_face
draw_mood_chip = base.draw_mood_chip
draw_washi_tape = base.draw_washi_tape
draw_stylized_qr = base.draw_stylized_qr
draw_organic_blob = base.draw_organic_blob
draw_free_note = base.draw_free_note
draw_wrapped_text = base.draw_wrapped_text
draw_vertical_dashed_divider = base.draw_vertical_dashed_divider
extract_hd_whitebg_cutout = base.extract_hd_whitebg_cutout
extract_quadrant_sticker = base.extract_quadrant_sticker
extract_3x3_sticker = base.extract_3x3_sticker
draw_nurse_sticky_note = base.draw_nurse_sticky_note
bezier_pts = base.bezier_pts
VectorRouteLayer = base.VectorRouteLayer

CW, CH = 4961, 3508
_FRONT_ROOT = Path(__file__).resolve().parent.parent / "frontend"
PUBLIC_DIR = _FRONT_ROOT / "public" if (_FRONT_ROOT / "public").exists() else _FRONT_ROOT / "dist"

# 网页相对路径 → 原始超高清无字水彩图映射（确保最高精度透明抠图）
ASSET_TO_HD_KEY = {
    "/assets/scenes/stairs.png": "stairs",
    "/assets/scenes/dining.png": "dining",
    "/assets/scenes/night.png": "night",
    "/assets/scenes/ct.png": "ct",
    "/assets/scenes/consult.png": "consult",
    "/assets/scenes/amb.png": "amb",
    "/assets/scenes/niv.png": "niv",
    "/assets/scenes/day3.png": "day3",
    "/assets/scenes/day4.png": "day4",
    "/assets/scenes/day5.png": "day5",
    "/assets/scenes/day6.png": "day6",
    "/assets/scenes/day7.png": "day7",
    "/assets/scenes/walker.png": "walker",
    "/assets/scenes/home.png": "home",
    "/assets/scenes/call.png": "call",
    "/assets/scenes/relapse.png": "relapse",
}

_STATIC_CACHE: dict[str, Any] = {}


def _clean_text(s: str, max_len: int = 0) -> str:
    return sanitize_clinical_copy(s, max_len=max_len)


def _strip_num_prefix(s: str) -> str:
    return re.sub(r"^\d+[\.、\s]+", "", _clean_text(s))


def _clean_role_label(s: str) -> str:
    # 去掉括号里的备注姓名，避免便签小胶囊出现“女婿（…”
    return re.sub(r"[（(][^）)]*[）)]", "", _clean_text(s)).strip() or "家人"


def _mood_kind(score: int) -> str:
    if score <= 2:
        return "worried"
    if score == 3:
        return "calm"
    if score == 4:
        return "reassured"
    return "happy"


def _get_static_assets() -> dict[str, Any]:
    if _STATIC_CACHE:
        return _STATIC_CACHE
    c: dict[str, Any] = {}
    c["icu_art"] = Image.open(HD_SCENES["icu"]).convert("RGB").resize((858, 572), Image.Resampling.LANCZOS).filter(
        ImageFilter.UnsharpMask(radius=0.8, percent=95, threshold=2)
    ).convert("RGBA")
    c["grandson_art"] = Image.open(HD_SCENES["grandson"]).convert("RGB").resize((364, 273), Image.Resampling.LANCZOS).filter(
        ImageFilter.UnsharpMask(radius=0.6, percent=80, threshold=2)
    ).convert("RGBA")
    c["stk_kite"] = extract_quadrant_sticker(HD_SCENES["stickers"], 0, max_w=104, max_h=116)
    c["stk_soup"] = extract_quadrant_sticker(HD_SCENES["stickers"], 1, max_w=104, max_h=116)
    c["stk_radio"] = extract_quadrant_sticker(HD_SCENES["stickers"], 2, max_w=104, max_h=116)
    c["stk_filter"] = extract_quadrant_sticker(HD_SCENES["stickers"], 3, max_w=104, max_h=116)
    sheet = HD_SCENES["nurse_stickers"]
    c["s_bunny_s1"] = extract_3x3_sticker(sheet, 0, 1, max_w=180, max_h=180)
    c["s_heart_d3"] = extract_3x3_sticker(sheet, 0, 0, max_w=172, max_h=162, ribbon_text="奥利给!")
    c["cut_relapse"] = extract_hd_whitebg_cutout(HD_SCENES["relapse"], target_width=292, max_height=202, tol=34)

    # 头像默认老陈高精抠图
    walker_rgb = Image.open(HD_SCENES["walker"]).convert("RGB")
    ww, wh = walker_rgb.size
    cx_h, cy_h, hr = int(ww * 0.495), int(wh * 0.195), int(wh * 0.125)
    p_raw = walker_rgb.crop((cx_h - hr, cy_h - hr, cx_h + hr, cy_h + hr))
    p_arr = np.array(p_raw)
    white_bg_mask = np.abs(p_arr.astype(np.int16) - np.array([255, 255, 255])).sum(axis=2) <= 28
    p_arr[white_bg_mask] = [238, 245, 250]
    c["chen_avatar"] = Image.fromarray(p_arr, mode="RGB").resize((158, 158), Image.Resampling.LANCZOS).filter(
        ImageFilter.UnsharpMask(radius=0.8, percent=95, threshold=2)
    )
    _STATIC_CACHE.update(c)
    return _STATIC_CACHE


def _load_cutout_for_node(
    node: Optional[dict[str, Any]],
    fallback_hd_key: str,
    target_w: int,
    max_h: int,
) -> Image.Image:
    src = (node or {}).get("image", "") if node else ""
    hd_key = ASSET_TO_HD_KEY.get(src)

    # 1. 命高清原生水彩图库时直接缓存抠图
    if hd_key and hd_key in HD_SCENES and HD_SCENES[hd_key].exists():
        ck = f"hd:{hd_key}:{target_w}x{max_h}"
        if ck not in _STATIC_CACHE:
            _STATIC_CACHE[ck] = extract_hd_whitebg_cutout(HD_SCENES[hd_key], target_width=target_w, max_height=max_h, tol=34)
        return _STATIC_CACHE[ck]

    # 2. 用户上传的 dataURL 病房照/手绘图，或前端本地其他图片
    raw_img: Optional[Image.Image] = None
    try:
        if src.startswith("data:image/"):
            m = re.match(r"^data:image/[^;]+;base64,(.+)$", src, re.DOTALL)
            if m:
                raw_img = Image.open(io.BytesIO(base64.b64decode(m.group(1)))).convert("RGBA")
        elif src.startswith("/"):
            fp = PUBLIC_DIR / src.lstrip("/")
            if fp.exists():
                raw_img = Image.open(fp).convert("RGBA")
    except Exception:
        raw_img = None

    if raw_img is not None:
        # 对非透明实景/手绘图加轻盈圆角相纸边框，自然融入开放式宣纸地图
        im = raw_img.copy()
        im.thumbnail((target_w, max_h), Image.Resampling.LANCZOS)
        if im.mode == "RGBA":
            alpha_extrema = im.getchannel("A").getextrema()
            if alpha_extrema[0] < 240:
                return im
        # 不透明照片加柔白拍立得相框圆角
        bw, bh = im.size
        framed = Image.new("RGBA", (bw + 16, bh + 16), (0, 0, 0, 0))
        fd = ImageDraw.Draw(framed)
        fd.rounded_rectangle((0, 0, bw + 15, bh + 15), radius=18, fill=(255, 255, 255, 255), outline=(210, 218, 226, 255), width=3)
        mask = Image.new("L", (bw, bh), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, bw - 1, bh - 1), radius=12, fill=255)
        framed.paste(im, (8, 8), mask)
        return framed

    # 3. 兜底使用对应站点的原生高清透明水彩图
    ck = f"hd:{fallback_hd_key}:{target_w}x{max_h}"
    if ck not in _STATIC_CACHE:
        _STATIC_CACHE[ck] = extract_hd_whitebg_cutout(HD_SCENES[fallback_hd_key], target_width=target_w, max_height=max_h, tol=34)
    return _STATIC_CACHE[ck]


def _draw_top_header(
    canvas: Image.Image,
    patient: dict[str, Any],
    stage3_nodes: list[dict[str, Any]],
) -> None:
    ov = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    poly = [(0, 0), (CW, 0), (CW, 168)]
    for wx in np.linspace(CW, 0, 220):
        t = wx / float(CW)
        wy = 200 - 30 * t + 15 * math.sin(t * math.pi * 2.5 - 0.3)
        poly.append((float(wx), float(wy)))
    od.polygon(poly, fill=(252, 230, 160, 255))
    canvas.alpha_composite(ov)

    d = ImageDraw.Draw(canvas)
    d.text((40, 38), "呼吸与危重症", font=fw6(88), fill=(176, 84, 18))
    d.text((594, 50), "患者全周期生命旅程地图", font=fw6(72), fill=(26, 42, 62))

    # 动态提取病程概览
    cc = patient.get("chiefComplaint", "")
    dur_m = re.search(r"(\d+\s*年|\d+\s*个月)", cc)
    total_dur = f"约 {dur_m.group(1)}" if dur_m else "长期随访"

    def _short_md(s: str) -> str:
        m = re.search(r"(\d{1,2})\s*月\s*(\d{1,2})\s*日", s or "")
        return f"{int(m.group(1))}.{int(m.group(2)):02d}" if m else (s or "")

    if len(stage3_nodes) >= 2:
        date_span = f"{_short_md(stage3_nodes[0].get('date', ''))}–{_short_md(stage3_nodes[-1].get('date', ''))}"
    elif len(stage3_nodes) == 1:
        date_span = _short_md(stage3_nodes[0].get("date", ""))
    else:
        date_span = patient.get("admissionDate", "")[5:].replace("-", ".")

    ov_box = (1704, 24, 3052, 156)
    draw_rounded(canvas, ov_box, radius=24, fill=(255, 252, 240, 255), outline=(228, 196, 114, 255), outline_w=2, shadow=False)
    stats = [
        ("总病程", total_dur, (46, 86, 112)),
        ("本次住院记录", f"{len(stage3_nodes)} 天每日一图", (184, 58, 52)),
        ("住院日期", date_span or "住院中", (52, 92, 128)),
        ("出院居家随访", f"持续 {len(patient.get('postDischargeWeeks', [])) or 3} 周", (34, 132, 108)),
    ]
    col_w = (ov_box[2] - ov_box[0]) // 4
    d = ImageDraw.Draw(canvas)
    for idx, (k_txt, v_txt, v_col) in enumerate(stats):
        cx = ov_box[0] + idx * col_w + col_w // 2
        if idx > 0:
            lx = ov_box[0] + idx * col_w
            d.line([(lx, ov_box[1] + 22), (lx, ov_box[3] - 22)], fill=(234, 212, 152), width=2)
        fk, fv = fw3(27), fw6(40)
        kw, _ = tsize(d, k_txt, fk)
        vw, _ = tsize(d, v_txt, fv)
        bk = d.textbbox((0, 0), k_txt, font=fk)
        bv = d.textbbox((0, 0), v_txt, font=fv)
        d.text((cx - kw // 2, ov_box[1] + 18 - bk[1]), k_txt, font=fk, fill=(116, 92, 48))
        d.text((cx - vw // 2, ov_box[1] + 64 - bv[1]), v_txt, font=fv, fill=v_col)

    # 最右图例条
    draw_rounded(canvas, (3084, 24, 4924, 156), radius=24, fill=(255, 254, 248, 255), outline=(224, 198, 132, 255), outline_w=2, shadow=False)
    items = [
        (3146, "care", "医护守护", COL_MED),
        (3454, "patient", "患者感受", COL_PAT),
        (3764, "heart", "亲属祝福陪伴", COL_FAM),
        (4154, "idea", "照护贴士", (156, 98, 18)),
    ]
    for lx, kind, lbl, col in items:
        draw_badge_icon_circle(canvas, lx, 90, kind, r=22)
        d = ImageDraw.Draw(canvas)
        f = fw6(31)
        b = d.textbbox((0, 0), lbl, font=f)
        d.text((lx + 32, 90 - (b[3] - b[1]) // 2 - b[1]), lbl, font=f, fill=col)

    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((4472, 84, 4500, 96), radius=5, fill=(224, 122, 56))
    d.rounded_rectangle((4510, 84, 4538, 96), radius=5, fill=(224, 122, 56))
    d.polygon([(4560, 90), (4538, 78), (4543, 90), (4538, 102)], fill=(224, 122, 56))
    f_l = fw6(31)
    b_l = d.textbbox((0, 0), "换季防复发线", font=f_l)
    d.text((4576, 90 - (b_l[3] - b_l[1]) // 2 - b_l[1]), "换季防复发线", font=f_l, fill=(186, 88, 36))


def _draw_profile_and_genogram(canvas: Image.Image, patient: dict[str, Any], assets: dict[str, Any]) -> None:
    box = (36, 224, 1156, 1224)
    draw_rounded(canvas, box, radius=28, fill=(255, 255, 253, 255), outline=(66, 102, 124, 255), outline_w=6, shadow=True, shadow_alpha=24, shadow_offset=(4, 7))
    d = ImageDraw.Draw(canvas)

    d.rounded_rectangle((38, 226, 1154, 300), radius=26, fill=(56, 92, 114))
    d.rectangle((38, 266, 1154, 300), fill=(56, 92, 114))
    d.rounded_rectangle(box, radius=28, outline=(56, 92, 114), width=6)
    d.text((62, 238), "患者个人信息卡", font=fw6(44), fill=(255, 255, 255))
    draw_rounded(canvas, (746, 236, 1136, 288), radius=16, fill=(246, 204, 98, 255), shadow=False)
    d = ImageDraw.Draw(canvas)
    f_bed = fw6(30)
    bed_txt = f"床号：{patient.get('bedNo', '')}"
    bw, bh = tsize(d, bed_txt, f_bed)
    bb = d.textbbox((0, 0), bed_txt, font=f_bed)
    d.text((746 + (390 - bw) // 2, 236 + (52 - bh) // 2 - bb[1]), bed_txt, font=f_bed, fill=(72, 42, 8))

    # 圆形肖像
    ps = 158
    p_img = assets["chen_avatar"]
    av_src = patient.get("avatar", "")
    if av_src and av_src != "/assets/chen_avatar.jpg" and av_src.startswith("/"):
        fp = PUBLIC_DIR / av_src.lstrip("/")
        if fp.exists():
            try:
                from PIL import ImageOps
                p_img = ImageOps.fit(Image.open(fp).convert("RGB"), (ps, ps), method=Image.Resampling.LANCZOS)
            except Exception:
                pass
    pmask = Image.new("L", (ps, ps), 0)
    ImageDraw.Draw(pmask).ellipse((2, 2, ps - 3, ps - 3), fill=255)
    canvas.paste(p_img.convert("RGBA"), (56, 326), pmask)
    d = ImageDraw.Draw(canvas)
    d.ellipse((52, 322, 60 + ps, 330 + ps), outline=(212, 226, 236), width=3)
    d.ellipse((56, 326, 56 + ps, 326 + ps), outline=(66, 102, 124), width=4)

    ix = 232
    pname = _clean_text(patient.get("name", "患者"), 12)
    d.text((ix, 320), pname, font=fw6(43), fill=(22, 40, 62))
    name_end = ix + tsize(d, pname, fw6(43))[0]
    p_sex = draw_pill(
        canvas, name_end + 14, 322, f"{patient.get('gender', '')} {patient.get('age', '')}岁",
        bg_rgb=(234, 243, 250), fg_rgb=(42, 78, 110), border_rgb=(184, 206, 224),
        font_size=26, pad_x=13, pad_y=6, radius=14, bold=True,
    )
    p_id = draw_pill(
        canvas, p_sex[2] + 10, 322, f"住院号 {patient.get('id', '')}",
        bg_rgb=(242, 244, 248), fg_rgb=(58, 72, 90), border_rgb=(204, 212, 222),
        font_size=26, pad_x=13, pad_y=6, radius=14, bold=True,
    )
    allergy_txt = _clean_text(patient.get("allergies", "无药物过敏史"), 9)
    draw_pill(
        canvas, p_id[2] + 10, 322, allergy_txt,
        bg_rgb=(204, 52, 48), fg_rgb=(255, 255, 255),
        font_size=26, pad_x=13, pad_y=6, radius=14, bold=True, shadow=True,
    )

    meta_box = (ix, 386, 1136, 442)
    draw_rounded(canvas, meta_box, radius=13, fill=(244, 248, 251, 255), outline=(212, 224, 234, 255), outline_w=2, shadow=False)
    d = ImageDraw.Draw(canvas)
    lbl_col, val_col = (94, 110, 126), (24, 42, 64)

    def kv_c(x: int, y: int, k: str, v: str, vcol=val_col, sz: int = 27) -> None:
        fk, fv = fw3(sz), fw6(sz)
        kw, _ = tsize(d, k, fk)
        bk = d.textbbox((0, 0), k, font=fk)
        bv = d.textbbox((0, 0), v, font=fv)
        d.text((x, y - bk[1]), k, font=fk, fill=lbl_col)
        d.text((x + kw, y - bv[1]), v, font=fv, fill=vcol)

    kv_c(ix + 14, 402, "主管医生：", _clean_text(patient.get("doctor", "李明远"), 6), sz=25)
    d.line([(ix + 236, 398), (ix + 236, 430)], fill=(204, 218, 228), width=2)
    kv_c(ix + 252, 402, "入院：", _clean_text(patient.get("admissionDate", ""), 12), vcol=COL_MED, sz=25)
    d.line([(ix + 506, 398), (ix + 506, 430)], fill=(204, 218, 228), width=2)
    kv_c(ix + 522, 402, "吸烟史：", _clean_text(patient.get("smokingHistory", "无"), 11), vcol=(136, 72, 42), sz=24)

    p_cc = draw_pill(canvas, ix, 456, "主诉", bg_rgb=(56, 104, 130), fg_rgb=(255, 255, 255), font_size=26, pad_x=15, pad_y=5, radius=11)
    d = ImageDraw.Draw(canvas)
    d.text((p_cc[2] + 16, 458), _clean_text(patient.get("chiefComplaint", ""), 23), font=fw6(33), fill=(26, 44, 66))

    # 第二区：临床诊断 + 过往病史 + 主要检查
    diag_box = (56, 518, 1136, 646)
    draw_rounded(canvas, diag_box, radius=16, fill=(254, 246, 244, 255), outline=(232, 186, 178, 255), outline_w=2, shadow=False)
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((56, 518, 70, 646), radius=7, fill=(202, 58, 52))
    d.rectangle((63, 518, 70, 646), fill=(202, 58, 52))
    p_diag = draw_pill(canvas, 86, 532, "临床诊断", bg_rgb=(196, 56, 50), fg_rgb=(255, 255, 255), font_size=27, pad_x=14, pad_y=5, radius=11)
    d = ImageDraw.Draw(canvas)
    diags = patient.get("diagnoses", [])
    d1 = _strip_num_prefix(diags[0] if len(diags) > 0 else "慢阻肺急性加重")[:24]
    d2 = _strip_num_prefix(diags[1] if len(diags) > 1 else "")[:30]
    d.text((p_diag[2] + 16, 534), f"1. {d1}", font=fw6(33), fill=(154, 34, 34))
    if d2:
        d.text((88, 594), f"2. {d2}", font=fw3(30), fill=(76, 54, 52))

    past_box = (56, 664, 586, 804)
    draw_rounded(canvas, past_box, radius=16, fill=(246, 249, 252, 255), outline=(204, 218, 230, 255), outline_w=2, shadow=False)
    p_past = draw_pill(canvas, 72, 678, "过往病史", bg_rgb=(76, 104, 126), fg_rgb=(255, 255, 255), font_size=24, pad_x=12, pad_y=4, radius=10)
    d = ImageDraw.Draw(canvas)
    past_parts = [s.strip() for s in re.split(r"[；;。]", patient.get("pastHistory", "")) if s.strip()]
    d.text((p_past[2] + 10, 682), _clean_text(past_parts[0] if past_parts else "无特殊既往史", 15), font=fw6(25), fill=(38, 56, 76))
    if len(past_parts) > 1:
        d.text((74, 742), _clean_text("；".join(past_parts[1:]), 20), font=fw3(25), fill=(68, 84, 100))

    exam_box = (604, 664, 1136, 804)
    draw_rounded(canvas, exam_box, radius=16, fill=(241, 248, 246, 255), outline=(186, 218, 208, 255), outline_w=2, shadow=False)
    p_exam = draw_pill(canvas, 620, 678, "主要检查", bg_rgb=(42, 130, 110), fg_rgb=(255, 255, 255), font_size=24, pad_x=12, pad_y=4, radius=10)
    d = ImageDraw.Draw(canvas)
    exam_parts = [s.strip() for s in re.split(r"[；;。]", patient.get("keyExams", "")) if s.strip()]
    d.text((p_exam[2] + 10, 682), _clean_text(exam_parts[0] if exam_parts else "肺功能与胸部 CT 复查", 15), font=fw6(25), fill=(26, 92, 78))
    if len(exam_parts) > 1:
        d.text((622, 742), _clean_text("；".join(exam_parts[1:]), 20), font=fw3(25), fill=(54, 84, 78))

    # 第三区：完整四代近亲「家谱树形图」
    d = ImageDraw.Draw(canvas)
    d.line([(56, 824), (1136, 824)], fill=(214, 222, 226), width=2)
    d.text((60, 836), "家谱树形图", font=fw6(32), fill=(52, 88, 110))

    ink, teal, amber, slate, muted = (46, 62, 80), (38, 130, 112), (208, 104, 48), (118, 132, 146), (164, 174, 184)

    def draw_sq(cx, cy, r, label, fill_c=(244, 246, 249), out_c=slate, txt_c=ink, sz=24, bold=False, deceased=False, double=False, sub=None, sub_c=slate):
        d.rectangle((cx - r, cy - r, cx + r, cy + r), fill=fill_c, outline=out_c, width=4 if double else 3)
        if double:
            d.rectangle((cx - r + 7, cy - r + 7, cx + r - 7, cy + r - 7), outline=out_c, width=2)
        if deceased:
            d.line([(cx - r + 5, cy - r + 5), (cx + r - 5, cy + r - 5)], fill=(212, 218, 224), width=2)
            d.line([(cx + r - 5, cy - r + 5), (cx - r + 5, cy + r - 5)], fill=(212, 218, 224), width=2)
        f = fw6(sz) if bold else fw3(sz)
        tw, th = tsize(d, label, f)
        tb = d.textbbox((0, 0), label, font=f)
        d.text((cx - tw // 2, cy - th // 2 - tb[1]), label, font=f, fill=txt_c)
        if sub:
            fs = fw6(20) if bold else fw3(20)
            sw, sh = tsize(d, sub, fs)
            sb = d.textbbox((0, 0), sub, font=fs)
            sy = cy + r + 4
            bg_sub = (246, 252, 249) if double else (255, 255, 253)
            d.rectangle((cx - sw // 2 - 5, sy - 1, cx + sw // 2 + 5, sy + sh + 2), fill=bg_sub)
            d.text((cx - sw // 2, sy - sb[1]), sub, font=fs, fill=sub_c)

    def draw_circ(cx, cy, r, label, fill_c=(250, 246, 242), out_c=slate, txt_c=ink, sz=24, bold=False, deceased=False, sub=None, sub_c=slate, in_home=False):
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill_c, outline=out_c, width=4 if bold else 3)
        if deceased:
            off = int(r * 0.62)
            d.line([(cx - off, cy - off), (cx + off, cy + off)], fill=(212, 218, 224), width=2)
            d.line([(cx + off, cy - off), (cx - off, cy + off)], fill=(212, 218, 224), width=2)
        f = fw6(sz) if bold else fw3(sz)
        tw, th = tsize(d, label, f)
        tb = d.textbbox((0, 0), label, font=f)
        d.text((cx - tw // 2, cy - th // 2 - tb[1]), label, font=f, fill=txt_c)
        if sub:
            fs = fw6(20) if bold else fw3(20)
            sw, sh = tsize(d, sub, fs)
            sb = d.textbbox((0, 0), sub, font=fs)
            sy = cy + r + 4
            bg_sub = (246, 252, 249) if in_home else (255, 255, 253)
            d.rectangle((cx - sw // 2 - 5, sy - 1, cx + sw // 2 + 5, sy + sh + 2), fill=bg_sub)
            d.text((cx - sw // 2, sy - sb[1]), sub, font=fs, fill=sub_c)

    geno = patient.get("genogram", {})
    g1, g2, g3, g4 = geno.get("g1", []), geno.get("g2", []), geno.get("g3", []), geno.get("g4", [])

    if len(g1) == 4 and len(g2) == 6 and len(g3) == 6:
        y1, y_bar, y2, y3, y4 = 876, 922, 982, 1102, 1180
        d.rounded_rectangle((398, 934, 774, 1052), radius=34, fill=(246, 252, 249), outline=(126, 174, 160), width=3)
        d.text((562, 940), "同住", font=fw6(23), fill=(58, 118, 102))

        d.line([(256, y1), (384, y1)], fill=muted, width=3)
        d.line([(812, y1), (944, y1)], fill=muted, width=3)
        d.line([(320, y1), (320, y_bar)], fill=slate, width=3)
        d.line([(146, y_bar), (460, y_bar)], fill=slate, width=3)
        for gx in (146, 294, 460):
            d.line([(gx, y_bar), (gx, y2)], fill=slate, width=3)
        d.line([(878, y1), (878, y_bar)], fill=slate, width=3)
        d.line([(712, y_bar), (1038, y_bar)], fill=slate, width=3)
        for gx in (712, 902, 1038):
            d.line([(gx, y_bar), (gx, y2)], fill=slate, width=3)

        d.line([(460, y2 - 5), (712, y2 - 5)], fill=teal, width=4)
        d.line([(460, y2 + 5), (712, y2 + 5)], fill=teal, width=4)

        d.line([(146, y2 + 28), (146, y3 - 26)], fill=slate, width=3)
        d.line([(294, y2 + 28), (294, y3 - 26)], fill=slate, width=3)
        d.line([(586, y2 + 5), (586, y3 - 30)], fill=ink, width=4)
        d.line([(586, y3), (756, y3)], fill=slate, width=3)
        d.line([(902, y2 + 28), (902, y3 - 28)], fill=slate, width=3)
        d.line([(1038, y2 + 28), (1038, y3 - 26)], fill=slate, width=3)
        d.line([(671, y3), (671, y4 - 22)], fill=amber, width=3)

        xs1 = [256, 384, 812, 944]
        for item, gx in zip(g1, xs1):
            is_m = item.get("gender", "male") == "male"
            lbl = item.get("label", "")
            dec = bool(item.get("deceased"))
            if is_m:
                draw_sq(gx, y1, 26, lbl, fill_c=(246, 248, 250), out_c=muted if dec else slate, txt_c=slate if dec else ink, sz=21 if len(lbl) > 1 else 23, deceased=dec)
            else:
                draw_circ(gx, y1, 26, lbl, fill_c=(248, 246, 244) if dec else (252, 246, 238), out_c=muted if dec else slate, txt_c=slate if dec else ink, sz=21 if len(lbl) > 1 else 23, deceased=dec)

        xs2 = [146, 294, 460, 712, 902, 1038]
        for idx, (item, gx) in enumerate(zip(g2, xs2)):
            is_m = item.get("gender", "male") == "male"
            is_p = bool(item.get("isPatient"))
            cohab = bool(item.get("cohabiting"))
            lbl = item.get("label", "")
            age = item.get("age", "")
            if is_p:
                draw_sq(gx, y2, 35, lbl, fill_c=(228, 239, 248), out_c=ink, txt_c=ink, sz=27, bold=True, double=True, sub=age, sub_c=(42, 74, 102))
            elif cohab and not is_m:
                draw_circ(gx, y2, 35, lbl, fill_c=(252, 244, 232), out_c=ink, txt_c=ink, sz=27, bold=True, sub=age, sub_c=(128, 86, 46), in_home=True)
            elif is_m:
                draw_sq(gx, y2, 30, lbl, sub=age)
            else:
                draw_circ(gx, y2, 30, lbl, sub=age)

        xs3 = [146, 294, 586, 756, 902, 1038]
        for item, gx in zip(g3, xs3):
            is_m = item.get("gender", "male") == "male"
            kc = bool(item.get("keyCaregiver"))
            lbl = item.get("label", "")
            age = item.get("age", "")
            if kc:
                draw_circ(gx, y3, 32, lbl, fill_c=(252, 236, 228), out_c=amber, txt_c=(146, 56, 22), sz=26, bold=True, sub=age, sub_c=amber)
            elif is_m:
                draw_sq(gx, y3, 30 if gx == 756 else 28, lbl, fill_c=(240, 242, 245), sz=25 if gx == 756 else 23)
            else:
                draw_circ(gx, y3, 31 if len(lbl) >= 3 else 28, lbl, sz=19 if len(lbl) >= 3 else 23)

        if g4:
            item4 = g4[0]
            draw_sq(671, y4, 23, "", fill_c=(255, 245, 214), out_c=amber, txt_c=ink, sz=20)
            d.text((704, y4 - 14), f"{item4.get('label', '小宝')}（{item4.get('age', '8岁')}）", font=fw6(26), fill=(162, 86, 20))
    else:
        rows = [r for r in (g1, g2, g3, g4) if r]
        ys = [880, 976, 1078, 1172]
        for r_idx, row in enumerate(rows[:4]):
            ry = ys[r_idx]
            xs = [120 + int(940 * (i + 1) / (len(row) + 1)) for i in range(len(row))]
            if len(xs) >= 2:
                d.line([(xs[0], ry), (xs[-1], ry)], fill=slate, width=3)
            if r_idx + 1 < len(rows):
                d.line([(590, ry), (590, ys[r_idx + 1] - 28)], fill=slate, width=3)
            for item, gx in zip(row, xs):
                is_m = item.get("gender", "male") == "male"
                is_p = bool(item.get("isPatient"))
                lbl = item.get("label", "")
                if is_m:
                    draw_sq(gx, ry, 32 if is_p else 26, lbl, fill_c=(228, 239, 248) if is_p else (244, 246, 249), out_c=ink if is_p else slate, bold=is_p, double=is_p, sub=item.get("age"))
                else:
                    draw_circ(gx, ry, 32 if is_p else 26, lbl, fill_c=(252, 236, 228) if item.get("keyCaregiver") else (250, 246, 242), out_c=amber if item.get("keyCaregiver") else slate, bold=is_p or bool(item.get("keyCaregiver")), sub=item.get("age"))


def _draw_stage1(canvas: Image.Image, routes: VectorRouteLayer, s1_nodes: list[dict[str, Any]]) -> None:
    b1 = draw_brush_banner(canvas, 36, 1248, "阶段一：就诊前", (56, 114, 132), font_size=56)
    draw_time_tag(canvas, b1[2] + 20, 1255, "症状初现", font_size=45)

    n1 = s1_nodes[0] if len(s1_nodes) > 0 else None
    n2 = s1_nodes[1] if len(s1_nodes) > 1 else None
    n3 = s1_nodes[2] if len(s1_nodes) > 2 else None

    # 站 1：爬楼气短
    cut_stairs = _load_cutout_for_node(n1, "stairs", 444, 360)
    canvas.alpha_composite(cut_stairs, dest=(36, 1368))
    p1_badge = _clean_text((n1 or {}).get("badge", "爬楼气短"), 8)
    draw_punch_word(canvas, 504, 1384, p1_badge, font_size=46, bg_rgb=(42, 74, 98), pad_x=20, pad_y=8, radius=12)
    routes.add_pointer((494, 1424), (456, 1446), (420, 1466), color=(46, 62, 82), width=4.8)
    n1_lines = (n1 or {}).get("summaryLines") or ["晨起连咳，爬两层楼便停下歇气"]
    draw_free_note(canvas, 506, 1474, [
        (f"1 {_strip_num_prefix((n1 or {}).get('title', '久咳气短初显'))[:12]}", 42, (44, 88, 106), True),
        (_clean_text(n1_lines[0], 17), 34, (68, 82, 98), False),
    ], line_gap=15)
    c1 = draw_micro_chip(canvas, 506, 1596, "先当老烟嗓观察", bg_rgba=(236, 244, 238, 255), fg_rgb=(54, 92, 72), border_rgba=(182, 208, 190, 255), font_size=31)
    draw_micro_chip(canvas, c1[2] + 18, 1596, "不想让家人操心", bg_rgba=(236, 244, 238, 255), fg_rgb=(54, 92, 72), border_rgba=(182, 208, 190, 255), font_size=31)

    # 站 2：餐桌劝查
    cut_smoking = _load_cutout_for_node(n2, "dining", 462, 296)
    canvas.alpha_composite(cut_smoking, dest=(672, 1796))
    p2_badge = _clean_text((n2 or {}).get("badge", "餐桌劝查"), 8)
    p2 = draw_punch_word(canvas, 40, 1844, p2_badge, font_size=43, bg_rgb=(194, 102, 42), pad_x=18, pad_y=7, radius=12)
    d = ImageDraw.Draw(canvas)
    d.text((p2[2] + 16, 1854), f"2 {_strip_num_prefix((n2 or {}).get('title', '家人餐桌劝查'))[:10]}", font=fw6(39), fill=(156, 86, 20))
    routes.add_pointer((584, 1948), (620, 1950), (656, 1952), color=(194, 102, 42), width=4.8)
    n2_lines = (n2 or {}).get("summaryLines") or ["女儿饭桌上劝爸戒烟，抽空拍肺片", "老伴把烟盒收进抽屉，叮嘱别受凉"]
    draw_free_note(canvas, 40, 1936, [
        (_clean_text(ln, 17), 32, (86, 70, 56), False) for ln in n2_lines[:2]
    ], line_gap=18)

    draw_free_note(canvas, 518, 2206, [
        ("先按感冒调理", 46, (156, 92, 24), True),
        ("咳嗽反复后决定去医院详查", 34, (112, 84, 52), False),
    ], align="center", line_gap=12)
    draw_micro_chip(canvas, 38, 2324, "家人常劝早去查", bg_rgba=(255, 246, 236, 255), fg_rgb=(156, 82, 32), border_rgba=(236, 196, 162, 255), font_size=31, bold=True)

    # 站 3：夜间气促
    cut_night = _load_cutout_for_node(n3, "night", 504, 396)
    canvas.alpha_composite(cut_night, dest=(36, 2578))
    p3_badge = _clean_text((n3 or {}).get("badge", "夜间气促"), 8)
    draw_punch_word(canvas, 562, 2616, p3_badge, font_size=46, bg_rgb=(42, 70, 112), pad_x=20, pad_y=8, radius=12)
    routes.add_pointer((552, 2658), (518, 2680), (484, 2702), color=(38, 62, 102), width=4.8)
    n3_lines = (n3 or {}).get("summaryLines") or ["夜间垫高枕坐起，老伴彻夜拍背", "次日一早女儿驱车陪老陈挂号"]
    draw_free_note(canvas, 564, 2712, [
        (f"3 {_strip_num_prefix((n3 or {}).get('title', '夜间气促决定就医'))[:12]}", 42, (42, 74, 118), True),
        *[(_clean_text(ln, 16), 35, (60, 74, 94), False) for ln in n3_lines[:2]],
    ], line_gap=18)


def _draw_stage2(canvas: Image.Image, routes: VectorRouteLayer, s2_nodes: list[dict[str, Any]]) -> None:
    b2 = draw_brush_banner(canvas, 1212, 220, "阶段二：明确诊断与规范用药", (54, 104, 152), font_size=56)
    draw_time_tag(canvas, b2[2] + 20, 227, "查清病因", font_size=45)

    n4 = s2_nodes[0] if len(s2_nodes) > 0 else None
    n5 = s2_nodes[1] if len(s2_nodes) > 1 else None

    cut_ct = _load_cutout_for_node(n4, "ct", 606, 434)
    canvas.alpha_composite(cut_ct, dest=(1210, 404))
    draw_punch_word(canvas, 1852, 394, _clean_text((n4 or {}).get("badge", "全面检查"), 8), font_size=48, bg_rgb=(46, 86, 122), pad_x=20, pad_y=9, radius=12)
    routes.add_pointer((1842, 438), (1808, 460), (1776, 482), color=(46, 86, 122), width=4.8)
    n4_lines = (n4 or {}).get("summaryLines") or ["查明肺泡偏大与气道偏窄", "老伴全程陪候诊，心里更安稳"]
    draw_free_note(canvas, 1854, 498, [
        (f"4 {_strip_num_prefix((n4 or {}).get('title', '肺部拍片、吹气查气道'))[:12]}", 42, (52, 74, 98), True),
        *[(_clean_text(ln, 16), 36, (78, 92, 108), False) for ln in n4_lines[:2]],
    ], line_gap=20)

    cut_consult = _load_cutout_for_node(n5, "consult", 530, 452)
    canvas.alpha_composite(cut_consult, dest=(2484, 368))
    draw_punch_word(canvas, 3040, 316, _clean_text((n5 or {}).get("badge", "医生画图解报告"), 9), font_size=47, bg_rgb=(36, 126, 106), pad_x=20, pad_y=9, radius=12)
    routes.add_pointer((3030, 362), (2998, 382), (2968, 402), color=(36, 126, 106), width=4.8)
    n5_lines = (n5 or {}).get("summaryLines") or ["医生对着肺图讲清病因和日常控制", "护士手把手教老陈和女儿练会吸药", "女儿在本上记好早晚吸药和复诊日"]
    n5_rows = [(f"5 {_strip_num_prefix((n5 or {}).get('title', '确诊慢阻肺与规范吸药'))[:13]}", 42, (30, 96, 84), True)]
    for idx, ln in enumerate(n5_lines[:3]):
        n5_rows.append((_clean_text(ln, 17), 35, (156, 88, 26) if idx == 2 else (64, 82, 96), idx == 2))
    draw_free_note(canvas, 3042, 424, n5_rows, line_gap=21)


def _draw_stage3_and_center(
    canvas: Image.Image,
    routes: VectorRouteLayer,
    patient: dict[str, Any],
    s3_nodes: list[dict[str, Any]],
    assets: dict[str, Any],
) -> None:
    nick = patient.get("nickname") or "老陈"
    # 手册 6.3：阶段三主标精炼在 10 字以内，与阶段一/二/四同享大气字号
    b3 = draw_brush_banner(canvas, 3828, 220, "阶段三：急性加重住院", (184, 72, 62), font_size=56)
    draw_time_tag(canvas, b3[2] + 18, 227, "每天一图一记", font_size=44)

    def _status_tag(node: Optional[dict[str, Any]], x: int, y: int) -> None:
        if not node:
            return
        st = node.get("reviewStatus", "published")
        if st != "published":
            draw_pill(
                canvas, x, y,
                "待初审" if st == "draft" else "待终审",
                bg_rgb=(218, 134, 28) if st == "draft" else (30, 104, 201),
                fg_rgb=(255, 255, 255),
                font_size=24, pad_x=11, pad_y=4, radius=10,
            )

    # ---------- 右列纵走：前 3 天 ----------
    d1 = s3_nodes[0] if len(s3_nodes) > 0 else None
    d2 = s3_nodes[1] if len(s3_nodes) > 1 else None
    d3 = s3_nodes[2] if len(s3_nodes) > 2 else None

    # Day 1
    cut_amb = _load_cutout_for_node(d1, "amb", 452, 304)
    canvas.alpha_composite(cut_amb, dest=(3828, 444))
    p_d1 = draw_pill(canvas, 4294, 336, _clean_text((d1 or {}).get("date", "10月12日"), 10), bg_rgb=(194, 68, 58), font_size=32, pad_x=18, pad_y=7, radius=13)
    _status_tag(d1, p_d1[2] + 12, 342)
    draw_punch_word(canvas, 4294, 410, _clean_text((d1 or {}).get("badge", "急诊吸氧稳呼吸"), 9), font_size=42, bg_rgb=(188, 62, 54), pad_x=18, pad_y=8, radius=12)
    routes.add_pointer((4284, 452), (4250, 472), (4218, 492), color=(188, 62, 54), width=4.8)
    d1_lines = (d1 or {}).get("summaryLines") or ["冬季受凉血氧骤降至 82%", "120 送医绿色通道立即给氧", "入住监 8 床，女儿赶到陪办"]
    draw_free_note(canvas, 4294, 498, [
        (_clean_text(ln, 15), 33 if i == 0 else 31, (150, 48, 42) if i == 0 else (74, 62, 62), i == 0)
        for i, ln in enumerate(d1_lines[:3])
    ], line_gap=14)
    draw_rounded(canvas, (4288, 654, 4892, 798), radius=18, fill=(238, 249, 245, 255), outline=(162, 210, 194, 255), outline_w=2, shadow=False)
    draw_mood_face(canvas, 4324, 690, "worried", r=18)
    d = ImageDraw.Draw(canvas)
    d.text((4352, 674), "发慌 →", font=fw6(28), fill=(154, 92, 32))
    draw_mood_face(canvas, 4470, 690, "calm", r=18)
    d.text((4498, 674), "吸上氧渐渐定神", font=fw6(28), fill=COL_PAT)
    q1 = _clean_text((d1 or {}).get("chenQuote") or "喘不上气吓坏了，吸上氧缓过来", 18)
    d.text((4306, 734), f"{nick}：“{q1}”", font=fw3(26), fill=(38, 82, 70))

    # Day 2
    if d2:
        cut_niv = _load_cutout_for_node(d2, "niv", 404, 350)
        canvas.alpha_composite(cut_niv, dest=(3856, 954))
        p_d2 = draw_pill(canvas, 4278, 916, _clean_text(d2.get("date", "10月13日"), 10), bg_rgb=(194, 68, 58), font_size=32, pad_x=18, pad_y=7, radius=13)
        _status_tag(d2, p_d2[2] + 12, 922)
        draw_punch_word(canvas, 4278, 990, _clean_text(d2.get("badge", "无创面罩省力气"), 9), font_size=42, bg_rgb=(184, 74, 52), pad_x=18, pad_y=8, radius=12)
        routes.add_pointer((4268, 1034), (4236, 1054), (4204, 1074), color=(184, 74, 52), width=4.8)
        d2_lines = d2.get("summaryLines") or ["戴无创呼吸机帮肺省力气", "垫护鼻梁，约好竖拇指沟通", "老伴守在床旁轻声安抚陪伴"]
        draw_free_note(canvas, 4278, 1082, [
            (_clean_text(ln, 15), 33 if i == 0 else 31, (148, 56, 44) if i == 0 else (74, 62, 62), i == 0)
            for i, ln in enumerate(d2_lines[:3])
        ], line_gap=16)
        q2 = _clean_text(d2.get("chenQuote") or "面罩调好松紧舒服多了", 16)
        draw_mood_chip(canvas, 4254, 1262, _mood_kind(int(d2.get("moodScore", 3))), f"{nick}：{q2}", font_size=29)

    # Day 3
    if d3:
        cut_day3 = _load_cutout_for_node(d3, "day3", 444, 348)
        canvas.alpha_composite(cut_day3, dest=(3860, 1524))
        p_d3 = draw_pill(canvas, 4246, 1472, _clean_text(d3.get("date", "10月14日"), 10), bg_rgb=(194, 68, 58), font_size=32, pad_x=18, pad_y=7, radius=13)
        _status_tag(d3, p_d3[2] + 12, 1478)
        draw_punch_word(canvas, 4246, 1546, _clean_text(d3.get("badge", "画图沟通稳插管"), 9), font_size=42, bg_rgb=(176, 64, 56), pad_x=18, pad_y=8, radius=12)
        routes.add_pointer((4236, 1590), (4208, 1608), (4182, 1626), color=(176, 64, 56), width=4.8)
        d3_lines = d3.get("summaryLines") or ["废气排不畅，需让肺歇口气", "医生画图讲清，平稳气管插管"]
        draw_free_note(canvas, 4246, 1638, [
            (_clean_text(ln, 15), 32 if i == 0 else 30, (148, 54, 46) if i == 0 else (74, 62, 62), i == 0)
            for i, ln in enumerate(d3_lines[:2])
        ], line_gap=14)
        fam3 = d3.get("familyNote") or {"role": "女儿鼓励便签", "text": "爸，家里和花销有我呢，您啥别操心，听大夫话养好咱回家！"}
        draw_rounded(canvas, (4246, 1744, 4892, 1924), radius=16, fill=(255, 247, 232, 255), outline=(236, 194, 134, 255), outline_w=2, shadow=False)
        draw_washi_tape(canvas, 4568, 1744, w=78, h=19, angle=3, color=(244, 186, 152, 210))
        draw_pill(canvas, 4266, 1758, _clean_role_label(fam3.get("role", "女儿鼓励便签"))[:8], bg_rgb=COL_FAM, font_size=26, pad_x=13, pad_y=4)
        draw_wrapped_text(
            canvas, 4266, 1812,
            f"“{_clean_text(fam3.get('text', ''), 34)}”",
            max_w=608, font_size=28, color=(112, 62, 22), line_gap=9,
        )
        q3 = _clean_text(d3.get("chenQuote") or "大夫讲明白就不怕了", 16)
        draw_mood_chip(canvas, 3832, 1916, _mood_kind(int(d3.get("moodScore", 3))), f"{nick}：{q3}", font_size=28)

    # ---------- 中央视觉中心大卡：第三阶段总结 ----------
    icu_card = (1274, 906, 3706, 1742)
    draw_rounded(canvas, icu_card, radius=40, fill=(255, 255, 255, 255), outline=(182, 204, 224, 255), outline_w=3, shadow=True, shadow_alpha=26, shadow_offset=(7, 11))
    icu_art = assets["icu_art"]
    mask_icu = Image.new("L", icu_art.size, 0)
    ImageDraw.Draw(mask_icu).rounded_rectangle((0, 0, icu_art.size[0], icu_art.size[1]), radius=26, fill=255)
    canvas.paste(icu_art, (1296, 1038), mask_icu)

    def _short_md(s: str) -> str:
        m = re.search(r"(\d{1,2})\s*月\s*(\d{1,2})\s*日", s or "")
        return f"{int(m.group(1))}.{int(m.group(2)):02d}" if m else (s or "")

    span_txt = (
        f"{_short_md(s3_nodes[0].get('date', ''))}–{_short_md(s3_nodes[-1].get('date', ''))}"
        if len(s3_nodes) >= 2
        else "10.12–10.18"
    )

    mx, mw = 2180, 1076
    ps_box = draw_pill(
        canvas, mx, 930,
        f"第三阶段总结  住院 {len(s3_nodes)} 天（{span_txt}）",
        bg_rgb=(196, 86, 46), font_size=30, pad_x=17, pad_y=8, radius=13,
    )
    d = ImageDraw.Draw(canvas)
    d.text((mx, ps_box[3] + 16), "住院全程守护与好转回顾", font=fw6(58), fill=(22, 40, 64))

    def draw_summary_bar(py: int, txt: str, bg_rgb: tuple[int, int, int], icon_kind: str) -> None:
        draw_rounded(canvas, (mx, py, mx + mw, py + 96), radius=48, fill=(*bg_rgb, 255), shadow=True, shadow_alpha=16, shadow_offset=(3, 5))
        draw_badge_icon_circle(canvas, mx + 46, py + 48, icon_kind, r=25)
        dd = ImageDraw.Draw(canvas)
        f = fw6(31)
        b = dd.textbbox((0, 0), txt, font=f)
        dd.text((mx + 88, py + (96 - (b[3] - b[1])) // 2 - b[1]), txt, font=f, fill=(255, 255, 255))

    final_bed = str(patient.get("bedNo", "12 床")).split("→")[-1].strip() or "12 床"
    draw_summary_bar(1086, f"医护救治：急诊吸氧稳控 → 无创插管抗感染 → 炎症消退转 {final_bed}", (52, 114, 156), "care")
    draw_summary_bar(1200, f"{nick}配合：写字板交流、靠枕听戏练呼吸，从发慌到一天天稳下来", (42, 142, 122), "check")
    draw_summary_bar(1314, "亲属陪伴：老伴女儿天天守着发语音，小宝画画，女婿洗好氧机滤网", (206, 122, 54), "heart")

    draw_rounded(canvas, (mx, 1434, mx + mw, 1714), radius=26, fill=(254, 245, 214, 255), outline=(228, 174, 62, 255), outline_w=2, shadow=False)
    d = ImageDraw.Draw(canvas)
    d.text((mx + 26, 1456), f"{nick}住院情绪变化总结（医护每日对话记录）", font=fw6(34), fill=(116, 62, 12))
    first_dt = _short_md(s3_nodes[0].get("date", "10月12日")) if s3_nodes else "10.12"
    last_dt = _short_md(s3_nodes[-1].get("date", "10月18日")) if s3_nodes else "10.18"
    mood_nodes = [
        (mx + 140, "worried",   first_dt,  "发慌"),
        (mx + 404, "calm",      "治疗期",  "适应"),
        (mx + 668, "reassured", "好转期",  "踏实"),
        (mx + 932, "happy",     last_dt,   "开心"),
    ]
    for i in range(len(mood_nodes) - 1):
        x1, x2 = mood_nodes[i][0] + 36, mood_nodes[i + 1][0] - 36
        d.line([(x1, 1574), (x2, 1574)], fill=(216, 166, 68), width=4)
        d.polygon([(x2, 1574), (x2 - 14, 1566), (x2 - 14, 1582)], fill=(216, 166, 68))
    for mmx, m_kind, dlbl, mlbl in mood_nodes:
        draw_mood_face(canvas, mmx, 1574, m_kind, r=30)
        d = ImageDraw.Draw(canvas)
        lbl = f"{dlbl} {mlbl}"
        lw, _ = tsize(d, lbl, fw6(32))
        d.text((mmx - lw // 2, 1628), lbl, font=fw6(32), fill=(104, 58, 16))

    # 右段：外孙蜡笔画 + 责任护士小结
    grandson_art = assets["grandson_art"]
    art_frame = (3278, 930, 3684, 1268)
    draw_rounded(canvas, art_frame, radius=18, fill=(255, 252, 245, 255), outline=(228, 194, 144, 255), outline_w=2, shadow=True, shadow_alpha=12, shadow_offset=(2, 4))
    mask_g = Image.new("L", grandson_art.size, 0)
    ImageDraw.Draw(mask_g).rounded_rectangle((0, 0, grandson_art.size[0], grandson_art.size[1]), radius=12, fill=255)
    canvas.paste(grandson_art, (3299, 942), mask_g)
    draw_washi_tape(canvas, 3384, 932, w=76, h=19, angle=-7, color=(176, 222, 198, 215))
    draw_washi_tape(canvas, 3586, 932, w=76, h=19, angle=6, color=(250, 214, 122, 215))
    draw_rounded(canvas, (3288, 1218, 3674, 1258), radius=8, fill=(254, 244, 214, 255), shadow=False)
    d = ImageDraw.Draw(canvas)
    d.text((3298, 1224), "10.15 小宝画：祝外公放风筝", font=fw6(26), fill=(146, 72, 16))

    draw_rounded(canvas, (3278, 1286, 3684, 1714), radius=18, fill=(238, 245, 252, 255), outline=(168, 198, 224, 255), outline_w=2, shadow=False)
    draw_badge_icon_circle(canvas, 3314, 1326, "care", r=21)
    d = ImageDraw.Draw(canvas)
    d.text((3346, 1308), "责任护士小结", font=fw6(35), fill=COL_MED)
    nurse_sum = _clean_text(
        patient.get("nurseSummary")
        or "陈叔这七天很配合，从头两天戴面罩紧张，到写字板聊天、听戏练呼吸，一天比一天稳。转去12床继续加油，回家按签吸药！",
        64,
    )
    draw_wrapped_text(
        canvas, 3296, 1368,
        f"“{nurse_sum}”",
        max_w=372, font_size=31, color=(38, 66, 94), line_gap=14,
    )

    # ---------- 中下排横向回环（从右向左，支持经典 4 天，也动态支持新增 5 天/6 天！） ----------
    bottom_nodes = s3_nodes[3:]
    if not bottom_nodes:
        return

    accents = [
        (52, 112, 156),
        (46, 122, 146),
        (38, 134, 126),
        (30, 142, 110),
        (46, 132, 148),
        (34, 128, 116),
    ]
    fb_keys = ["day4", "day5", "day6", "day7", "day6", "day7"]
    fam_stickers = [assets["stk_kite"], assets["stk_soup"], assets["stk_radio"], assets["stk_filter"]]

    count = len(bottom_nodes)
    # 经典 4 天严格沿用终稿像素级坐标；若新增到 5+ 天则自动在 [1196 .. 3758] 区间平滑等分，零挤压
    if count <= 4:
        slot_xs = [3152, 2500, 1848, 1196][:count]
        slot_w = 606
        img_max_w = 266
        arrow_xs = [(3144, 3104), (2492, 2452), (1840, 1800)][: max(0, count - 1)]
        for ax1, ax2 in arrow_xs:
            routes.add_route(bezier_pts((ax1, 2116), ((ax1 + ax2) / 2, 2116), ((ax1 + ax2) / 2, 2116), (ax2, 2116)), color=(46, 128, 142), width=16.5, arrow_head=True, arrow_len=34.0, arrow_hw=18.5)
    else:
        total_x0, total_x1 = 1196, 3758
        gap = 42
        slot_w = (total_x1 - total_x0 - gap * (count - 1)) // count
        # 从右向左排列
        slot_xs = [total_x1 - slot_w - i * (slot_w + gap) for i in range(count)]
        img_max_w = max(170, min(230, int(slot_w * 0.42)))
        for i in range(count - 1):
            ax1 = slot_xs[i] - 4
            ax2 = slot_xs[i + 1] + slot_w + 4
            routes.add_route(bezier_pts((ax1, 2116), ((ax1 + ax2) / 2, 2116), ((ax1 + ax2) / 2, 2116), (ax2, 2116)), color=(46, 128, 142), width=14.0, arrow_head=True, arrow_len=28.0, arrow_hw=16.0)

    is_dense = count > 4
    for idx, node in enumerate(bottom_nodes):
        sx = slot_xs[idx]
        accent = accents[idx % len(accents)]
        fb_k = fb_keys[idx % len(fb_keys)]
        cut_im = _load_cutout_for_node(node, fb_k, img_max_w, 254 if not is_dense else 210)

        pbox = draw_pill(
            canvas, sx + 4, 1818,
            _clean_text(node.get("date", ""), 10),
            bg_rgb=accent, font_size=26 if is_dense else 29, pad_x=12, pad_y=6, radius=12,
        )
        pw_box = draw_punch_word(
            canvas, pbox[2] + 8, 1812,
            _clean_text(node.get("badge", ""), 7 if is_dense else 8),
            font_size=30 if is_dense else 36, bg_rgb=accent, pad_x=12, pad_y=7, radius=11,
        )
        _status_tag(node, min(sx + slot_w - 92, pw_box[2] + 6), 1820)

        iy = 1910 + (310 - cut_im.height) // 2
        canvas.alpha_composite(cut_im, dest=(sx + 4, iy))
        tx = sx + cut_im.width + 12
        text_avail = max(160, sx + slot_w - tx)

        s_lines = node.get("summaryLines") or [node.get("title", "")]
        max_ch = 10 if is_dense else 13
        draw_free_note(
            canvas, tx, 1910,
            [
                (_clean_text(ln, max_ch), (26 if is_dense else 31) if i == 0 else (24 if is_dense else 29),
                 (34, 82, 118) if i == 0 else (64, 78, 94), i == 0)
                for i, ln in enumerate(s_lines[:3])
            ],
            line_gap=12,
        )

        # 亲属便签气泡（若有 familyNote 则贴对应小贴纸，否则展示当日指氧与临床要点小卡）
        fnote = node.get("familyNote")
        fbox = (tx - 4, 2080, sx + slot_w, 2258)
        if fnote and not is_dense:
            f_stk = fam_stickers[idx % len(fam_stickers)]
            draw_rounded(canvas, fbox, radius=20, fill=(255, 248, 236, 255), outline=(236, 198, 146, 255), outline_w=2, shadow=True, shadow_alpha=10, shadow_offset=(2, 4))
            sx_img = fbox[0] + 5 + (104 - f_stk.width) // 2
            sy_img = fbox[1] + (178 - f_stk.height) // 2
            canvas.alpha_composite(f_stk, dest=(sx_img, sy_img))
            qtx = fbox[0] + 112
            draw_pill(canvas, qtx, fbox[1] + 12, _clean_role_label(fnote.get("role", "家人"))[:5], bg_rgb=COL_FAM, font_size=24, pad_x=10, pad_y=3)
            draw_wrapped_text(canvas, qtx, fbox[1] + 56, f"“{_clean_text(fnote.get('text', ''), 18)}”", max_w=fbox[2] - qtx - 6, font_size=26, color=(118, 64, 22), bold=True, line_gap=6)
        else:
            draw_rounded(canvas, fbox, radius=18, fill=(244, 249, 252, 255), outline=(196, 216, 230, 255), outline_w=2, shadow=False)
            sp_lbl = f"指氧 {node.get('spo2')}%" if node.get("spo2") else "平稳记录"
            draw_pill(canvas, fbox[0] + 12, fbox[1] + 14, sp_lbl, bg_rgb=accent, font_size=22, pad_x=10, pad_y=3)
            note_txt = _clean_text(node.get("psychologicalDetails") or node.get("physicalDetails") or "", 26)
            draw_wrapped_text(canvas, fbox[0] + 12, fbox[1] + 58, note_txt, max_w=fbox[2] - fbox[0] - 22, font_size=23 if is_dense else 25, color=(52, 74, 92), line_gap=6)

        # 底部老陈心声情绪条
        q_txt = _clean_text(node.get("chenQuote") or node.get("moodLabel") or "今天精神稳当多了", 12 if is_dense else 15)
        chip_dx = 168 if (idx == count - 1 and not is_dense) else 6
        draw_mood_chip(canvas, sx + chip_dx, 2288, _mood_kind(int(node.get("moodScore", 4))), f"{nick}：{q_txt}", font_size=23 if is_dense else 27)


def _draw_stage4(canvas: Image.Image, routes: VectorRouteLayer, s4_nodes: list[dict[str, Any]]) -> None:
    b4 = draw_brush_banner(canvas, 1412, 2464, "阶段四：拔管康复、居家氧疗与随访", (46, 136, 116), font_size=55)
    draw_time_tag(canvas, b4[2] + 20, 2471, "康复回归", font_size=44)

    n6 = s4_nodes[0] if len(s4_nodes) > 0 else None
    n7 = s4_nodes[1] if len(s4_nodes) > 1 else None
    n8 = s4_nodes[2] if len(s4_nodes) > 2 else None

    cut_walker = _load_cutout_for_node(n6, "walker", 336, 376)
    canvas.alpha_composite(cut_walker, dest=(1198, 2624))
    draw_punch_word(canvas, 1552, 2624, _clean_text((n6 or {}).get("badge", "顺利拔管！"), 7), font_size=45, bg_rgb=(30, 136, 114), pad_x=18, pad_y=8, radius=12)
    routes.add_pointer((1542, 2664), (1522, 2680), (1504, 2696), color=(30, 136, 114), width=4.8)
    n6_lines = (n6 or {}).get("summaryLines") or ["转 12 床试饮温水练缩唇呼吸", "康复师和老伴扶着下床慢走", "带走彩色打印版地图开心回家"]
    draw_free_note(canvas, 1554, 2722, [
        (f"6 {_strip_num_prefix((n6 or {}).get('title', '拔管脱机与出院准备'))[:12]}", 38, (26, 112, 94), True),
        *[(_clean_text(ln, 15), 32, (56, 78, 74), False) for ln in n6_lines[:3]],
    ], line_gap=20)

    p7 = draw_punch_word(canvas, 2066, 2588, _clean_text((n7 or {}).get("badge", "居家氧疗"), 7), font_size=43, bg_rgb=(42, 132, 112), pad_x=17, pad_y=8, radius=12)
    d = ImageDraw.Draw(canvas)
    d.text((p7[2] + 16, 2600), f"7 {_strip_num_prefix((n7 or {}).get('title', '居家吸氧与规律用药'))[:12]}", font=fw6(38), fill=(26, 112, 94))
    cut_home = _load_cutout_for_node(n7, "home", 418, 284)
    canvas.alpha_composite(cut_home, dest=(2064, 2698))
    n7_lines = (n7 or {}).get("summaryLines") or ["客厅安好制氧机、洗净滤网", "吸入器贴大字 1-2-3 步骤签", "老伴早晚拍背、测指氧记本"]
    draw_free_note(canvas, 2494, 2722, [
        (_clean_text(ln, 14), 32, (156, 88, 26) if i == 2 else (56, 78, 74), i == 2)
        for i, ln in enumerate(n7_lines[:3])
    ], line_gap=32)

    p8 = draw_punch_word(canvas, 2958, 2588, _clean_text((n8 or {}).get("badge", "电话随访"), 7), font_size=43, bg_rgb=(42, 114, 148), pad_x=17, pad_y=8, radius=12)
    d = ImageDraw.Draw(canvas)
    d.text((p8[2] + 16, 2600), f"8 {_strip_num_prefix((n8 or {}).get('title', '出院一周后电话随访'))[:12]}", font=fw6(38), fill=(32, 92, 124))
    cut_call = _load_cutout_for_node(n8, "call", 372, 284)
    canvas.alpha_composite(cut_call, dest=(2956, 2694))
    n8_lines = (n8 or {}).get("summaryLines") or ["护士来电问喘气、痰量和血氧", "核对早晚吸药手法与氧流量", "叮嘱换季防受凉、约好复查日"]
    draw_free_note(canvas, 3338, 2722, [
        (_clean_text(ln, 14), 32, (36, 108, 134) if i == 2 else (48, 74, 92), i == 2)
        for i, ln in enumerate(n8_lines[:3])
    ], line_gap=32)


def _draw_bottom_and_followup(
    canvas: Image.Image,
    patient: dict[str, Any],
    assets: dict[str, Any],
    routes: VectorRouteLayer,
    post_discharge_mode: str = "filled",
) -> None:
    # 手册 6.1：底部严禁灰线或技术说明页脚文字；三板块底缘严格齐平于 y = 3440（距底边 68 px）
    tip1_box = (36, 3090, 1882, 3440)
    draw_rounded(canvas, tip1_box, radius=24, fill=(224, 246, 236, 255), outline=(46, 148, 120, 255), outline_w=3, shadow=True, shadow_alpha=18, shadow_offset=(3, 6))
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((36, 3090, 58, 3440), radius=10, fill=(28, 136, 108))
    d.rectangle((47, 3090, 58, 3440), fill=(28, 136, 108))
    draw_badge_icon_circle(canvas, 104, 3265, "idea", r=36)
    p_tip1 = draw_pill(canvas, 154, 3110, "康复与居家贴士", bg_rgb=(26, 132, 104), fg_rgb=(255, 255, 255), font_size=34, pad_x=18, pad_y=7, radius=12)
    d = ImageDraw.Draw(canvas)
    d.text((p_tip1[2] + 18, 3114), "把这几件事做到位，居家少喘气、少住院", font=fw6(39), fill=(18, 92, 74))

    rehab_rows = [
        ("● 呼吸与活动：", "每天缩唇呼吸（鼻吸2秒、慢呼4秒）和腹式呼吸，分段慢走；指氧<88%或头晕坐休"),
        ("● 氧疗与排痰：", "低流量吸氧（1–2升/分，≥15小时/天）勿自调大流量，远明火洗滤网；早晚空心掌拍背"),
        ("● 吸药与防复发：", "吸入药先呼尽深吸憋气10秒（含激素后深漱口）按时用不擅停；补蛋白、戒烟打疫苗"),
    ]
    ry_t = 3194
    for head, body in rehab_rows:
        hw, _ = tsize(d, head, fw6(35))
        d.text((154, ry_t), head, font=fw6(35), fill=(20, 106, 84))
        d.text((154 + hw, ry_t), body, font=fw3(35), fill=(40, 80, 70))
        ry_t += 74

    tip2_box = (1912, 3090, 3756, 3440)
    draw_rounded(canvas, tip2_box, radius=24, fill=(255, 234, 226, 255), outline=(206, 62, 48, 255), outline_w=3, shadow=True, shadow_alpha=20, shadow_offset=(3, 6))
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((1912, 3090, 1934, 3440), radius=10, fill=(202, 50, 40))
    d.rectangle((1923, 3090, 1934, 3440), fill=(202, 50, 40))
    ov_al = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    odal = ImageDraw.Draw(ov_al)
    ax, ay, ar = 1980, 3265, 36
    odal.ellipse((ax - ar, ay - ar, ax + ar, ay + ar), fill=(204, 52, 42, 255), outline=(255, 255, 255, 255), width=3)
    odal.rounded_rectangle((ax - 6, ay - 20, ax + 6, ay + 6), radius=3, fill=(255, 255, 255, 255))
    odal.ellipse((ax - 6, ay + 12, ax + 6, ay + 24), fill=(255, 255, 255, 255))
    canvas.alpha_composite(ov_al)
    p_tip2 = draw_pill(canvas, 2030, 3110, "送医红线与急救", bg_rgb=(202, 50, 40), fg_rgb=(255, 255, 255), font_size=34, pad_x=18, pad_y=7, radius=12)
    d = ImageDraw.Draw(canvas)
    d.text((p_tip2[2] + 18, 3114), "出现以下任一危险信号，立刻拨打 120 送医！", font=fw6(39), fill=(168, 34, 26))

    red_rows = [
        ("● 严重缺氧：", "静息指氧持续<88%、口唇指甲发紫、说话不成句、大汗淋漓，或突发胸痛憋喘加重"),
        ("● 废气滞留：", "白天异常嗜睡叫不醒、胡言乱语、烦躁不安或手抖头痛（别当“累了睡觉”，立刻送医）"),
        ("● 感染与急救：", "黄绿脓痰骤增、高热或双脚水肿、救急药不缓解；等120时半坐低流量吸氧并带好药单"),
    ]
    ry_t = 3194
    for head, body in red_rows:
        hw, _ = tsize(d, head, fw6(35))
        d.text((2030, ry_t), head, font=fw6(35), fill=(176, 36, 28))
        d.text((2030 + hw, ry_t), body, font=fw3(35), fill=(116, 44, 36))
        ry_t += 74

    # 右下角超大板块：「出院后 3 周居家续记」（底缘严格与双贴士齐平于 y = 3440，支持在线已填 / 空白手写双模式！）
    post_zone = (3842, 2480, 4896, 3440)
    draw_rounded(canvas, post_zone, radius=28, fill=(242, 250, 248, 255), outline=(92, 158, 144, 255), outline_w=3, shadow=True, shadow_alpha=22, shadow_offset=(5, 8))
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((3842, 2480, 4896, 2586), radius=26, fill=(34, 128, 110))
    d.rectangle((3842, 2544, 4896, 2586), fill=(34, 128, 110))
    d.text((3874, 2504), "出院后 3 周居家续记", font=fw6(50), fill=(255, 255, 255))
    draw_pill(
        canvas, 4532, 2506,
        "出院空白手写版" if post_discharge_mode == "blank" else "医患家属共同填写",
        bg_rgb=(214, 244, 236), fg_rgb=(20, 90, 78), font_size=27, pad_x=18, pad_y=7,
    )

    weeks = patient.get("postDischargeWeeks", [])
    wy_list = [2612, 2774, 2936]
    wk_cols = [(40, 124, 106), (186, 98, 34), (44, 104, 150)]
    for idx, wy in enumerate(wy_list):
        wk = weeks[idx] if idx < len(weeks) else {"week": idx + 1, "range": "", "mood": "平稳", "status": "green", "summary": "按医嘱规律吸药与低流量氧疗。"}
        st = wk.get("status", "green")
        wcol = wk_cols[idx % len(wk_cols)] if post_discharge_mode == "blank" else (
            (196, 56, 48) if st == "red" else ((186, 98, 34) if st == "yellow" else wk_cols[idx % len(wk_cols)])
        )
        wbox = (3866, wy, 4872, wy + 144)
        draw_rounded(canvas, wbox, radius=16, fill=(255, 255, 255, 255), outline=(188, 218, 210, 255), outline_w=2, shadow=True, shadow_alpha=10, shadow_offset=(2, 4))
        dd = ImageDraw.Draw(canvas)
        dd.rounded_rectangle((3866, wy, 3880, wy + 144), radius=7, fill=wcol)
        dd.rectangle((3873, wy, 3880, wy + 144), fill=wcol)
        pw = draw_pill(canvas, 3896, wy + 12, f"第 {wk.get('week', idx + 1)} 周", bg_rgb=wcol, font_size=28, pad_x=15, pad_y=4)
        dd = ImageDraw.Draw(canvas)

        if post_discharge_mode == "blank":
            dd.text((pw[2] + 16, wy + 16), "日期：____月____日 至 ____月____日", font=fw3(25), fill=(116, 132, 136))
            dd.text((4478, wy + 16), "均指氧：____%", font=fw6(26), fill=(44, 96, 86))
            # 两条清晰的适老手写横线（含吸药/氧疗/感受提示）
            dd.text((3896, wy + 68), "吸药与氧疗：", font=fw3(25), fill=(116, 132, 136))
            dd.line([(4058, wy + 96), (4848, wy + 96)], fill=(186, 206, 202), width=2)
            dd.text((3896, wy + 106), "呼吸与心情：", font=fw3(25), fill=(116, 132, 136))
            dd.line([(4058, wy + 134), (4848, wy + 134)], fill=(186, 206, 202), width=2)
        else:
            mk = "worried" if st == "red" else ("calm" if st == "yellow" else ("happy" if idx == 2 else "reassured"))
            dd.text((pw[2] + 14, wy + 16), _clean_text(wk.get("range", ""), 14), font=fw3(27), fill=(96, 114, 118))
            draw_mood_face(canvas, 4634, wy + 34, mk, r=19)
            dd = ImageDraw.Draw(canvas)
            dd.text((4664, wy + 18), _clean_text(wk.get("mood", "平稳"), 6), font=fw6(28), fill=COL_PAT)
            draw_wrapped_text(canvas, 3896, wy + 68, _clean_text(wk.get("summary", ""), 46), max_w=960, font_size=28, color=(44, 68, 66), line_gap=7)

    # 底部扫码随访区（与底边齐平收口）
    qr_card = (3866, 3102, 4872, 3412)
    draw_rounded(canvas, qr_card, radius=22, fill=(246, 244, 254, 255), outline=(156, 146, 206, 255), outline_w=3, shadow=True, shadow_alpha=14, shadow_offset=(2, 5))
    draw_stylized_qr(canvas, 3888, 3138, size=238)
    draw_pill(canvas, 4148, 3126, "居家随访网页入口", bg_rgb=COL_WEB, fg_rgb=(255, 255, 255), font_size=29, pad_x=16, pad_y=6)
    d = ImageDraw.Draw(canvas)
    d.text((4148, 3190), "扫码继续填写 3 周居家记录", font=fw6(38), fill=(52, 40, 102))
    draw_wrapped_text(
        canvas, 4148, 3254,
        "回家随时记每日血氧、吸药与家人留言；指标异常波动及时提醒家属和医生。",
        max_w=706, font_size=30, color=(76, 68, 116), line_gap=11,
    )

    # 叠加矢量路线层
    routes.composite_onto(canvas)

    # 换季防复发提醒（仅该患者有换季路径时绘制）
    if patient.get("hasSeasonalRelapseRoute", True):
        canvas.alpha_composite(assets["cut_relapse"], dest=(3846, 2180))
        draw_organic_blob(
            canvas, 4494, 2292, 326, 88,
            fill_rgba=(224, 118, 56, 255),
            border_rgba=(255, 255, 255, 255),
            lines=[
                ("换季防复发提醒", 42, (255, 255, 255), True),
                ("受凉或漏药易波动，规律复诊少住院", 30, (255, 242, 232), False),
            ],
        )

    # 2 枚左右呼应精选护士鼓励贴纸（严格封顶 2 枚）
    draw_nurse_sticky_note(
        canvas, cx=1030, cy=2244, w=244, h=132,
        lines=["憋气别硬忍，", "来院找我们！"],
        sign="— 小张护士",
        bg_rgb=(255, 242, 244), border_rgb=(236, 184, 192), text_rgb=(132, 54, 68),
        tape_rgba=(176, 222, 198, 215), angle=1.8, font_size=28, sparkles=False,
    )
    canvas.alpha_composite(assets["s_bunny_s1"], dest=(814, 2292))

    canvas.alpha_composite(assets["s_heart_d3"], dest=(4282, 1966))
    draw_nurse_sticky_note(
        canvas, cx=4676, cy=2048, w=388, h=132,
        lines=["让肺好好歇几天，", "醒来咱们接着聊！"],
        sign="— ICU 责任护士",
        bg_rgb=(238, 247, 255), border_rgb=(156, 198, 232), text_rgb=(32, 78, 122),
        tape_rgba=(250, 214, 134, 215), angle=1.3, font_size=28, sparkles=True,
    )


def render_patient_a3_png(
    patient: dict[str, Any],
    include_unapproved: bool = False,
    post_discharge_mode: str = "filled",
    full_res: bool = False,
) -> tuple[bytes, int]:
    """实时动态合成标准 A3 开放式地图叙事排版大图，严格执行手册 V2.0 硬指标与长住院聚合算法。"""
    all_nodes = patient.get("journeyNodes", [])
    if include_unapproved:
        nodes = list(all_nodes)
    else:
        nodes = [n for n in all_nodes if n.get("reviewStatus", "published") == "published"]

    s1_nodes = [n for n in nodes if n.get("stage") == 1]
    s2_nodes = [n for n in nodes if n.get("stage") == 2]
    s3_raw = [n for n in nodes if n.get("stage") == 3]
    s3_nodes, _ = adapt_inpatient_nodes_for_a3(s3_raw)
    s4_nodes = [n for n in nodes if n.get("stage") == 4]

    assets = _get_static_assets()
    canvas = Image.new("RGBA", (CW, CH), (*PAPER, 255))
    routes = VectorRouteLayer(CW, CH, ss=2)

    # LAYER 0 & 1：中央蓝衬底 + 顶栏 + 左上档案家谱 + 分列虚线
    draw_rounded(canvas, (1254, 886, 3726, 1762), radius=46, fill=(238, 244, 250, 255), outline=(212, 226, 238, 255), outline_w=2, shadow=False)
    _draw_top_header(canvas, patient, s3_raw)
    _draw_profile_and_genogram(canvas, patient, assets)

    draw_vertical_dashed_divider(canvas, 1178, 226, 560)
    draw_vertical_dashed_divider(canvas, 3796, 226, 530)
    draw_vertical_dashed_divider(canvas, 3796, 654, 1810)
    draw_vertical_dashed_divider(canvas, 3796, 2560, 2860)

    # LAYER 2：2× 超采样锐利矢量蛇形主路径
    routes.add_route(bezier_pts((430, 1716), (484, 1764), (558, 1794), (656, 1802)), color=(74, 136, 154), width=16.0, arrow_head=True, arrow_len=36.0, arrow_hw=19.0)
    routes.add_route(bezier_pts((876, 2088), (882, 2124), (860, 2156), (816, 2180)), color=(216, 152, 42), width=15.5, arrow_head=True, arrow_len=35.0, arrow_hw=18.5)
    routes.add_route(bezier_pts((236, 2236), (344, 2134), (696, 2134), (800, 2236)), color=(232, 174, 46), width=16.0, arrow_head=True, arrow_len=38.0, arrow_hw=20.0)
    routes.add_route(bezier_pts((800, 2288), (696, 2388), (344, 2388), (236, 2288)), color=(136, 156, 176), width=15.0, arrow_head=True, arrow_len=36.0, arrow_hw=19.0)
    routes.add_route(bezier_pts((458, 2384), (404, 2426), (350, 2462), (298, 2494)), color=(64, 114, 152), width=16.5, arrow_head=True, arrow_len=38.0, arrow_hw=20.0)

    stage1_to_2 = (
        bezier_pts((1084, 2816), (1162, 2816), (1178, 2746), (1178, 2580))
        + bezier_pts((1178, 2580), (1178, 1820), (1178, 1120), (1178, 650))
        + bezier_pts((1178, 650), (1178, 600), (1186, 594), (1208, 594))
        + bezier_pts((1208, 594), (1216, 594), (1222, 594), (1230, 594))
    )
    routes.add_route(stage1_to_2, color=(66, 120, 168), width=20.0, arrow_head=True, arrow_len=44.0, arrow_hw=24.0, mid_chevrons=[0.28, 0.62])

    routes.add_route(bezier_pts((2368, 596), (2404, 596), (2440, 596), (2476, 596)), color=(62, 122, 174), width=19.0, arrow_head=True, arrow_len=42.0, arrow_hw=22.5)
    routes.add_route(bezier_pts((3610, 588), (3682, 588), (3754, 588), (3826, 588)), color=(212, 74, 66), width=20.5, arrow_head=True, arrow_len=44.0, arrow_hw=23.5, mid_chevrons=[0.46])

    if len(s3_nodes) >= 2:
        routes.add_route(bezier_pts((4066, 774), (4066, 824), (4066, 874), (4066, 922)), color=(208, 64, 58), width=18.0, arrow_head=True, arrow_len=40.0, arrow_hw=21.0)
    if len(s3_nodes) >= 3:
        routes.add_route(bezier_pts((4066, 1344), (4066, 1396), (4066, 1446), (4066, 1496)), color=(202, 54, 52), width=18.0, arrow_head=True, arrow_len=40.0, arrow_hw=21.0)
    if len(s3_nodes) >= 4:
        day3_to_day4 = (
            bezier_pts((3842, 1872), (3812, 1872), (3802, 1888), (3802, 1938))
            + bezier_pts((3802, 1938), (3802, 2004), (3802, 2054), (3802, 2080))
            + bezier_pts((3802, 2080), (3802, 2102), (3794, 2108), (3776, 2108))
            + bezier_pts((3776, 2108), (3768, 2108), (3760, 2108), (3752, 2108))
        )
        routes.add_route(day3_to_day4, color=(196, 52, 54), width=18.0, arrow_head=True, arrow_len=38.0, arrow_hw=20.5, mid_chevrons=[0.46])

    routes.add_route(bezier_pts((1344, 2368), (1344, 2442), (1344, 2516), (1344, 2588)), color=(34, 152, 124), width=20.5, arrow_head=True, arrow_len=44.0, arrow_hw=24.0)
    routes.add_route(bezier_pts((2004, 2826), (2022, 2826), (2040, 2826), (2058, 2826)), color=(44, 160, 136), width=17.0, arrow_head=True, arrow_len=38.0, arrow_hw=20.0)
    routes.add_route(bezier_pts((2896, 2826), (2914, 2826), (2932, 2826), (2950, 2826)), color=(42, 134, 146), width=17.0, arrow_head=True, arrow_len=38.0, arrow_hw=20.0)

    if patient.get("hasSeasonalRelapseRoute", True):
        relapse_pts = (
            bezier_pts((3762, 2574), (3796, 2530), (3802, 2364), (3848, 2292))
            + bezier_pts((3848, 2292), (4160, 2292), (4580, 2292), (4864, 2292))
            + bezier_pts((4864, 2292), (4906, 2292), (4914, 2262), (4914, 2160))
            + bezier_pts((4914, 2160), (4914, 1520), (4914, 960), (4914, 520))
            + bezier_pts((4914, 520), (4914, 476), (4898, 466), (4844, 466))
            + bezier_pts((4844, 466), (4796, 466), (4748, 466), (4704, 466))
        )
        routes.add_route(relapse_pts, color=(224, 108, 48), width=16.0, dashed=True, dash_len=38.0, gap_len=24.0, arrow_head=True, arrow_len=42.0, arrow_hw=22.5)
    routes.add_route(bezier_pts((3762, 2826), (3788, 2826), (3812, 2826), (3836, 2826)), color=(36, 146, 122), width=19.5, arrow_head=True, arrow_len=42.0, arrow_hw=22.0)

    # LAYER 3–9：四阶段开放式地图元素 + 中央大卡 + 底部双贴士 + 右下 3 周居家续记
    _draw_stage1(canvas, routes, s1_nodes)
    _draw_stage2(canvas, routes, s2_nodes)
    _draw_stage3_and_center(canvas, routes, patient, s3_nodes, assets)
    _draw_stage4(canvas, routes, s4_nodes)
    _draw_bottom_and_followup(canvas, patient, assets, routes, post_discharge_mode=post_discharge_mode)

    rgb = canvas.convert("RGB")
    if not full_res:
        # 2× 超采样抗锯齿输出 2480 × 1754 高清预览/打印图（边缘无比锐利）
        rgb = rgb.resize((2480, 1754), Image.Resampling.LANCZOS)
        dpi = (150, 150)
    else:
        dpi = (300, 300)

    buf = io.BytesIO()
    rgb.save(buf, format="PNG", dpi=dpi, optimize=bool(os.environ.get("VERCEL")))
    raw = buf.getvalue()
    # Vercel Serverless 单次响应体硬上限 4.5MB：若 300 DPI 原图超过 4.1MB，自动微调尺寸确保稳定导出
    if os.environ.get("VERCEL") and len(raw) > 4_100_000:
        for scale in (0.78, 0.65, 0.55):
            nw, nh = int(rgb.width * scale), int(rgb.height * scale)
            b2 = io.BytesIO()
            rgb.resize((nw, nh), Image.Resampling.LANCZOS).save(b2, format="PNG", dpi=dpi, optimize=True)
            raw = b2.getvalue()
            if len(raw) <= 4_100_000:
                break
    return raw, len(nodes)
