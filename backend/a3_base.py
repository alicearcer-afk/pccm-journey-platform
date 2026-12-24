#!/usr/bin/env python3
"""
4K 超高清（4720×2520，300 DPI）PCCM 患者全周期生命旅程地图（住院 7 天全图画逐日 + 中央阶段三总结融合终版）
核心架构：
  1. 整体版式与《宏观全周期范式图》100% 一致，阶段一、二、四与右下舒缓照护区保持原状；
  2. 中央绝对视觉中心单元升格为【第三阶段总结：住院七日守护与好转回顾】（ICU 主视觉 + 三方 7 日汇总条 +
     住院 7 天情绪演变轨迹 + 8 岁外孙蜡笔画 + 老陈住院小结感受）；
  3. 阶段三全部 7 天（第 1 天 10月12日 — 第 7 天 10月18日，含单拎出来的第 4 天 10月15日）
     全部采用完全统一的开放式图画格式（透明白底独立高清插画 + 日期胶囊 + 关键词 + 极简事实短注 + 情绪微标），
     以 L 形连续箭头河流环绕中央总结大卡流畅推进（右列 1↓2↓3 → 中下排 4←5←6←7 → 阶段四）；
  4. 零中圆点、零 J 前缀、零广告词、零刺激词、零乱码、2× 超采样锐利矢量箭头。
"""

from collections import deque
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BRAIN_DIR = Path("/Users/admin/.gemini/antigravity/brain/0a3edb08-8635-4d75-8a10-6513dca9ae9d")
_BACKEND_DIR = Path(__file__).resolve().parent
_A3_ASSETS = _BACKEND_DIR / "a3_assets"
_PUBLIC_ASSETS = _BACKEND_DIR.parent / "frontend" / "public" / "assets"
if not _PUBLIC_ASSETS.exists():
    _PUBLIC_ASSETS = _BACKEND_DIR.parent / "frontend" / "dist" / "assets"


def _pick_asset(hd_name: str, bundled_rel: Path, public_rel: Path | None = None) -> Path:
    hd = BRAIN_DIR / hd_name
    if hd.exists():
        return hd
    if bundled_rel.exists():
        return bundled_rel
    if public_rel is not None and public_rel.exists():
        return public_rel
    return bundled_rel


HD_SCENES = {
    "stairs":         _pick_asset("scene_stairs_hd_1797794038215.jpg", _A3_ASSETS / "scenes" / "stairs.png", _PUBLIC_ASSETS / "scenes" / "stairs.png"),
    "dining":         _pick_asset("scene_dining_hd_v3_1797794106916.jpg", _A3_ASSETS / "scenes" / "dining.png", _PUBLIC_ASSETS / "scenes" / "dining.png"),
    "night":          _pick_asset("scene_night_dyspnea_hd_v3_1797697083525.jpg", _A3_ASSETS / "scenes" / "night.png", _PUBLIC_ASSETS / "scenes" / "night.png"),
    "ct":             _pick_asset("scene_ct_pft_hd_v2_1797794064012.jpg", _A3_ASSETS / "scenes" / "ct.png", _PUBLIC_ASSETS / "scenes" / "ct.png"),
    "consult":        _pick_asset("scene_consult_hd_v2_1797794129974.jpg", _A3_ASSETS / "scenes" / "consult.png", _PUBLIC_ASSETS / "scenes" / "consult.png"),
    "amb":            _pick_asset("scene_ambulance_hd_v2_1797794146140.jpg", _A3_ASSETS / "scenes" / "amb.png", _PUBLIC_ASSETS / "scenes" / "amb.png"),
    "niv":            _pick_asset("scene_niv_care_hd_fix_1797794370709.jpg", _A3_ASSETS / "scenes" / "niv.png", _PUBLIC_ASSETS / "scenes" / "niv.png"),
    "day3":           _pick_asset("scene_day3_consult_intubate_hd_1797830094499.jpg", _A3_ASSETS / "scenes" / "day3.png", _PUBLIC_ASSETS / "scenes" / "day3.png"),
    "day4":           _pick_asset("scene_day4_whiteboard_hd_1797834175423.jpg", _A3_ASSETS / "scenes" / "day4.png", _PUBLIC_ASSETS / "scenes" / "day4.png"),
    "icu":            _pick_asset("scene_icu_main_hd_v2_1797794057134.jpg", _A3_ASSETS / "icu_main.jpg", _PUBLIC_ASSETS / "icu_main.jpg"),
    "grandson":       _pick_asset("scene_grandson_crayon_drawing_hd_v2_1797823378347.jpg", _A3_ASSETS / "grandson_kite_drawing.jpg", _PUBLIC_ASSETS / "grandson_kite_drawing.jpg"),
    "day5":           _pick_asset("scene_day5_voice_improve_hd_1797831313129.jpg", _A3_ASSETS / "scenes" / "day5.png", _PUBLIC_ASSETS / "scenes" / "day5.png"),
    "day6":           _pick_asset("scene_day6_breathing_opera_hd_1797831248149.jpg", _A3_ASSETS / "scenes" / "day6.png", _PUBLIC_ASSETS / "scenes" / "day6.png"),
    "day7":           _pick_asset("scene_day7_ready_transfer_hd_1797830131321.jpg", _A3_ASSETS / "scenes" / "day7.png", _PUBLIC_ASSETS / "scenes" / "day7.png"),
    "walker":         _pick_asset("scene_walker_rehab_hd_fix_1797794531721.jpg", _A3_ASSETS / "scenes" / "walker.png", _PUBLIC_ASSETS / "scenes" / "walker.png"),
    "home":           _pick_asset("scene_home_oxygen_hd_1797794265166.jpg", _A3_ASSETS / "scenes" / "home.png", _PUBLIC_ASSETS / "scenes" / "home.png"),
    "call":           _pick_asset("scene_followup_call_hd_1797845005234.jpg", _A3_ASSETS / "scenes" / "call.png", _PUBLIC_ASSETS / "scenes" / "call.png"),
    "relapse":        _pick_asset("scene_relapse_wind_hd_1797794132479.jpg", _A3_ASSETS / "scenes" / "relapse.png", _PUBLIC_ASSETS / "scenes" / "relapse.png"),
    "pall":           _pick_asset("scene_palliative_warm_hd_fix_v3_1797794601886.jpg", _A3_ASSETS / "scenes" / "home.png", _PUBLIC_ASSETS / "scenes" / "home.png"),
    "stickers":       _pick_asset("family_mini_stickers_2x2_hd_1797835556775.jpg", _A3_ASSETS / "family_stickers_2x2.jpg"),
    "nurse_stickers": _pick_asset("nurse_encourage_stickers_3x3_hd_1797847322268.jpg", _A3_ASSETS / "nurse_stickers_3x3.jpg"),
}

OUT_PNG = _BACKEND_DIR / "out_a3_map.png"

_BUNDLED_WQY = str(_A3_ASSETS / "fonts" / "wqy-microhei.ttc")
_FONT_REGULAR_CANDIDATES = [
    ("/System/Library/Fonts/Hiragino Sans GB.ttc", 0),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 2),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 0),
    ("/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc", 0),
    ("/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc", 0),
    ("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", 0),
    (_BUNDLED_WQY, 0),
]
_FONT_BOLD_CANDIDATES = [
    ("/System/Library/Fonts/Hiragino Sans GB.ttc", 2),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 2),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 0),
    ("/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc", 0),
    ("/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc", 0),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 2),
    ("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", 0),
    (_BUNDLED_WQY, 0),
]
_HAND_FONT_CANDIDATES = [
    ("/System/Library/AssetsV2/com_apple_MobileAsset_Font8/00bfc46ccb002b730e29def5116e0a571fb617d8.asset/AssetData/Hannotate.ttc", 0),
    *_FONT_REGULAR_CANDIDATES,
]
FONT_PATH = next((p for p, _ in _FONT_REGULAR_CANDIDATES if Path(p).exists()), "")
HAND_FONT_PATH = next((p for p, _ in _HAND_FONT_CANDIDATES if Path(p).exists()), FONT_PATH)
CW, CH = 4720, 2520
PAPER = (253, 251, 247)

COL_MED = (44, 106, 152)
COL_PAT = (34, 138, 114)
COL_FAM = (210, 112, 44)
COL_WEB = (104, 88, 162)

NO_LINE_START = set("”’。，！？、；：）》】.,!?;:")


def _load_first_font(candidates: list[tuple[str, int]], sz: int) -> ImageFont.FreeTypeFont:
    for path, idx in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, sz, index=idx)
            except Exception:
                try:
                    return ImageFont.truetype(path, sz)
                except Exception:
                    continue
    return ImageFont.load_default()


def fw3(sz: int) -> ImageFont.FreeTypeFont:
    return _load_first_font(_FONT_REGULAR_CANDIDATES, sz)


def fw6(sz: int) -> ImageFont.FreeTypeFont:
    return _load_first_font(_FONT_BOLD_CANDIDATES, sz)


def fhand(sz: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    if bold and HAND_FONT_PATH and HAND_FONT_PATH.endswith("Hannotate.ttc") and Path(HAND_FONT_PATH).exists():
        try:
            return ImageFont.truetype(HAND_FONT_PATH, sz, index=2)
        except Exception:
            pass
    return _load_first_font(_FONT_BOLD_CANDIDATES if bold else _HAND_FONT_CANDIDATES, sz)


def tsize(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont) -> tuple[int, int]:
    b = draw.textbbox((0, 0), text, font=font)
    return b[2] - b[0], b[3] - b[1]


def wrap_cn_lines(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_w: int) -> list[str]:
    lines: list[str] = []
    for para in text.split("\n"):
        cur = ""
        for ch in para:
            nxt = cur + ch
            w, _ = tsize(draw, nxt, font)
            if w <= max_w or not cur or ch in NO_LINE_START:
                cur = nxt
            else:
                lines.append(cur)
                cur = ch
        if cur:
            lines.append(cur)
    return lines


def draw_wrapped_text(
    canvas: Image.Image,
    x: int,
    y: int,
    text: str,
    max_w: int,
    font_size: int = 21,
    color: tuple[int, int, int] = (54, 68, 84),
    bold: bool = False,
    line_gap: int = 7,
) -> int:
    d = ImageDraw.Draw(canvas)
    f = fw6(font_size) if bold else fw3(font_size)
    lines = wrap_cn_lines(d, text, f, max_w)
    cur_y = y
    for ln in lines:
        _, th = tsize(d, ln, f)
        b = d.textbbox((0, 0), ln, font=f)
        d.text((x, cur_y - b[1]), ln, font=f, fill=color)
        cur_y += th + line_gap
    return cur_y


def extract_quadrant_sticker(
    sheet_path: Path,
    quad_idx: int,
    max_w: int = 104,
    max_h: int = 112,
    tol: int = 34,
) -> Image.Image:
    """从 2×2 白底家庭贴纸四宫格中无损裁切单个象限（0左上/1右上/2左下/3右下）并透明抠图。"""
    full = Image.open(sheet_path).convert("RGB")
    fw, fh = full.size
    hx, hy = fw // 2, fh // 2
    boxes = [
        (0, 0, hx, hy),
        (hx, 0, fw, hy),
        (0, hy, hx, fh),
        (hx, hy, fw, fh),
    ]
    crop = np.array(full.crop(boxes[quad_idx]))
    h, w, _ = crop.shape
    bg = np.array([255, 255, 255], dtype=np.int16)
    diff = np.abs(crop.astype(np.int16) - bg).sum(axis=2)

    visited = np.zeros((h, w), dtype=bool)
    is_bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if diff[y, x] <= tol and not visited[y, x]:
                visited[y, x] = True
                is_bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if diff[y, x] <= tol and not visited[y, x]:
                visited[y, x] = True
                is_bg[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if diff[ny, nx] <= tol:
                    visited[ny, nx] = True
                    is_bg[ny, nx] = True
                    q.append((ny, nx))

    alpha = np.where(is_bg, 0, 255).astype(np.uint8)
    rgba = Image.fromarray(crop, mode="RGB").convert("RGBA")
    rgba.putalpha(Image.fromarray(alpha, mode="L"))
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    scale = min(max_w / rgba.width, max_h / rgba.height)
    new_w = max(1, int(round(rgba.width * scale)))
    new_h = max(1, int(round(rgba.height * scale)))
    out = rgba.resize((new_w, new_h), Image.Resampling.LANCZOS)
    r, g, b, a = out.split()
    rgb_sharp = Image.merge("RGB", (r, g, b)).filter(ImageFilter.UnsharpMask(radius=0.7, percent=90, threshold=2))
    out = rgb_sharp.convert("RGBA")
    out.putalpha(a)
    return out


def extract_hd_whitebg_cutout(
    img_path: Path,
    target_width: int,
    max_height: int | None = None,
    tol: int = 34,
    seed_bottom: bool = True,
) -> Image.Image:
    src_im = Image.open(img_path)
    if src_im.mode in ("RGBA", "LA") or "transparency" in src_im.info:
        rgba_src = src_im.convert("RGBA")
        alpha_min, _ = rgba_src.getchannel("A").getextrema()
        if alpha_min < 240:
            bbox = rgba_src.getbbox()
            if bbox:
                rgba_src = rgba_src.crop(bbox)
            scale = target_width / max(1, rgba_src.width)
            if max_height is not None and rgba_src.height * scale > max_height:
                scale = max_height / max(1, rgba_src.height)
            new_w = max(1, int(round(rgba_src.width * scale)))
            new_h = max(1, int(round(rgba_src.height * scale)))
            out = rgba_src.resize((new_w, new_h), Image.Resampling.LANCZOS)
            r, g, b, a = out.split()
            rgb_sharp = Image.merge("RGB", (r, g, b)).filter(ImageFilter.UnsharpMask(radius=0.8, percent=95, threshold=2))
            out = rgb_sharp.convert("RGBA")
            out.putalpha(a)
            return out
    crop = np.array(src_im.convert("RGB"))
    h, w, _ = crop.shape
    bg = np.array([255, 255, 255], dtype=np.int16)
    diff = np.abs(crop.astype(np.int16) - bg).sum(axis=2)

    visited = np.zeros((h, w), dtype=bool)
    is_bg = np.zeros((h, w), dtype=bool)
    q = deque()

    y_seeds = (0, h - 1) if seed_bottom else (0,)
    for x in range(w):
        for y in y_seeds:
            if diff[y, x] <= tol and not visited[y, x]:
                visited[y, x] = True
                is_bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if diff[y, x] <= tol and not visited[y, x]:
                visited[y, x] = True
                is_bg[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if diff[ny, nx] <= tol:
                    visited[ny, nx] = True
                    is_bg[ny, nx] = True
                    q.append((ny, nx))

    alpha = np.where(is_bg, 0, 255).astype(np.uint8)
    rgba = Image.fromarray(crop, mode="RGB").convert("RGBA")
    rgba.putalpha(Image.fromarray(alpha, mode="L"))
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)

    scale = target_width / rgba.width
    if max_height is not None and rgba.height * scale > max_height:
        scale = max_height / rgba.height
    new_w = max(1, int(round(rgba.width * scale)))
    new_h = max(1, int(round(rgba.height * scale)))
    out = rgba.resize((new_w, new_h), Image.Resampling.LANCZOS)
    r, g, b, a = out.split()
    rgb_sharp = Image.merge("RGB", (r, g, b)).filter(ImageFilter.UnsharpMask(radius=0.8, percent=95, threshold=2))
    out = rgb_sharp.convert("RGBA")
    out.putalpha(a)
    return out


# ====================================================================
# 2× 超采样锐利矢量路径引擎
# ====================================================================

def bezier_pts(p0, p1, p2, p3=None, steps=140) -> list[tuple[float, float]]:
    pts = []
    for i in range(steps + 1):
        t = i / steps
        if p3 is None:
            x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0]
            y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1]
        else:
            x = (1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] + 3 * (1 - t) * t ** 2 * p2[0] + t ** 3 * p3[0]
            y = (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] + 3 * (1 - t) * t ** 2 * p2[1] + t ** 3 * p3[1]
        pts.append((float(x), float(y)))
    return pts


def resample_by_arclength(pts: list[tuple[float, float]], step: float = 3.0) -> tuple[np.ndarray, np.ndarray]:
    arr = np.array(pts, dtype=np.float64)
    diffs = np.diff(arr, axis=0)
    seg_lens = np.hypot(diffs[:, 0], diffs[:, 1])
    keep = np.concatenate([[True], seg_lens > 1e-6])
    arr = arr[keep]
    if len(arr) < 2:
        return arr, np.zeros(len(arr))
    diffs = np.diff(arr, axis=0)
    seg_lens = np.hypot(diffs[:, 0], diffs[:, 1])
    cum = np.concatenate([[0.0], np.cumsum(seg_lens)])
    total = cum[-1]
    n = max(4, int(math.ceil(total / step)) + 1)
    s_new = np.linspace(0.0, total, n)
    xs = np.interp(s_new, cum, arr[:, 0])
    ys = np.interp(s_new, cum, arr[:, 1])
    return np.column_stack([xs, ys]), s_new


def _draw_smooth_stroke(
    draw: ImageDraw.ImageDraw,
    arr: np.ndarray,
    radius: float,
    color: tuple[int, int, int, int],
    ss: float = 2.0,
    round_caps: bool = True,
) -> None:
    if len(arr) < 2:
        return
    p = arr * ss
    r = radius * ss
    tang = np.zeros_like(p)
    tang[1:-1] = p[2:] - p[:-2]
    tang[0] = p[1] - p[0]
    tang[-1] = p[-1] - p[-2]
    norms = np.hypot(tang[:, 0], tang[:, 1])
    norms = np.where(norms < 1e-6, 1.0, norms)
    tx, ty = tang[:, 0] / norms, tang[:, 1] / norms
    nx, ny = -ty, tx

    left = np.column_stack([p[:, 0] + nx * r, p[:, 1] + ny * r])
    right = np.column_stack([p[:, 0] - nx * r, p[:, 1] - ny * r])
    poly = np.vstack([left, right[::-1]])
    draw.polygon([tuple(pt) for pt in poly], fill=color)
    if round_caps:
        for ep in (p[0], p[-1]):
            draw.ellipse((ep[0] - r, ep[1] - r, ep[0] + r, ep[1] + r), fill=color)


def _draw_sleek_arrowhead(
    draw: ImageDraw.ImageDraw,
    tip: tuple[float, float],
    angle: float,
    length: float,
    half_width: float,
    color: tuple[int, int, int, int],
    ss: float = 2.0,
    halo_color: tuple[int, int, int, int] | None = None,
    halo_pad: float = 4.0,
) -> None:
    def make_poly(L: float, HW: float, advance: float = 0.0) -> list[tuple[float, float]]:
        ca, sa = math.cos(angle), math.sin(angle)
        tx = (tip[0] + ca * advance) * ss
        ty = (tip[1] + sa * advance) * ss
        L_s, HW_s = L * ss, HW * ss
        notch = L_s * 0.72
        p_tip = (tx, ty)
        p_left = (tx - ca * L_s - sa * HW_s, ty - sa * L_s + ca * HW_s)
        p_notch = (tx - ca * notch, ty - sa * notch)
        p_right = (tx - ca * L_s + sa * HW_s, ty - sa * L_s - ca * HW_s)
        return [p_tip, p_left, p_notch, p_right]

    if halo_color is not None:
        draw.polygon(make_poly(length + halo_pad * 1.9, half_width + halo_pad * 1.4, advance=halo_pad * 0.8), fill=halo_color)
    draw.polygon(make_poly(length, half_width), fill=color)


class VectorRouteLayer:
    def __init__(self, w: int, h: int, ss: int = 2) -> None:
        self.w, self.h, self.ss = w, h, ss
        self.img = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
        self.draw = ImageDraw.Draw(self.img)

    def add_route(
        self,
        pts: list[tuple[float, float]],
        color: tuple[int, int, int],
        width: float = 15.0,
        dashed: bool = False,
        dash_len: float = 30.0,
        gap_len: float = 19.0,
        white_halo: float = 4.0,
        arrow_head: bool = True,
        arrow_len: float = 38.0,
        arrow_hw: float = 20.0,
        mid_chevrons: list[float] | None = None,
    ) -> None:
        arr, cum = resample_by_arclength(pts, step=2.5)
        if len(arr) < 4:
            return
        total = cum[-1]

        trim = (arrow_len * 0.65) if arrow_head else 0.0
        usable_end = max(10.0, total - trim)
        mask_body = cum <= usable_end
        body_arr = arr[mask_body]
        body_cum = cum[mask_body]
        if len(body_arr) < 2:
            body_arr = arr[:2]
            body_cum = cum[:2]

        tip = (float(arr[-1, 0]), float(arr[-1, 1]))
        ref_idx = int(np.searchsorted(cum, max(0.0, total - 26.0)))
        ref_idx = min(ref_idx, len(arr) - 2)
        ang = math.atan2(arr[-1, 1] - arr[ref_idx, 1], arr[-1, 0] - arr[ref_idx, 0])

        halo_rgba = (*PAPER, 255)
        col_rgba = (*color, 255)
        rad = width / 2.0

        if dashed:
            period = dash_len + gap_len
            s = 0.0
            segs = []
            while s < usable_end:
                s_end = min(s + dash_len, usable_end)
                if s_end - s >= 6.0:
                    idx0 = int(np.searchsorted(body_cum, s))
                    idx1 = int(np.searchsorted(body_cum, s_end))
                    sub = body_arr[max(0, idx0):min(len(body_arr), idx1 + 1)]
                    if len(sub) >= 2:
                        segs.append(sub)
                s += period
            if white_halo > 0:
                for sub in segs:
                    _draw_smooth_stroke(self.draw, sub, rad + white_halo, halo_rgba, ss=self.ss, round_caps=True)
            for sub in segs:
                _draw_smooth_stroke(self.draw, sub, rad, col_rgba, ss=self.ss, round_caps=True)
        else:
            if white_halo > 0:
                _draw_smooth_stroke(self.draw, body_arr, rad + white_halo, halo_rgba, ss=self.ss, round_caps=True)
            _draw_smooth_stroke(self.draw, body_arr, rad, col_rgba, ss=self.ss, round_caps=True)
            if mid_chevrons:
                for frac in mid_chevrons:
                    s_m = total * frac
                    idx = int(np.searchsorted(cum, s_m))
                    if 4 <= idx < len(arr) - 4:
                        ang_m = math.atan2(arr[idx + 3, 1] - arr[idx - 3, 1], arr[idx + 3, 0] - arr[idx - 3, 0])
                        cx, cy = arr[idx, 0] * self.ss, arr[idx, 1] * self.ss
                        ca, sa = math.cos(ang_m), math.sin(ang_m)
                        sz_l = (rad * 1.15) * self.ss
                        sz_w = (rad * 0.72) * self.ss
                        p1 = (cx - ca * sz_l - sa * sz_w, cy - sa * sz_l + ca * sz_w)
                        p2 = (cx + ca * (sz_l * 0.55), cy + sa * (sz_l * 0.55))
                        p3 = (cx - ca * sz_l + sa * sz_w, cy - sa * sz_l - ca * sz_w)
                        self.draw.line([p1, p2, p3], fill=(255, 255, 255, 245), width=int(round(3.4 * self.ss)), joint="curve")

        if arrow_head:
            _draw_sleek_arrowhead(
                self.draw, tip, ang, arrow_len, arrow_hw, col_rgba,
                ss=self.ss, halo_color=halo_rgba if white_halo > 0 else None, halo_pad=white_halo,
            )

    def add_pointer(
        self,
        p0: tuple[float, float],
        p1: tuple[float, float],
        p2: tuple[float, float],
        color: tuple[int, int, int] = (72, 85, 102),
        width: float = 4.2,
    ) -> None:
        pts = bezier_pts(p0, p1, p2, steps=60)
        arr, cum = resample_by_arclength(pts, step=2.0)
        if len(arr) < 4:
            return
        col_rgba = (*color, 255)
        _draw_smooth_stroke(self.draw, arr[:-3], width / 2.0, col_rgba, ss=self.ss, round_caps=True)
        ang = math.atan2(arr[-1, 1] - arr[-5, 1], arr[-1, 0] - arr[-5, 0])
        _draw_sleek_arrowhead(self.draw, (float(arr[-1, 0]), float(arr[-1, 1])), ang, 18.0, 9.0, col_rgba, ss=self.ss)

    def composite_onto(self, canvas: Image.Image) -> None:
        down = self.img.resize((self.w, self.h), Image.Resampling.LANCZOS)
        canvas.alpha_composite(down)


# ====================================================================
# 通用 UI 绘制原语
# ====================================================================

def draw_rounded(
    canvas: Image.Image,
    box: tuple[int, int, int, int],
    radius: int,
    fill: tuple[int, int, int, int],
    outline: tuple[int, int, int, int] | None = None,
    outline_w: int = 2,
    shadow: bool = True,
    shadow_alpha: int = 22,
    shadow_offset: tuple[int, int] = (4, 6),
) -> None:
    ov = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    x0, y0, x1, y1 = box
    if shadow:
        ox, oy = shadow_offset
        od.rounded_rectangle((x0 + ox, y0 + oy, x1 + ox, y1 + oy), radius=radius, fill=(26, 42, 64, shadow_alpha))
    od.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=outline_w if outline else 0)
    canvas.alpha_composite(ov)


def draw_pill(
    canvas: Image.Image,
    x: int,
    y: int,
    text: str,
    bg_rgb: tuple[int, int, int],
    fg_rgb: tuple[int, int, int] = (255, 255, 255),
    font_size: int = 22,
    pad_x: int = 15,
    pad_y: int = 6,
    radius: int | None = None,
    border_rgb: tuple[int, int, int] | None = None,
    bold: bool = True,
    shadow: bool = False,
) -> tuple[int, int, int, int]:
    f = fw6(font_size) if bold else fw3(font_size)
    tmp = ImageDraw.Draw(canvas)
    tw, th = tsize(tmp, text, f)
    w, h = tw + pad_x * 2, th + pad_y * 2 + 2
    rad = (h // 2) if radius is None else radius
    box = (x, y, x + w, y + h)
    draw_rounded(
        canvas, box, radius=rad,
        fill=(*bg_rgb, 255),
        outline=(*border_rgb, 255) if border_rgb else None,
        outline_w=2 if border_rgb else 0,
        shadow=shadow, shadow_alpha=18, shadow_offset=(3, 4),
    )
    d = ImageDraw.Draw(canvas)
    tb = d.textbbox((0, 0), text, font=f)
    d.text((x + pad_x, y + (h - th) // 2 - tb[1]), text, font=f, fill=fg_rgb)
    return box


def draw_punch_word(
    canvas: Image.Image,
    x: int,
    y: int,
    text: str,
    font_size: int = 36,
    bg_rgb: tuple[int, int, int] = (42, 74, 98),
    fg_rgb: tuple[int, int, int] = (255, 255, 255),
    pad_x: int = 18,
    pad_y: int = 8,
    radius: int = 12,
) -> tuple[int, int, int, int]:
    return draw_pill(
        canvas, x, y, text, bg_rgb=bg_rgb, fg_rgb=fg_rgb,
        font_size=font_size, pad_x=pad_x, pad_y=pad_y, radius=radius, bold=True, shadow=True,
    )


def draw_micro_chip(
    canvas: Image.Image,
    x: int,
    y: int,
    text: str,
    bg_rgba: tuple[int, int, int, int] = (242, 246, 250, 255),
    fg_rgb: tuple[int, int, int] = (52, 68, 86),
    border_rgba: tuple[int, int, int, int] | None = (196, 210, 224, 255),
    font_size: int = 22,
    bold: bool = False,
) -> tuple[int, int, int, int]:
    return draw_pill(
        canvas, x, y, text, bg_rgb=bg_rgba[:3], fg_rgb=fg_rgb,
        font_size=font_size, pad_x=13, pad_y=7, radius=None,
        border_rgb=border_rgba[:3] if border_rgba else None, bold=bold, shadow=False,
    )


def draw_brush_banner(
    canvas: Image.Image,
    x: int,
    y: int,
    text: str,
    bg_rgb: tuple[int, int, int],
    font_size: int = 34,
) -> tuple[int, int, int, int]:
    return draw_pill(
        canvas, x, y, text, bg_rgb=bg_rgb, fg_rgb=(255, 255, 255),
        font_size=font_size, pad_x=24, pad_y=10, radius=14, bold=True, shadow=True,
    )


def draw_time_tag(canvas: Image.Image, x: int, y: int, text: str, font_size: int = 31) -> tuple[int, int, int, int]:
    return draw_pill(
        canvas, x, y, text, bg_rgb=(245, 200, 74), fg_rgb=(54, 38, 8),
        font_size=font_size, pad_x=20, pad_y=9, radius=18, bold=True, shadow=True,
    )


def draw_badge_icon_circle(canvas: Image.Image, cx: int, cy: int, kind: str, r: int = 20) -> None:
    ss = 2
    sz = (r + 8) * 2 * ss
    im = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    od = ImageDraw.Draw(im)
    c = sz // 2
    R = r * ss

    if kind == "care":
        od.ellipse((c - R, c - R, c + R, c + R), fill=(*COL_MED, 255), outline=(255, 255, 255, 255), width=3 * ss)
        k = int(R * 0.46)
        od.line([(c - k, c), (c + k, c)], fill=(255, 255, 255, 255), width=5 * ss)
        od.line([(c, c - k), (c, c + k)], fill=(255, 255, 255, 255), width=5 * ss)
    elif kind == "patient":
        od.ellipse((c - R, c - R, c + R, c + R), fill=(*COL_PAT, 255), outline=(255, 255, 255, 255), width=3 * ss)
        er = int(R * 0.12)
        od.ellipse((c - int(R * 0.34) - er, c - int(R * 0.18) - er, c - int(R * 0.34) + er, c - int(R * 0.18) + er), fill=(255, 255, 255, 255))
        od.ellipse((c + int(R * 0.34) - er, c - int(R * 0.18) - er, c + int(R * 0.34) + er, c - int(R * 0.18) + er), fill=(255, 255, 255, 255))
        od.arc((c - int(R * 0.42), c - int(R * 0.15), c + int(R * 0.42), c + int(R * 0.48)), start=15, end=165, fill=(255, 255, 255, 255), width=4 * ss)
    elif kind == "heart":
        od.ellipse((c - R, c - R, c + R, c + R), fill=(*COL_FAM, 255), outline=(255, 255, 255, 255), width=3 * ss)
        hr = int(R * 0.46)
        od.ellipse((c - hr, c - hr + 2, c + 2, c + 4), fill=(255, 248, 236, 255))
        od.ellipse((c - 2, c - hr + 2, c + hr, c + 4), fill=(255, 248, 236, 255))
        od.polygon([(c - hr, c), (c + hr, c), (c, c + hr + 4)], fill=(255, 248, 236, 255))
    elif kind == "check":
        od.ellipse((c - R, c - R, c + R, c + R), fill=(36, 146, 122, 255), outline=(255, 255, 255, 255), width=3 * ss)
        od.line([(c - int(R * 0.44), c + 2), (c - int(R * 0.10), c + int(R * 0.36)), (c + int(R * 0.48), c - int(R * 0.32))], fill=(255, 255, 255, 255), width=5 * ss, joint="curve")
    elif kind == "idea":
        pts = []
        for i in range(10):
            ang = -math.pi / 2 + i * math.pi / 5
            rad = (R + 3 * ss) if i % 2 == 0 else (R * 0.48)
            pts.append((c + math.cos(ang) * rad, c + math.sin(ang) * rad))
        od.polygon(pts, fill=(246, 186, 46, 255), outline=(255, 255, 255, 255))

    down = im.resize((sz // ss, sz // ss), Image.Resampling.LANCZOS)
    canvas.alpha_composite(down, dest=(cx - down.width // 2, cy - down.height // 2))


def draw_mood_face(canvas: Image.Image, cx: int, cy: int, mood: str, r: int = 17) -> None:
    ss = 2
    sz = (r + 8) * 2 * ss
    im = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    od = ImageDraw.Draw(im)
    c = sz // 2
    R = r * ss

    palettes = {
        "worried":   ((244, 198, 134, 255), (146, 86, 28, 255)),
        "calm":      ((248, 218, 120, 255), (118, 76, 16, 255)),
        "reassured": ((166, 224, 206, 255), (26, 98, 82, 255)),
        "happy":     ((126, 212, 184, 255), (20, 86, 68, 255)),
    }
    fill_c, ink = palettes.get(mood, palettes["calm"])
    od.ellipse((c - R, c - R, c + R, c + R), fill=fill_c, outline=(255, 255, 255, 255), width=3 * ss)
    od.ellipse((c - R, c - R, c + R, c + R), outline=ink, width=2 * ss)

    ex = int(R * 0.34)
    ey = c - int(R * 0.16)
    er = max(3, int(R * 0.11))

    if mood == "worried":
        od.ellipse((c - ex - er, ey - er, c - ex + er, ey + er), fill=ink)
        od.ellipse((c + ex - er, ey - er, c + ex + er, ey + er), fill=ink)
        od.line([(c - ex - er * 2, ey - er * 2), (c - ex + er, ey - er * 3)], fill=ink, width=3 * ss)
        od.line([(c + ex - er, ey - er * 3), (c + ex + er * 2, ey - er * 2)], fill=ink, width=3 * ss)
        od.arc((c - int(R * 0.32), c + int(R * 0.18), c + int(R * 0.32), c + int(R * 0.62)), start=205, end=335, fill=ink, width=3 * ss)
    elif mood == "calm":
        od.ellipse((c - ex - er, ey - er, c - ex + er, ey + er), fill=ink)
        od.ellipse((c + ex - er, ey - er, c + ex + er, ey + er), fill=ink)
        od.arc((c - int(R * 0.36), c - int(R * 0.10), c + int(R * 0.36), c + int(R * 0.44)), start=20, end=160, fill=ink, width=3 * ss)
    elif mood == "reassured":
        od.arc((c - ex - er * 2, ey - er, c - ex + er * 2, ey + er * 2), start=200, end=340, fill=ink, width=3 * ss)
        od.arc((c + ex - er * 2, ey - er, c + ex + er * 2, ey + er * 2), start=200, end=340, fill=ink, width=3 * ss)
        od.arc((c - int(R * 0.40), c - int(R * 0.08), c + int(R * 0.40), c + int(R * 0.46)), start=15, end=165, fill=ink, width=3 * ss)
    elif mood == "happy":
        od.arc((c - ex - er * 2, ey - er, c - ex + er * 2, ey + er * 2), start=200, end=340, fill=ink, width=3 * ss)
        od.arc((c + ex - er * 2, ey - er, c + ex + er * 2, ey + er * 2), start=200, end=340, fill=ink, width=3 * ss)
        cr = int(R * 0.16)
        od.ellipse((c - int(R * 0.56) - cr, c + int(R * 0.06) - cr // 2, c - int(R * 0.56) + cr, c + int(R * 0.06) + cr // 2), fill=(242, 152, 136, 170))
        od.ellipse((c + int(R * 0.56) - cr, c + int(R * 0.06) - cr // 2, c + int(R * 0.56) + cr, c + int(R * 0.06) + cr // 2), fill=(242, 152, 136, 170))
        od.chord((c - int(R * 0.40), c - int(R * 0.06), c + int(R * 0.40), c + int(R * 0.52)), start=0, end=180, fill=(255, 255, 255, 255), outline=ink, width=3 * ss)

    down = im.resize((sz // ss, sz // ss), Image.Resampling.LANCZOS)
    canvas.alpha_composite(down, dest=(cx - down.width // 2, cy - down.height // 2))


def draw_mood_chip(
    canvas: Image.Image,
    x: int,
    y: int,
    mood: str,
    text: str,
    font_size: int = 19,
) -> tuple[int, int, int, int]:
    f = fw6(font_size)
    tmp = ImageDraw.Draw(canvas)
    tw, th = tsize(tmp, text, f)
    h = max(42, th + 16)
    w = 48 + tw + 15
    box = (x, y, x + w, y + h)
    draw_rounded(canvas, box, radius=h // 2, fill=(236, 249, 244, 255), outline=(160, 212, 194, 255), outline_w=2, shadow=False)
    draw_mood_face(canvas, x + 22, y + h // 2, mood, r=14)
    d = ImageDraw.Draw(canvas)
    tb = d.textbbox((0, 0), text, font=f)
    d.text((x + 44, y + (h - th) // 2 - tb[1]), text, font=f, fill=(30, 92, 78))
    return box


def draw_washi_tape(canvas: Image.Image, cx: int, cy: int, w: int = 72, h: int = 18, angle: float = -6.0, color=(248, 212, 120, 200)) -> None:
    pad = 36
    im = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    od = ImageDraw.Draw(im)
    od.rounded_rectangle((pad, pad, pad + w, pad + h), radius=4, fill=color, outline=(218, 178, 86, 160), width=1)
    rot = im.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    canvas.alpha_composite(rot, dest=(cx - rot.width // 2, cy - rot.height // 2))


def draw_stylized_qr(canvas: Image.Image, x: int, y: int, size: int = 96) -> None:
    draw_rounded(canvas, (x, y, x + size, y + size), radius=10, fill=(255, 255, 255, 255), outline=(172, 164, 210, 255), outline_w=2, shadow=False)
    d = ImageDraw.Draw(canvas)
    pad = 9
    n = 17
    cell = (size - pad * 2) / n
    ink = (52, 46, 86)

    def fill_cell(r: int, c: int, col=ink):
        x0 = x + pad + c * cell
        y0 = y + pad + r * cell
        d.rectangle((x0 + 0.4, y0 + 0.4, x0 + cell - 0.4, y0 + cell - 0.4), fill=col)

    for br, bc in ((0, 0), (0, n - 7), (n - 7, 0)):
        for r in range(7):
            for c in range(7):
                if r in (0, 6) or c in (0, 6) or (2 <= r <= 4 and 2 <= c <= 4):
                    fill_cell(br + r, bc + c)

    rng = np.random.default_rng(20261012)
    for r in range(n):
        for c in range(n):
            in_finder = (r < 8 and c < 8) or (r < 8 and c >= n - 8) or (r >= n - 8 and c < 8)
            in_center = (6 <= r <= 10 and 6 <= c <= 10)
            if not in_finder and not in_center and rng.random() < 0.48:
                fill_cell(r, c)

    cx, cy = x + size // 2, y + size // 2
    d.rounded_rectangle((cx - 12, cy - 12, cx + 12, cy + 12), radius=5, fill=(*COL_WEB, 255), outline=(255, 255, 255, 255), width=2)
    hr = 5
    d.ellipse((cx - hr, cy - hr + 1, cx + 1, cy + 2), fill=(255, 255, 255))
    d.ellipse((cx - 1, cy - hr + 1, cx + hr, cy + 2), fill=(255, 255, 255))
    d.polygon([(cx - hr, cy), (cx + hr, cy), (cx, cy + hr + 2)], fill=(255, 255, 255))


def draw_organic_blob(
    canvas: Image.Image,
    cx: int,
    cy: int,
    rx: int,
    ry: int,
    fill_rgba: tuple[int, int, int, int],
    lines: list[tuple[str, int, tuple[int, int, int], bool]],
    border_rgba: tuple[int, int, int, int] | None = None,
) -> None:
    ov = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    od.ellipse((cx - rx + 4, cy - ry + 6, cx + rx + 4, cy + ry + 6), fill=(24, 38, 56, 22))
    od.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=fill_rgba, outline=border_rgba, width=4 if border_rgba else 0)
    canvas.alpha_composite(ov)
    d = ImageDraw.Draw(canvas)
    hs = []
    for txt, sz, col, is_b in lines:
        f = fw6(sz) if is_b else fw3(sz)
        _, h = tsize(d, txt, f)
        hs.append(h)
    total_h = sum(hs) + 8 * (len(lines) - 1)
    y_cur = cy - total_h // 2
    for (txt, sz, col, is_b), lh in zip(lines, hs):
        f = fw6(sz) if is_b else fw3(sz)
        w, _ = tsize(d, txt, f)
        b = d.textbbox((0, 0), txt, font=f)
        d.text((cx - w // 2, y_cur - b[1]), txt, font=f, fill=col)
        y_cur += lh + 8


def draw_thought_cloud(
    canvas: Image.Image,
    cx: int,
    cy: int,
    w: int,
    h: int,
    lines: list[str],
    fill_rgba: tuple[int, int, int, int] = (236, 246, 254, 255),
    stroke_rgba: tuple[int, int, int, int] = (120, 170, 212, 255),
    text_rgb: tuple[int, int, int] = (32, 70, 106),
    font_size: int = 23,
) -> None:
    x0, y0, x1, y1 = cx - w // 2, cy - h // 2, cx + w // 2, cy + h // 2
    draw_rounded(canvas, (x0, y0, x1, y1), radius=h // 2, fill=fill_rgba, outline=stroke_rgba, outline_w=3, shadow=True, shadow_alpha=14, shadow_offset=(2, 4))
    d = ImageDraw.Draw(canvas)
    f = fw6(font_size)
    lh = font_size + 11
    start_y = cy - (lh * len(lines)) // 2 + 2
    for ln in lines:
        tw, _ = tsize(d, ln, f)
        b = d.textbbox((0, 0), ln, font=f)
        d.text((cx - tw // 2, start_y - b[1]), ln, font=f, fill=text_rgb)
        start_y += lh


def draw_free_note(
    canvas: Image.Image,
    x: int,
    y: int,
    lines: list[tuple[str, int, tuple[int, int, int], bool]],
    align: str = "left",
    line_gap: int = 8,
) -> None:
    d = ImageDraw.Draw(canvas)
    cur_y = y
    for txt, sz, col, is_b in lines:
        f = fw6(sz) if is_b else fw3(sz)
        tw, th = tsize(d, txt, f)
        b = d.textbbox((0, 0), txt, font=f)
        tx = x if align == "left" else (x - tw // 2 if align == "center" else x - tw)
        d.text((tx, cur_y - b[1]), txt, font=f, fill=col)
        cur_y += th + line_gap


def draw_vertical_dashed_divider(canvas: Image.Image, x: int, y0: int, y1: int, color=(216, 178, 134, 200)) -> None:
    ov = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    y = y0
    while y < y1:
        od.line([(x, y), (x, min(y + 18, y1))], fill=color, width=3)
        y += 32
    canvas.alpha_composite(ov)


# ====================================================================
# 医护鼓励手绘贴纸裁切 + 2× 超采样手写小便签/微标引擎（严格零遮挡叠加层）
# ====================================================================

def extract_3x3_sticker(
    sheet_path: Path,
    row: int,
    col: int,
    max_w: int = 112,
    max_h: int = 112,
    tol: int = 34,
    ribbon_text: str | None = None,
    die_cut_border: int = 4,
) -> Image.Image:
    """从 3×3 纯白底医护鼓励贴纸图册中按零像素分界线精准裁切单个贴纸，加实体贴纸模切白边与轻柔阴影。"""
    full = Image.open(sheet_path).convert("RGB")
    xs = [0, 360, 670, full.width]
    ys = [0, 378, 677, full.height]
    crop = np.array(full.crop((xs[col], ys[row], xs[col + 1], ys[row + 1])))
    h, w, _ = crop.shape
    bg = np.array([255, 255, 255], dtype=np.int16)
    diff = np.abs(crop.astype(np.int16) - bg).sum(axis=2)

    visited = np.zeros((h, w), dtype=bool)
    is_bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if diff[y, x] <= tol and not visited[y, x]:
                visited[y, x] = True
                is_bg[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if diff[y, x] <= tol and not visited[y, x]:
                visited[y, x] = True
                is_bg[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if diff[ny, nx] <= tol:
                    visited[ny, nx] = True
                    is_bg[ny, nx] = True
                    q.append((ny, nx))

    alpha = np.where(is_bg, 0, 255).astype(np.uint8)
    rgba = Image.fromarray(crop, mode="RGB").convert("RGBA")
    rgba.putalpha(Image.fromarray(alpha, mode="L"))
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)

    # 若指定丝带手写鼓励词（如护士帽爱心贴纸上的“加油!”或“奥利给!”），在原高清分辨率上居中写字后再缩图
    if ribbon_text:
        rw, rh = rgba.size
        d = ImageDraw.Draw(rgba)
        sz = 28 if len(ribbon_text) >= 4 else 32
        f = fhand(sz, bold=True)
        tb = d.textbbox((0, 0), ribbon_text, font=f)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        tx = int(rw * 0.485 - tw / 2 - tb[0])
        ty = int(rh * 0.790 - th / 2 - tb[1])
        d.text((tx, ty), ribbon_text, font=f, fill=(168, 44, 42, 255))

    pad_px = (die_cut_border + 5) if die_cut_border > 0 else 0
    inner_w = max(16, max_w - pad_px * 2)
    inner_h = max(16, max_h - pad_px * 2)
    scale = min(inner_w / rgba.width, inner_h / rgba.height)
    new_w = max(1, int(round(rgba.width * scale)))
    new_h = max(1, int(round(rgba.height * scale)))
    out = rgba.resize((new_w, new_h), Image.Resampling.LANCZOS)
    r, g, b, a = out.split()
    rgb_sharp = Image.merge("RGB", (r, g, b)).filter(ImageFilter.UnsharpMask(radius=0.7, percent=95, threshold=2))
    out = rgb_sharp.convert("RGBA")
    out.putalpha(a)

    if die_cut_border > 0:
        # 添加真实物理贴纸的纯白模切描边 + 轻柔投影，让贴纸在米白画纸上格外显眼生动！
        pw, ph = new_w + pad_px * 2, new_h + pad_px * 2
        padded = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
        padded.paste(out, (pad_px, pad_px))
        pa = padded.split()[3]
        k = die_cut_border * 2 + 1
        dilated = pa.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.GaussianBlur(0.8))
        # 投影层
        sh_mask = dilated.filter(ImageFilter.GaussianBlur(2.4))
        sh_arr = np.array(sh_mask, dtype=np.float32) * 0.24
        sh_layer = Image.new("RGBA", (pw, ph), (36, 48, 66, 0))
        sh_layer.putalpha(Image.fromarray(np.clip(sh_arr, 0, 255).astype(np.uint8)))
        # 纯白模切底衬
        white_layer = Image.new("RGBA", (pw, ph), (255, 255, 255, 0))
        white_layer.putalpha(dilated)
        # 合成：阴影 → 纯白模切边 → 清晰彩绘贴纸本体
        res = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
        res.alpha_composite(sh_layer, dest=(2, 3))
        res.alpha_composite(white_layer)
        res.alpha_composite(padded)
        return res
    return out


def draw_nurse_sticky_note(
    canvas: Image.Image,
    cx: int,
    cy: int,
    w: int,
    h: int,
    lines: list[str],
    sign: str | None = None,
    bg_rgb: tuple[int, int, int] = (255, 250, 224),
    border_rgb: tuple[int, int, int] = (232, 206, 134),
    text_rgb: tuple[int, int, int] = (104, 68, 22),
    sign_rgb: tuple[int, int, int] | None = None,
    tape_rgba: tuple[int, int, int, int] | None = (176, 222, 198, 215),
    angle: float = 0.0,
    font_size: int = 20,
    radius: int = 14,
    sparkles: bool = False,
) -> None:
    """2× 超采样绘制带轻柔阴影、可选纸胶带与自然微倾的护士暖心手写小便签。"""
    ss = 2
    pad = 28 * ss
    W, H = w * ss, h * ss
    im = Image.new("RGBA", (W + pad * 2, H + pad * 2), (0, 0, 0, 0))
    od = ImageDraw.Draw(im)

    x0, y0, x1, y1 = pad, pad, pad + W, pad + H
    # 柔和纸张投影
    od.rounded_rectangle((x0 + 3 * ss, y0 + 5 * ss, x1 + 3 * ss, y1 + 5 * ss), radius=radius * ss, fill=(38, 48, 62, 24))
    # 便签本体
    od.rounded_rectangle((x0, y0, x1, y1), radius=radius * ss, fill=(*bg_rgb, 252), outline=(*border_rgb, 255), width=2 * ss)

    # 顶部小纸胶带
    if tape_rgba is not None:
        tw_t, th_t = min(int(W * 0.24), 56 * ss), 13 * ss
        tx0 = (x0 + x1) // 2 - tw_t // 2
        ty0 = y0 - th_t // 2
        od.rounded_rectangle((tx0, ty0, tx0 + tw_t, ty0 + th_t), radius=3 * ss, fill=tape_rgba, outline=(255, 255, 255, 140), width=1 * ss)

    # 可选暖橙手绘小光束（呼应手绘病房图点缀）
    if sparkles:
        scol = (236, 144, 64, 235)
        rx_s, ry_s = x1 - 4 * ss, y0 + 6 * ss
        od.line([(rx_s + 4 * ss, ry_s - 8 * ss), (rx_s + 12 * ss, ry_s - 14 * ss)], fill=scol, width=2 * ss)
        od.line([(rx_s + 8 * ss, ry_s), (rx_s + 17 * ss, ry_s - 2 * ss)], fill=scol, width=2 * ss)
        od.line([(rx_s + 6 * ss, ry_s + 8 * ss), (rx_s + 14 * ss, ry_s + 12 * ss)], fill=scol, width=2 * ss)

    # 手写正文 + 可选右下角小落款
    f_body = fhand(font_size * ss, bold=True)
    f_sign = fhand(max(15, font_size - 3) * ss, bold=False)
    line_hs = []
    for ln in lines:
        b = od.textbbox((0, 0), ln, font=f_body)
        line_hs.append(b[3] - b[1])
    gap = 6 * ss
    sign_h = 0
    if sign:
        bs = od.textbbox((0, 0), sign, font=f_sign)
        sign_h = (bs[3] - bs[1]) + 5 * ss
    total_h = sum(line_hs) + gap * max(0, len(lines) - 1) + sign_h

    top_bias = (4 * ss) if tape_rgba is not None else 0
    cur_y = y0 + (H - total_h) // 2 + top_bias // 2
    for ln, lh in zip(lines, line_hs):
        b = od.textbbox((0, 0), ln, font=f_body)
        lw = b[2] - b[0]
        if len(lines) == 1 and not sign:
            lx = x0 + (W - lw) // 2 - b[0]
        else:
            lx = x0 + 16 * ss - b[0]
        od.text((lx, cur_y - b[1]), ln, font=f_body, fill=(*text_rgb, 255))
        cur_y += lh + gap

    if sign:
        bs = od.textbbox((0, 0), sign, font=f_sign)
        sw = bs[2] - bs[0]
        scol_use = sign_rgb if sign_rgb is not None else (
            min(255, text_rgb[0] + 24), min(255, text_rgb[1] + 24), min(255, text_rgb[2] + 24)
        )
        od.text((x1 - 16 * ss - sw - bs[0], cur_y - 1 * ss - bs[1]), sign, font=f_sign, fill=(*scol_use, 245))

    if abs(angle) > 0.05:
        im = im.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    down = im.resize((max(1, im.width // ss), max(1, im.height // ss)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(down, dest=(cx - down.width // 2, cy - down.height // 2))


def draw_sticker_burst_tag(
    canvas: Image.Image,
    cx: int,
    cy: int,
    lines: list[str],
    bg_rgb: tuple[int, int, int] = (255, 242, 232),
    fg_rgb: tuple[int, int, int] = (176, 62, 42),
    border_rgb: tuple[int, int, int] = (238, 178, 146),
    angle: float = 0.0,
    font_size: int = 19,
    sparkles: bool = True,
) -> None:
    """2× 超采样手写短鼓励微标（配手绘暖橙放射小光束），专用于紧凑空白处搭配小贴纸。"""
    ss = 2
    f = fhand(font_size * ss, bold=True)
    tmp = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    ws, hs = [], []
    for ln in lines:
        b = tmp.textbbox((0, 0), ln, font=f)
        ws.append(b[2] - b[0])
        hs.append(b[3] - b[1])
    gap = 4 * ss
    pw = max(ws) + 22 * ss
    ph = sum(hs) + gap * max(0, len(lines) - 1) + 14 * ss
    pad = 22 * ss
    im = Image.new("RGBA", (pw + pad * 2, ph + pad * 2), (0, 0, 0, 0))
    od = ImageDraw.Draw(im)
    x0, y0, x1, y1 = pad, pad, pad + pw, pad + ph
    od.rounded_rectangle((x0 + 2 * ss, y0 + 3 * ss, x1 + 2 * ss, y1 + 3 * ss), radius=min(14 * ss, ph // 2), fill=(36, 46, 58, 20))
    od.rounded_rectangle((x0, y0, x1, y1), radius=min(14 * ss, ph // 2), fill=(*bg_rgb, 252), outline=(*border_rgb, 255), width=2 * ss)

    cur_y = y0 + (ph - (sum(hs) + gap * max(0, len(lines) - 1))) // 2
    for ln, lw, lh in zip(lines, ws, hs):
        b = od.textbbox((0, 0), ln, font=f)
        od.text((x0 + (pw - lw) // 2 - b[0], cur_y - b[1]), ln, font=f, fill=(*fg_rgb, 255))
        cur_y += lh + gap

    if sparkles:
        scol = (238, 134, 54, 240)
        od.line([(x1 + 3 * ss, y0 + 4 * ss), (x1 + 11 * ss, y0 - 4 * ss)], fill=scol, width=2 * ss)
        od.line([(x1 + 5 * ss, y0 + 11 * ss), (x1 + 14 * ss, y0 + 10 * ss)], fill=scol, width=2 * ss)
        od.line([(x0 - 4 * ss, y0 + 5 * ss), (x0 - 12 * ss, y0 - 3 * ss)], fill=scol, width=2 * ss)

    if abs(angle) > 0.05:
        im = im.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    down = im.resize((max(1, im.width // ss), max(1, im.height // ss)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(down, dest=(cx - down.width // 2, cy - down.height // 2))


def draw_all_nurse_encouragement_overlays(canvas: Image.Image) -> None:
    """LAYER 11：全图精选保留 2 枚左右对称的醒目模切手绘鼓励贴纸，清爽克制、画龙点睛。"""
    sheet = HD_SCENES["nurse_stickers"]

    s_bunny_s1 = extract_3x3_sticker(sheet, 0, 1, max_w=156, max_h=156)
    s_heart_d3 = extract_3x3_sticker(sheet, 0, 0, max_w=146, max_h=138, ribbon_text="奥利给!")

    # 1. 左翼 · 阶段一（回环右侧宽阔空白）：举向日葵护士帽小兔 + 极简小便签
    draw_nurse_sticky_note(
        canvas, cx=980, cy=1650, w=206, h=108,
        lines=["憋气别硬忍，", "来院找我们！"],
        sign="— 小张护士",
        bg_rgb=(255, 242, 244), border_rgb=(236, 184, 192), text_rgb=(132, 54, 68),
        tape_rgba=(176, 222, 198, 215), angle=1.8, font_size=22, sparkles=False,
    )
    canvas.alpha_composite(s_bunny_s1, dest=(774, 1686))

    # 2. 右翼 · 阶段三（第 3 天女儿便签下方宽阔空白）：奥利给! 护士帽大爱心 + ICU 便签
    canvas.alpha_composite(s_heart_d3, dest=(4082, 1456))
    draw_nurse_sticky_note(
        canvas, cx=4432, cy=1524, w=344, h=104,
        lines=["让肺好好歇几天，", "醒来咱们接着聊！"],
        sign="— ICU 责任护士",
        bg_rgb=(238, 247, 255), border_rgb=(156, 198, 232), text_rgb=(32, 78, 122),
        tape_rgba=(250, 214, 134, 215), angle=1.3, font_size=22, sparkles=True,
    )


# ====================================================================
# 顶栏与左上角人物档案/三代家谱树
# ====================================================================

def draw_top_header(canvas: Image.Image) -> None:
    ov = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    poly = [(0, 0), (CW, 0), (CW, 138)]
    for wx in np.linspace(CW, 0, 200):
        t = wx / float(CW)
        wy = 168 - 28 * t + 13 * math.sin(t * math.pi * 2.5 - 0.3)
        poly.append((float(wx), float(wy)))
    od.polygon(poly, fill=(252, 230, 160, 255))
    canvas.alpha_composite(ov)

    d = ImageDraw.Draw(canvas)
    d.text((40, 34), "呼吸与危重症", font=fw6(74), fill=(176, 84, 18))
    d.text((506, 44), "患者全周期生命旅程地图", font=fw6(62), fill=(26, 42, 62))

    # 中右 4 格病程概览
    ov_box = (1608, 20, 2888, 132)
    draw_rounded(canvas, ov_box, radius=22, fill=(255, 252, 240, 255), outline=(228, 196, 114, 255), outline_w=2, shadow=False)
    stats = [
        ("总病程", "约 6 年", (46, 86, 112)),
        ("本次住院记录", "7 天每日一图", (184, 58, 52)),
        ("住院日期", "10.12–10.18", (52, 92, 128)),
        ("出院居家随访", "持续 3 周", (34, 132, 108)),
    ]
    col_w = (ov_box[2] - ov_box[0]) // 4
    d = ImageDraw.Draw(canvas)
    for idx, (k_txt, v_txt, v_col) in enumerate(stats):
        cx = ov_box[0] + idx * col_w + col_w // 2
        if idx > 0:
            lx = ov_box[0] + idx * col_w
            d.line([(lx, ov_box[1] + 22), (lx, ov_box[3] - 22)], fill=(234, 212, 152), width=2)
        fk, fv = fw3(21), fw6(32)
        kw, _ = tsize(d, k_txt, fk)
        vw, _ = tsize(d, v_txt, fv)
        bk = d.textbbox((0, 0), k_txt, font=fk)
        bv = d.textbbox((0, 0), v_txt, font=fv)
        d.text((cx - kw // 2, ov_box[1] + 18 - bk[1]), k_txt, font=fk, fill=(116, 92, 48))
        d.text((cx - vw // 2, ov_box[1] + 56 - bv[1]), v_txt, font=fv, fill=v_col)

    # 最右图例条
    draw_rounded(canvas, (2922, 20, 4684, 132), radius=22, fill=(255, 254, 248, 255), outline=(224, 198, 132, 255), outline_w=2, shadow=False)
    items = [
        (2984, "care", "医护守护", COL_MED),
        (3284, "patient", "患者感受", COL_PAT),
        (3584, "heart", "亲属祝福陪伴", COL_FAM),
        (3956, "idea", "照护贴士", (156, 98, 18)),
    ]
    for lx, kind, lbl, col in items:
        draw_badge_icon_circle(canvas, lx, 76, kind, r=19)
        d = ImageDraw.Draw(canvas)
        f = fw6(26)
        b = d.textbbox((0, 0), lbl, font=f)
        d.text((lx + 28, 76 - (b[3] - b[1]) // 2 - b[1]), lbl, font=f, fill=col)

    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((4266, 71, 4292, 81), radius=5, fill=(224, 122, 56))
    d.rounded_rectangle((4302, 71, 4328, 81), radius=5, fill=(224, 122, 56))
    d.polygon([(4348, 76), (4328, 65), (4332, 76), (4328, 87)], fill=(224, 122, 56))
    f_l = fw6(26)
    b_l = d.textbbox((0, 0), "换季防复发线", font=f_l)
    d.text((4364, 76 - (b_l[3] - b_l[1]) // 2 - b_l[1]), "换季防复发线", font=f_l, fill=(186, 88, 36))


def draw_top_left_profile_and_genogram_tree(canvas: Image.Image) -> None:
    box = (28, 192, 1086, 976)
    draw_rounded(canvas, box, radius=26, fill=(255, 255, 253, 255), outline=(66, 102, 124, 255), outline_w=6, shadow=True, shadow_alpha=24, shadow_offset=(4, 6))
    d = ImageDraw.Draw(canvas)

    # 顶栏：深青蓝标题 + 暖金床号胶囊（内收 2px 保证加粗外边框完整包裹无断口）
    d.rounded_rectangle((30, 194, 1084, 256), radius=24, fill=(56, 92, 114))
    d.rectangle((30, 228, 1084, 256), fill=(56, 92, 114))
    d.rounded_rectangle(box, radius=26, outline=(56, 92, 114), width=6)
    d.text((50, 204), "患者个人信息卡", font=fw6(36), fill=(255, 255, 255))
    draw_rounded(canvas, (740, 202, 1068, 246), radius=15, fill=(246, 204, 98, 255), shadow=False)
    d = ImageDraw.Draw(canvas)
    f_bed = fw6(25)
    bed_txt = "床号：监 8 床 → 12 床"
    bw, bh = tsize(d, bed_txt, f_bed)
    bb = d.textbbox((0, 0), bed_txt, font=f_bed)
    d.text((740 + (328 - bw) // 2, 202 + (44 - bh) // 2 - bb[1]), bed_txt, font=f_bed, fill=(72, 42, 8))

    # ================================================================
    # 第一区：顶部人物身份条（左圆形双环肖像 + 右侧严格对齐三行网格）
    # ================================================================
    walker_rgb = Image.open(HD_SCENES["walker"]).convert("RGB")
    ww, wh = walker_rgb.size
    cx_h, cy_h, hr = int(ww * 0.495), int(wh * 0.195), int(wh * 0.125)
    p_raw = walker_rgb.crop((cx_h - hr, cy_h - hr, cx_h + hr, cy_h + hr))
    p_arr = np.array(p_raw)
    white_bg_mask = np.abs(p_arr.astype(np.int16) - np.array([255, 255, 255])).sum(axis=2) <= 28
    p_arr[white_bg_mask] = [238, 245, 250]
    ps = 148
    p_img = Image.fromarray(p_arr, mode="RGB").resize((ps, ps), Image.Resampling.LANCZOS).filter(
        ImageFilter.UnsharpMask(radius=0.8, percent=95, threshold=2)
    )
    pmask = Image.new("L", (ps, ps), 0)
    ImageDraw.Draw(pmask).ellipse((2, 2, ps - 3, ps - 3), fill=255)
    canvas.paste(p_img.convert("RGBA"), (48, 276), pmask)
    d = ImageDraw.Draw(canvas)
    d.ellipse((44, 272, 52 + ps, 280 + ps), outline=(212, 226, 236), width=3)
    d.ellipse((48, 276, 48 + ps, 276 + ps), outline=(66, 102, 124), width=4)

    # 右侧 Row 1：大号姓名 + 性别年龄 / 住院号 / 醒目红底无过敏史标签，齐平铺满
    ix = 220
    d.text((ix, 274), "陈建国（化名）", font=fw6(37), fill=(22, 40, 62))
    name_end = ix + tsize(d, "陈建国（化名）", fw6(37))[0]
    p_sex = draw_pill(
        canvas, name_end + 18, 276, "男  68岁",
        bg_rgb=(234, 243, 250), fg_rgb=(42, 78, 110), border_rgb=(184, 206, 224),
        font_size=23, pad_x=15, pad_y=6, radius=14, bold=True,
    )
    p_id = draw_pill(
        canvas, p_sex[2] + 12, 276, "住院号 D40826",
        bg_rgb=(242, 244, 248), fg_rgb=(58, 72, 90), border_rgb=(204, 212, 222),
        font_size=23, pad_x=15, pad_y=6, radius=14, bold=True,
    )
    draw_pill(
        canvas, p_id[2] + 12, 276, "无药物过敏史",
        bg_rgb=(204, 52, 48), fg_rgb=(255, 255, 255),
        font_size=23, pad_x=16, pad_y=6, radius=14, bold=True, shadow=True,
    )

    # 右侧 Row 2：等宽三列信息条（主管医生 | 入院日期 | 吸烟史），浅蓝灰底条 + 柔和竖分隔线
    meta_box = (ix, 332, 1066, 378)
    draw_rounded(canvas, meta_box, radius=12, fill=(244, 248, 251, 255), outline=(212, 224, 234, 255), outline_w=2, shadow=False)
    d = ImageDraw.Draw(canvas)
    lbl_col = (94, 110, 126)
    val_col = (24, 42, 64)

    def kv_center(x: int, y: int, k: str, v: str, vcol=val_col, sz: int = 23) -> None:
        fk, fv = fw3(sz), fw6(sz)
        kw, _ = tsize(d, k, fk)
        bk = d.textbbox((0, 0), k, font=fk)
        bv = d.textbbox((0, 0), v, font=fv)
        d.text((x, y - bk[1]), k, font=fk, fill=lbl_col)
        d.text((x + kw, y - bv[1]), v, font=fv, fill=vcol)

    kv_center(ix + 18, 344, "主管医生：", "李明远", sz=23)
    d.line([(ix + 230, 342), (ix + 230, 368)], fill=(204, 218, 228), width=2)
    kv_center(ix + 252, 344, "入院日期：", "2026-10-12", vcol=COL_MED, sz=23)
    d.line([(ix + 540, 342), (ix + 540, 368)], fill=(204, 218, 228), width=2)
    kv_center(ix + 562, 344, "吸烟史：", "30年，已戒1年", vcol=(136, 72, 42), sz=23)

    # 右侧 Row 3：主诉高亮行
    p_cc = draw_pill(canvas, ix, 390, "主诉", bg_rgb=(56, 104, 130), fg_rgb=(255, 255, 255), font_size=22, pad_x=14, pad_y=4, radius=10)
    d = ImageDraw.Draw(canvas)
    d.text((p_cc[2] + 16, 393), "久咳气短 6 年，受凉后憋喘加重 3 天", font=fw6(27), fill=(26, 44, 66))

    # ================================================================
    # 第二区：临床核心规整卡片组（全宽临床诊断卡 + 左右严格对称双联分栏卡，零多余括号！）
    # ================================================================
    # 2.1 全宽临床诊断主卡（左对齐 48，右对齐 1066）
    diag_box = (48, 444, 1066, 544)
    draw_rounded(canvas, diag_box, radius=14, fill=(254, 246, 244, 255), outline=(232, 186, 178, 255), outline_w=2, shadow=False)
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((48, 444, 60, 544), radius=6, fill=(202, 58, 52))
    d.rectangle((54, 444, 60, 544), fill=(202, 58, 52))
    p_diag = draw_pill(canvas, 76, 456, "临床诊断", bg_rgb=(196, 56, 50), fg_rgb=(255, 255, 255), font_size=22, pad_x=14, pad_y=4, radius=10)
    d = ImageDraw.Draw(canvas)
    d.text((p_diag[2] + 16, 458), "1. 慢阻肺急性加重，伴肺部感染", font=fw6(27), fill=(154, 34, 34))
    d.text((78, 502), "2. Ⅱ型呼吸衰竭，二氧化碳潴留、通气功能下降", font=fw3(25), fill=(76, 54, 52))

    # 2.2 左右严格对称双联卡片（过往病史 | 主要检查）
    past_box = (48, 558, 546, 668)
    draw_rounded(canvas, past_box, radius=14, fill=(246, 249, 252, 255), outline=(204, 218, 230, 255), outline_w=2, shadow=False)
    p_past = draw_pill(canvas, 64, 569, "过往病史", bg_rgb=(76, 104, 126), fg_rgb=(255, 255, 255), font_size=20, pad_x=12, pad_y=3, radius=9)
    d = ImageDraw.Draw(canvas)
    d.text((p_past[2] + 12, 572), "高血压 8 年，规律服药控制稳定", font=fw6(23), fill=(38, 56, 76))
    d.text((66, 616), "冠心病 3 年，否认手术及外伤史", font=fw3(23), fill=(68, 84, 100))

    exam_box = (566, 558, 1066, 668)
    draw_rounded(canvas, exam_box, radius=14, fill=(241, 248, 246, 255), outline=(186, 218, 208, 255), outline_w=2, shadow=False)
    p_exam = draw_pill(canvas, 582, 569, "主要检查", bg_rgb=(42, 130, 110), fg_rgb=(255, 255, 255), font_size=20, pad_x=12, pad_y=3, radius=9)
    d = ImageDraw.Draw(canvas)
    d.text((p_exam[2] + 12, 572), "肺功能提示气流受限、气道偏窄", font=fw6(23), fill=(26, 92, 78))
    d.text((584, 616), "胸部 CT 见肺气肿表现，本次以感染为主", font=fw3(23), fill=(54, 84, 78))

    # ================================================================
    # 第三区：下方完整四代近亲「家谱树形图」（亲缘较近成员全覆盖，零交叉、零冗余文字！）
    # ================================================================
    d = ImageDraw.Draw(canvas)
    d.line([(48, 682), (1066, 682)], fill=(214, 222, 226), width=2)
    d.text((52, 692), "家谱树形图", font=fw6(25), fill=(52, 88, 110))

    ink = (46, 62, 80)
    teal = (38, 130, 112)
    amber = (208, 104, 48)
    slate = (118, 132, 146)
    muted = (164, 174, 184)

    def draw_sq(cx: int, cy: int, r: int, label: str, fill_c=(244, 246, 249), out_c=slate, txt_c=ink, sz: int = 19, bold: bool = False, deceased: bool = False, double: bool = False, sub: str | None = None, sub_c=slate) -> None:
        d.rectangle((cx - r, cy - r, cx + r, cy + r), fill=fill_c, outline=out_c, width=4 if double else 3)
        if double:
            d.rectangle((cx - r + 6, cy - r + 6, cx + r - 6, cy + r - 6), outline=out_c, width=2)
        if deceased:
            d.line([(cx - r + 4, cy - r + 4), (cx + r - 4, cy + r - 4)], fill=(212, 218, 224), width=2)
            d.line([(cx + r - 4, cy - r + 4), (cx - r + 4, cy + r - 4)], fill=(212, 218, 224), width=2)
        f = fw6(sz) if bold else fw3(sz)
        tw, th = tsize(d, label, f)
        tb = d.textbbox((0, 0), label, font=f)
        d.text((cx - tw // 2, cy - th // 2 - tb[1]), label, font=f, fill=txt_c)
        if sub:
            fs = fw6(16) if bold else fw3(16)
            sw, sh = tsize(d, sub, fs)
            sb = d.textbbox((0, 0), sub, font=fs)
            sy = cy + r + 4
            bg_sub = (246, 252, 249) if double else (255, 255, 253)
            d.rectangle((cx - sw // 2 - 4, sy - 1, cx + sw // 2 + 4, sy + sh + 2), fill=bg_sub)
            d.text((cx - sw // 2, sy - sb[1]), sub, font=fs, fill=sub_c)

    def draw_circ(cx: int, cy: int, r: int, label: str, fill_c=(250, 246, 242), out_c=slate, txt_c=ink, sz: int = 19, bold: bool = False, deceased: bool = False, sub: str | None = None, sub_c=slate, in_home: bool = False) -> None:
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
            fs = fw6(16) if bold else fw3(16)
            sw, sh = tsize(d, sub, fs)
            sb = d.textbbox((0, 0), sub, font=fs)
            sy = cy + r + 4
            bg_sub = (246, 252, 249) if in_home else (255, 255, 253)
            d.rectangle((cx - sw // 2 - 4, sy - 1, cx + sw // 2 + 4, sy + sh + 2), fill=bg_sub)
            d.text((cx - sw // 2, sy - sb[1]), sub, font=fs, fill=sub_c)

    # 坐标体系（全宽 100..1010，四代清晰分层，0 线交叉！）
    y1, y_bar, y2, y3, y4 = 716, 750, 798, 888, 944

    # 先画同住底框（包裹老陈 432、老伴 668 及下方年龄，不截断亲缘连接线！）
    d.rounded_rectangle((378, 760, 722, 852), radius=30, fill=(246, 252, 249), outline=(126, 174, 160), width=3)
    d.text((532, 765), "同住", font=fw6(18), fill=(58, 118, 102))

    # Gen1 左右父母连线
    d.line([(230, y1), (350, y1)], fill=muted, width=2)       # 父 — 母 (mid=290)
    d.line([(760, y1), (880, y1)], fill=muted, width=2)       # 岳父 — 岳母 (mid=820)
    # 老陈父母垂线 → 同辈横杆 (大哥 140 / 妹妹 276 / 老陈 432)
    d.line([(290, y1), (290, y_bar)], fill=slate, width=2)
    d.line([(140, y_bar), (432, y_bar)], fill=slate, width=2)
    for gx in (140, 276, 432):
        d.line([(gx, y_bar), (gx, y2)], fill=slate, width=2)
    # 老伴父母垂线 → 同辈横杆 (老伴 668 / 大姐 848 / 弟弟 972)
    d.line([(820, y1), (820, y_bar)], fill=slate, width=2)
    d.line([(668, y_bar), (972, y_bar)], fill=slate, width=2)
    for gx in (668, 848, 972):
        d.line([(gx, y_bar), (gx, y2)], fill=slate, width=2)

    # 老陈 ══ 老伴 紧密双横线
    d.line([(432, y2 - 4), (668, y2 - 4)], fill=teal, width=3)
    d.line([(432, y2 + 4), (668, y2 + 4)], fill=teal, width=3)

    # Gen2 → Gen3 垂线
    d.line([(140, y2 + 24), (140, y3 - 22)], fill=slate, width=2)       # 大哥 → 侄子
    d.line([(276, y2 + 24), (276, y3 - 22)], fill=slate, width=2)       # 妹妹 → 外甥
    d.line([(550, y2 + 4),  (550, y3 - 26)], fill=ink,   width=3)       # 老陈&老伴 → 女儿
    d.line([(550, y3),      (708, y3)],      fill=slate, width=3)       # 女儿 — 女婿 (mid=629)
    d.line([(848, y2 + 24), (848, y3 - 24)], fill=slate, width=2)       # 大姐 → 外甥女
    d.line([(972, y2 + 24), (972, y3 - 22)], fill=slate, width=2)       # 弟弟 → 侄女

    # Gen3 → Gen4 垂线（女儿&女婿 → 小宝）
    d.line([(629, y3), (629, y4 - 18)], fill=amber, width=3)

    # 绘制第 1 代（父母辈）
    draw_sq(230, y1, 21, "父", fill_c=(246, 248, 250), out_c=muted, txt_c=slate, sz=18, deceased=True)
    draw_circ(350, y1, 21, "母", fill_c=(248, 246, 244), out_c=muted, txt_c=slate, sz=18, deceased=True)
    draw_sq(760, y1, 21, "岳父", fill_c=(246, 248, 250), out_c=muted, txt_c=slate, sz=16, deceased=True)
    draw_circ(880, y1, 21, "岳母", fill_c=(252, 246, 238), out_c=slate, txt_c=ink, sz=16)

    # 绘制第 2 代（同辈）
    draw_sq(140, y2, 24, "大哥", sub="72岁")
    draw_circ(276, y2, 24, "妹妹", sub="63岁")
    draw_sq(432, y2, 28, "老陈", fill_c=(228, 239, 248), out_c=ink, txt_c=ink, sz=22, bold=True, double=True, sub="68岁", sub_c=(42, 74, 102))
    draw_circ(668, y2, 28, "老伴", fill_c=(252, 244, 232), out_c=ink, txt_c=ink, sz=22, bold=True, sub="65岁", sub_c=(128, 86, 46), in_home=True)
    draw_circ(848, y2, 24, "大姐", sub="68岁")
    draw_sq(972, y2, 24, "弟弟", sub="60岁")

    # 绘制第 3 代（子女与近亲晚辈）
    draw_sq(140, y3, 22, "侄子", sz=18)
    draw_sq(276, y3, 22, "外甥", sz=18)
    draw_circ(550, y3, 26, "女儿", fill_c=(252, 236, 228), out_c=amber, txt_c=(146, 56, 22), sz=21, bold=True, sub="38岁", sub_c=amber)
    draw_sq(708, y3, 24, "女婿", fill_c=(240, 242, 245), out_c=slate, txt_c=ink, sz=20)
    draw_circ(848, y3, 25, "外甥女", sz=14)
    draw_circ(972, y3, 22, "侄女", sz=18)

    # 绘制第 4 代（外孙小宝）
    draw_sq(629, y4, 18, "", fill_c=(255, 245, 214), out_c=amber, txt_c=ink, sz=16)
    d.text((654, y4 - 11), "小宝（8岁）", font=fw6(20), fill=(162, 86, 20))


# ====================================================================
# 主程序：组装全图画 7 日 L 形动线 + 中央第三阶段总结大卡 4K 成图
# ====================================================================

def main() -> None:
    # 1. 全套 19 组高清独立插画无损透明抠图 + 超清下采样
    cut_stairs  = extract_hd_whitebg_cutout(HD_SCENES["stairs"],  target_width=418, max_height=284, tol=34)
    cut_smoking = extract_hd_whitebg_cutout(HD_SCENES["dining"],  target_width=452, max_height=226, tol=34)
    cut_night   = extract_hd_whitebg_cutout(HD_SCENES["night"],   target_width=494, max_height=328, tol=34)
    cut_ct      = extract_hd_whitebg_cutout(HD_SCENES["ct"],      target_width=644, max_height=382, tol=34)
    cut_consult = extract_hd_whitebg_cutout(HD_SCENES["consult"], target_width=612, max_height=404, tol=34)

    # 阶段三 7 天逐日专属开放式透明白底插画（第 1–7 天全员独立插画！）
    cut_amb     = extract_hd_whitebg_cutout(HD_SCENES["amb"],     target_width=462, max_height=252, tol=34)
    cut_niv     = extract_hd_whitebg_cutout(HD_SCENES["niv"],     target_width=404, max_height=278, tol=34)
    cut_day3    = extract_hd_whitebg_cutout(HD_SCENES["day3"],    target_width=456, max_height=284, tol=34)
    cut_day4    = extract_hd_whitebg_cutout(HD_SCENES["day4"],    target_width=278, max_height=230, tol=34)
    cut_day5    = extract_hd_whitebg_cutout(HD_SCENES["day5"],    target_width=278, max_height=230, tol=34)
    cut_day6    = extract_hd_whitebg_cutout(HD_SCENES["day6"],    target_width=278, max_height=230, tol=34)
    cut_day7    = extract_hd_whitebg_cutout(HD_SCENES["day7"],    target_width=284, max_height=230, tol=34)

    cut_walker  = extract_hd_whitebg_cutout(HD_SCENES["walker"],  target_width=428, max_height=322, tol=34)
    cut_home    = extract_hd_whitebg_cutout(HD_SCENES["home"],    target_width=424, max_height=236, tol=34)
    cut_call    = extract_hd_whitebg_cutout(HD_SCENES["call"],    target_width=384, max_height=236, tol=34)
    cut_relapse = extract_hd_whitebg_cutout(HD_SCENES["relapse"], target_width=272, max_height=168, tol=34)

    icu_art = Image.open(HD_SCENES["icu"]).convert("RGB").resize((816, 544), Image.Resampling.LANCZOS).filter(
        ImageFilter.UnsharpMask(radius=0.8, percent=95, threshold=2)
    ).convert("RGBA")

    grandson_art = Image.open(HD_SCENES["grandson"]).convert("RGB").resize((366, 274), Image.Resampling.LANCZOS).filter(
        ImageFilter.UnsharpMask(radius=0.6, percent=80, threshold=2)
    ).convert("RGBA")

    # 4 枚家庭温情迷你小插画（小宝举风筝 / 老伴端小米粥 / 女儿托收音机 / 女婿挽袖洗滤网）
    stk_kite   = extract_quadrant_sticker(HD_SCENES["stickers"], 0, max_w=98, max_h=106)
    stk_soup   = extract_quadrant_sticker(HD_SCENES["stickers"], 1, max_w=98, max_h=106)
    stk_radio  = extract_quadrant_sticker(HD_SCENES["stickers"], 2, max_w=98, max_h=106)
    stk_filter = extract_quadrant_sticker(HD_SCENES["stickers"], 3, max_w=98, max_h=106)

    print("18 HD cutouts ready:", {
        "amb": cut_amb.size, "niv": cut_niv.size, "day3": cut_day3.size,
        "day4": cut_day4.size, "day5": cut_day5.size, "day6": cut_day6.size, "day7": cut_day7.size,
        "icu": icu_art.size, "grandson": grandson_art.size,
    })

    canvas = Image.new("RGBA", (CW, CH), (*PAPER, 255))
    routes = VectorRouteLayer(CW, CH, ss=2)

    # ================================================================
    # LAYER 0：中央视觉焦点「第三阶段总结」柔和浅蓝衬底
    # ================================================================
    draw_rounded(canvas, (1134, 716, 3574, 1340), radius=42, fill=(238, 244, 250, 255), outline=(212, 226, 238, 255), outline_w=2, shadow=False)

    # ================================================================
    # LAYER 1：顶栏 + 左上档案与三代家谱树 + 分列虚线（避让全部跨列箭头）
    # ================================================================
    draw_top_header(canvas)
    draw_top_left_profile_and_genogram_tree(canvas)

    draw_vertical_dashed_divider(canvas, 1110, 198, 434)
    draw_vertical_dashed_divider(canvas, 3610, 198, 430)
    draw_vertical_dashed_divider(canvas, 3610, 540, 1330)
    draw_vertical_dashed_divider(canvas, 3610, 1914, 2114)

    # ================================================================
    # LAYER 2：2× 超采样锐利矢量主路线（L 形 7 日连续河流，0 折返 · 0 压字 · 0 穿框！）
    # ================================================================

    # 2.1 左列阶段一内部（纵向压扁紧凑，为下方横贯双大贴士留出充裕空间！）
    routes.add_route(
        bezier_pts((396, 1344), (442, 1378), (492, 1396), (558, 1400)),
        color=(74, 136, 154), width=14.0, arrow_head=True, arrow_len=33.0, arrow_hw=17.0,
    )
    routes.add_route(
        bezier_pts((790, 1568), (794, 1592), (776, 1612), (746, 1626)),
        color=(216, 152, 42), width=13.5, arrow_head=True, arrow_len=32.0, arrow_hw=16.5,
    )
    routes.add_route(
        bezier_pts((224, 1656), (318, 1580), (646, 1580), (740, 1656)),
        color=(232, 174, 46), width=14.0, arrow_head=True, arrow_len=35.0, arrow_hw=18.0,
    )
    routes.add_route(
        bezier_pts((740, 1692), (646, 1766), (318, 1766), (224, 1692)),
        color=(136, 156, 176), width=13.0, arrow_head=True, arrow_len=33.0, arrow_hw=17.0,
    )
    routes.add_route(
        bezier_pts((426, 1760), (376, 1784), (324, 1802), (274, 1818)),
        color=(64, 114, 152), width=14.5, arrow_head=True, arrow_len=35.0, arrow_hw=18.0,
    )

    # 2.2 阶段一 → 阶段二跨列大蓝线（从紧致收高的阶段一右下自然上扬，完全避让底部横贯贴士！）
    stage1_to_2 = (
        bezier_pts((1034, 2064), (1100, 2064), (1110, 2008), (1110, 1880))
        + bezier_pts((1110, 1880), (1110, 1340), (1110, 820), (1110, 522))
        + bezier_pts((1110, 522), (1110, 480), (1118, 474), (1140, 474))
        + bezier_pts((1140, 474), (1148, 474), (1154, 474), (1162, 474))
    )
    routes.add_route(
        stage1_to_2, color=(66, 120, 168), width=18.0,
        arrow_head=True, arrow_len=42.0, arrow_hw=22.0, mid_chevrons=[0.28, 0.62],
    )

    # 2.3 阶段二内部：拍 CT/肺功能 → 医生画图解报告（居中对齐放大插画！）
    routes.add_route(
        bezier_pts((2244, 486), (2290, 486), (2336, 486), (2380, 486)),
        color=(62, 122, 174), width=17.5, arrow_head=True, arrow_len=40.0, arrow_hw=21.0,
    )

    # 2.4 阶段二 → 阶段三第 1 天（向左加长舒展衔接阶段二节点 5，加中段方向折线！）
    routes.add_route(
        bezier_pts((3356, 464), (3450, 464), (3546, 464), (3640, 464)),
        color=(212, 74, 66), width=18.5,
        arrow_head=True, arrow_len=40.0, arrow_hw=21.5, mid_chevrons=[0.46],
    )

    # 2.5 阶段三右列开放式插画串联：第 1 天 → 第 2 天 → 第 3 天
    routes.add_route(
        bezier_pts((3892, 622), (3892, 650), (3892, 676), (3892, 704)),
        color=(208, 64, 58), width=16.0, arrow_head=True, arrow_len=36.0, arrow_hw=19.0,
    )
    routes.add_route(
        bezier_pts((3892, 1022), (3892, 1052), (3892, 1080), (3892, 1110)),
        color=(202, 54, 52), width=16.0, arrow_head=True, arrow_len=36.0, arrow_hw=19.0,
    )

    # 2.6 第 3 天 → 第 4 天（微右错开分隔虚线、弯折上提并以笔直水平箭头正指第 4 天中段！）
    day3_to_day4 = (
        bezier_pts((3662, 1384), (3632, 1384), (3622, 1396), (3622, 1432))
        + bezier_pts((3622, 1432), (3622, 1474), (3622, 1506), (3622, 1522))
        + bezier_pts((3622, 1522), (3622, 1540), (3614, 1546), (3598, 1546))
        + bezier_pts((3598, 1546), (3590, 1546), (3582, 1546), (3574, 1546))
    )
    routes.add_route(
        day3_to_day4, color=(196, 52, 54), width=16.0,
        arrow_head=True, arrow_len=34.0, arrow_hw=18.5, mid_chevrons=[0.46],
    )

    # 2.7 中下排 4 天连续横箭（第 4 天 → 第 5 天 → 第 6 天 → 第 7 天，色温由暖红青蓝渐转康复翠绿！）
    routes.add_route(
        bezier_pts((2994, 1564), (2980, 1564), (2968, 1564), (2956, 1564)),
        color=(54, 114, 152), width=14.5, arrow_head=True, arrow_len=30.0, arrow_hw=16.5,
    )
    routes.add_route(
        bezier_pts((2370, 1564), (2358, 1564), (2346, 1564), (2334, 1564)),
        color=(44, 132, 140), width=14.5, arrow_head=True, arrow_len=30.0, arrow_hw=16.5,
    )
    routes.add_route(
        bezier_pts((1750, 1564), (1736, 1564), (1724, 1564), (1712, 1564)),
        color=(36, 144, 124), width=14.5, arrow_head=True, arrow_len=30.0, arrow_hw=16.5,
    )

    # 2.8 第 7 天左下出口 → 阶段四 拔管脱机康复（笔直向下无缝衔接！）
    routes.add_route(
        bezier_pts((1274, 1740), (1274, 1796), (1274, 1850), (1274, 1900)),
        color=(34, 152, 124), width=18.5, arrow_head=True, arrow_len=42.0, arrow_hw=22.0,
    )

    # 2.9 阶段四内部三幕串联：6 拔管康复 → 7 居家氧疗 → 8 出院一周电话随访（居中对齐放大插画！）
    routes.add_route(
        bezier_pts((1888, 2074), (1906, 2074), (1924, 2074), (1940, 2074)),
        color=(44, 160, 136), width=15.5, arrow_head=True, arrow_len=34.0, arrow_hw=18.0,
    )
    routes.add_route(
        bezier_pts((2742, 2074), (2760, 2074), (2778, 2074), (2794, 2074)),
        color=(42, 134, 146), width=15.5, arrow_head=True, arrow_len=34.0, arrow_hw=18.0,
    )

    # 2.10 阶段四双分岔：
    # 分岔 A：换季防复发虚线（绕最右侧纯净通道 x=4674，顶部水平左拐正指第 1 天急诊！）
    relapse_pts = (
        bezier_pts((3574, 1894), (3606, 1862), (3612, 1732), (3656, 1672))
        + bezier_pts((3656, 1672), (3960, 1672), (4360, 1672), (4628, 1672))
        + bezier_pts((4628, 1672), (4666, 1672), (4674, 1646), (4674, 1560))
        + bezier_pts((4674, 1560), (4674, 1120), (4674, 740), (4674, 412))
        + bezier_pts((4674, 412), (4674, 374), (4660, 366), (4610, 366))
        + bezier_pts((4610, 366), (4564, 366), (4520, 366), (4480, 366))
    )
    routes.add_route(
        relapse_pts, color=(224, 108, 48), width=14.5,
        dashed=True, dash_len=34.0, gap_len=21.0,
        arrow_head=True, arrow_len=40.0, arrow_hw=21.0,
    )

    # 分岔 B：阶段四电话随访 → 右下角「出院后 3 周居家续记」（顺畅积极收尾！）
    routes.add_route(
        bezier_pts((3574, 2064), (3598, 2064), (3620, 2064), (3642, 2064)),
        color=(36, 146, 122), width=17.5, arrow_head=True, arrow_len=38.0, arrow_hw=20.0,
    )

    # ================================================================
    # LAYER 3：阶段一（放大阶段主标题 45px + 标签 37px，宏观层级一眼清晰！）
    # ================================================================
    b1 = draw_brush_banner(canvas, 32, 986, "阶段一：就诊前", (56, 114, 132), font_size=45)
    draw_time_tag(canvas, b1[2] + 18, 991, "症状初现", font_size=37)

    canvas.alpha_composite(cut_stairs, dest=(32, 1070))
    draw_punch_word(canvas, 488, 1074, "爬楼气短", font_size=36, bg_rgb=(42, 74, 98), pad_x=17, pad_y=7, radius=11)
    routes.add_pointer((480, 1106), (444, 1124), (408, 1140), color=(46, 62, 82))
    draw_free_note(canvas, 490, 1142, [
        ("1 久咳气短初显", 32, (44, 88, 106), True),
        ("晨起连咳，爬两层楼便停下歇气", 26, (68, 82, 98), False),
    ], line_gap=9)
    draw_micro_chip(canvas, 490, 1232, "先当老烟嗓观察", bg_rgba=(236, 244, 238, 255), fg_rgb=(54, 92, 72), border_rgba=(182, 208, 190, 255), font_size=24)
    draw_micro_chip(canvas, 740, 1232, "不想让家人操心", bg_rgba=(236, 244, 238, 255), fg_rgb=(54, 92, 72), border_rgba=(182, 208, 190, 255), font_size=24)

    canvas.alpha_composite(cut_smoking, dest=(574, 1328))
    draw_punch_word(canvas, 38, 1392, "餐桌劝查", font_size=34, bg_rgb=(194, 102, 42), pad_x=16, pad_y=6, radius=11)
    d = ImageDraw.Draw(canvas)
    d.text((224, 1400), "2 家人餐桌劝查", font=fw6(31), fill=(156, 86, 20))
    routes.add_pointer((492, 1472), (526, 1474), (558, 1476), color=(194, 102, 42))
    draw_free_note(canvas, 38, 1464, [
        ("女儿饭桌上劝爸戒烟，抽空拍个肺片", 25, (86, 70, 56), False),
        ("老伴把烟盒收进抽屉，叮嘱平时别受凉", 25, (86, 70, 56), False),
    ], line_gap=12)

    draw_free_note(canvas, 482, 1632, [
        ("先按感冒调理", 35, (156, 92, 24), True),
        ("咳嗽反复后决定去医院详查", 25, (112, 84, 52), False),
    ], align="center", line_gap=7)
    draw_micro_chip(canvas, 36, 1714, "家人常劝早去查", bg_rgba=(255, 246, 236, 255), fg_rgb=(156, 82, 32), border_rgba=(236, 196, 162, 255), font_size=24, bold=True)

    canvas.alpha_composite(cut_night, dest=(30, 1862))
    draw_punch_word(canvas, 554, 1906, "夜间气促", font_size=36, bg_rgb=(42, 70, 112), pad_x=17, pad_y=7, radius=11)
    routes.add_pointer((546, 1940), (512, 1958), (478, 1974), color=(38, 62, 102))
    draw_free_note(canvas, 556, 1986, [
        ("3 夜间气促决定就医", 33, (42, 74, 118), True),
        ("夜间垫高枕坐起，老伴彻夜拍背", 27, (60, 74, 94), False),
        ("次日一早女儿驱车陪老陈挂号", 27, (60, 74, 94), False),
    ], line_gap=13)

    # ================================================================
    # LAYER 4：阶段二（放大阶段主标题 45px + 标签 37px；取消冗余贴士条，插画与正文舒展放大！）
    # ================================================================
    b2 = draw_brush_banner(canvas, 1146, 184, "阶段二：明确诊断与规范用药", (54, 104, 152), font_size=45)
    draw_time_tag(canvas, b2[2] + 18, 189, "查清病因", font_size=37)

    # 4 全面检查（放大插画与字号，垂直舒展居中！）
    canvas.alpha_composite(cut_ct, dest=(1146, 304))
    draw_punch_word(canvas, 1800, 326, "全面检查", font_size=38, bg_rgb=(46, 86, 122), pad_x=18, pad_y=8, radius=11)
    routes.add_pointer((1792, 362), (1764, 380), (1736, 398), color=(46, 86, 122))
    draw_free_note(canvas, 1802, 412, [
        ("4 肺部拍片、吹气查气道", 33, (52, 74, 98), True),
        ("查明肺泡偏大与气道偏窄", 28, (78, 92, 108), False),
        ("老伴全程陪候诊，心里更安稳", 28, (78, 92, 108), False),
    ], line_gap=14)

    # 5 医生画图解报告与护士教吸药（放大插画与字号，清爽饱满！）
    canvas.alpha_composite(cut_consult, dest=(2388, 278))
    draw_punch_word(canvas, 2876, 266, "医生画图解报告", font_size=37, bg_rgb=(36, 126, 106), pad_x=18, pad_y=8, radius=11)
    routes.add_pointer((2868, 304), (2848, 318), (2828, 332), color=(36, 126, 106))
    draw_free_note(canvas, 2878, 356, [
        ("5 确诊慢阻肺与规范吸药", 34, (30, 96, 84), True),
        ("医生对着肺图讲清病因和日常控制", 27, (64, 82, 96), False),
        ("护士手把手教老陈和女儿练会吸药", 27, (64, 82, 96), False),
        ("女儿在本上记好早晚吸药和复诊日", 27, (156, 88, 26), True),
    ], line_gap=15)

    # ================================================================
    # LAYER 5：★ 阶段三右列（放大阶段主标题 44px + 标签 36px！）
    # ================================================================
    b3 = draw_brush_banner(canvas, 3648, 184, "阶段三：急性加重与住院逐日记录", (184, 72, 62), font_size=44)
    draw_time_tag(canvas, b3[2] + 16, 189, "每天一图一记", font_size=36)

    # 【第 1 天  10月12日】
    canvas.alpha_composite(cut_amb, dest=(3648, 344))
    draw_pill(canvas, 4134, 274, "第 1 天  10月12日", bg_rgb=(194, 68, 58), font_size=26, pad_x=16, pad_y=6, radius=12)
    draw_punch_word(canvas, 4134, 334, "急诊吸氧稳呼吸", font_size=34, bg_rgb=(188, 62, 54), pad_x=16, pad_y=7, radius=11)
    routes.add_pointer((4126, 368), (4092, 384), (4058, 398), color=(188, 62, 54))
    draw_free_note(canvas, 4134, 404, [
        ("冬季受凉血氧骤降至 82%", 26, (150, 48, 42), True),
        ("120 送医绿色通道立即给氧", 25, (74, 62, 62), False),
        ("入住监 8 床，女儿赶到陪办", 25, (74, 62, 62), False),
    ], line_gap=9)
    draw_rounded(canvas, (4134, 526, 4634, 640), radius=16, fill=(238, 249, 245, 255), outline=(162, 210, 194, 255), outline_w=2, shadow=False)
    draw_mood_face(canvas, 4164, 554, "worried", r=15)
    d = ImageDraw.Draw(canvas)
    d.text((4188, 542), "发慌 →", font=fw6(22), fill=(154, 92, 32))
    draw_mood_face(canvas, 4282, 554, "calm", r=15)
    d.text((4306, 542), "吸上氧渐渐定神", font=fw6(22), fill=COL_PAT)
    d.text((4150, 588), "老陈：“喘不上气吓坏了，吸上氧缓过来”", font=fw3(21), fill=(38, 82, 70))

    # 【第 2 天  10月13日】
    canvas.alpha_composite(cut_niv, dest=(3676, 718))
    draw_pill(canvas, 4108, 696, "第 2 天  10月13日", bg_rgb=(194, 68, 58), font_size=26, pad_x=16, pad_y=6, radius=12)
    draw_punch_word(canvas, 4108, 756, "无创面罩省力气", font_size=34, bg_rgb=(184, 74, 52), pad_x=16, pad_y=7, radius=11)
    routes.add_pointer((4100, 792), (4066, 810), (4032, 828), color=(184, 74, 52))
    draw_free_note(canvas, 4108, 828, [
        ("戴无创呼吸机帮肺省力气", 26, (148, 56, 44), True),
        ("垫护鼻梁，约好竖拇指沟通", 25, (74, 62, 62), False),
        ("老伴守在床旁轻声安抚陪伴", 25, (74, 62, 62), False),
    ], line_gap=10)
    draw_mood_chip(canvas, 4088, 962, "calm", "老陈：面罩调好松紧舒服多了", font_size=23)

    # 【第 3 天  10月14日】
    canvas.alpha_composite(cut_day3, dest=(3684, 1118))
    draw_pill(canvas, 4070, 1094, "第 3 天  10月14日", bg_rgb=(194, 68, 58), font_size=26, pad_x=16, pad_y=6, radius=12)
    draw_punch_word(canvas, 4070, 1154, "画图沟通稳插管", font_size=34, bg_rgb=(176, 64, 56), pad_x=16, pad_y=7, radius=11)
    routes.add_pointer((4062, 1190), (4038, 1206), (4016, 1222), color=(176, 64, 56))
    draw_free_note(canvas, 4070, 1226, [
        ("废气排不畅，需让肺歇口气", 25, (148, 54, 46), True),
        ("医生画图讲清，平稳气管插管", 24, (74, 62, 62), False),
    ], line_gap=9)
    draw_rounded(canvas, (4070, 1308, 4634, 1444), radius=14, fill=(255, 247, 232, 255), outline=(236, 194, 134, 255), outline_w=2, shadow=False)
    draw_washi_tape(canvas, 4352, 1308, w=68, h=17, angle=3, color=(244, 186, 152, 210))
    draw_pill(canvas, 4086, 1318, "女儿鼓励便签", bg_rgb=COL_FAM, font_size=21, pad_x=11, pad_y=3)
    draw_wrapped_text(
        canvas, 4086, 1358,
        "“爸，家里和花销有我呢，您啥别操心，听大夫话养好咱回家！”",
        max_w=534, font_size=22, color=(112, 62, 22), line_gap=7,
    )
    draw_mood_chip(canvas, 3650, 1432, "calm", "老陈：大夫讲明白就不怕了", font_size=22)

    # ================================================================
    # LAYER 6：★ 中央视觉中心大卡 — 升格为【第三阶段总结：住院七日回顾】
    # ================================================================
    icu_card = (1152, 732, 3556, 1324)
    draw_rounded(
        canvas, icu_card, radius=36,
        fill=(255, 255, 255, 255), outline=(182, 204, 224, 255), outline_w=3,
        shadow=True, shadow_alpha=26, shadow_offset=(7, 10),
    )
    mask_icu = Image.new("L", icu_art.size, 0)
    ImageDraw.Draw(mask_icu).rounded_rectangle((0, 0, icu_art.size[0], icu_art.size[1]), radius=22, fill=255)
    canvas.paste(icu_art, (1178, 756), mask_icu)

    # 中段：第三阶段总结主标题 + 3 条住院七日三方总结条 + 住院 7 天情绪演变轨迹（删除冗余副标题，三方横条与情绪盒更舒展醒目！）
    mx, mw = 2026, 1084
    ps_box = draw_pill(canvas, mx, 762, "第三阶段总结  住院 7 天（10.12–10.18）", bg_rgb=(196, 86, 46), font_size=25, pad_x=15, pad_y=7, radius=12)
    d = ImageDraw.Draw(canvas)
    d.text((ps_box[2] + 16, 757), "住院七日守护与好转回顾", font=fw6(48), fill=(22, 40, 64))

    def draw_summary_bar(py: int, txt: str, bg_rgb: tuple[int, int, int], icon_kind: str) -> None:
        draw_rounded(canvas, (mx, py, mx + mw, py + 74), radius=37, fill=(*bg_rgb, 255), shadow=True, shadow_alpha=16, shadow_offset=(3, 4))
        draw_badge_icon_circle(canvas, mx + 38, py + 37, icon_kind, r=21)
        dd = ImageDraw.Draw(canvas)
        f = fw6(28)
        b = dd.textbbox((0, 0), txt, font=f)
        dd.text((mx + 74, py + (74 - (b[3] - b[1])) // 2 - b[1]), txt, font=f, fill=(255, 255, 255))

    draw_summary_bar(842,  "医护救治：急诊吸氧稳控 → 无创插管抗感染 → 炎症消退转 12 床", (52, 114, 156), "care")
    draw_summary_bar(932,  "老陈配合：写字板交流、靠枕听戏练呼吸，从发慌到一天天稳下来", (42, 142, 122), "check")
    draw_summary_bar(1022, "亲属陪伴：老伴女儿天天守着发语音，小宝画画，女婿洗好氧机滤网", (206, 122, 54), "heart")

    draw_rounded(canvas, (mx, 1118, mx + mw, 1300), radius=22, fill=(254, 245, 214, 255), outline=(228, 174, 62, 255), outline_w=2, shadow=False)
    d = ImageDraw.Draw(canvas)
    d.text((mx + 24, 1134), "老陈住院 7 天情绪变化总结（医护每日对话记录）", font=fw6(27), fill=(116, 62, 12))
    mood_nodes = [
        (mx + 140, "worried",   "第 1 天",   "发慌"),
        (mx + 408, "calm",      "第 2–3 天", "适应"),
        (mx + 676, "reassured", "第 4–6 天", "踏实"),
        (mx + 944, "happy",     "第 7 天",   "开心"),
    ]
    for i in range(len(mood_nodes) - 1):
        x1 = mood_nodes[i][0] + 28
        x2 = mood_nodes[i + 1][0] - 28
        d.line([(x1, 1212), (x2, 1212)], fill=(216, 166, 68), width=3)
        d.polygon([(x2, 1212), (x2 - 11, 1205), (x2 - 11, 1219)], fill=(216, 166, 68))
    for mmx, m_kind, dlbl, mlbl in mood_nodes:
        draw_mood_face(canvas, mmx, 1212, m_kind, r=23)
        d = ImageDraw.Draw(canvas)
        lbl = f"{dlbl} {mlbl}"
        lw, _ = tsize(d, lbl, fw6(25))
        d.text((mmx - lw // 2, 1252), lbl, font=fw6(25), fill=(104, 58, 16))

    # 右段：外孙放风筝蜡笔画 + 责任护士小结
    art_frame = (3140, 756, 3526, 1084)
    draw_rounded(canvas, art_frame, radius=16, fill=(255, 252, 245, 255), outline=(228, 194, 144, 255), outline_w=2, shadow=True, shadow_alpha=12, shadow_offset=(2, 3))
    mask_g = Image.new("L", grandson_art.size, 0)
    ImageDraw.Draw(mask_g).rounded_rectangle((0, 0, grandson_art.size[0], grandson_art.size[1]), radius=11, fill=255)
    canvas.paste(grandson_art, (3150, 766), mask_g)
    draw_washi_tape(canvas, 3230, 758, w=70, h=18, angle=-7, color=(176, 222, 198, 215))
    draw_washi_tape(canvas, 3440, 758, w=70, h=18, angle=6, color=(250, 214, 122, 215))
    draw_rounded(canvas, (3150, 1044, 3516, 1078), radius=7, fill=(254, 244, 214, 255), shadow=False)
    d = ImageDraw.Draw(canvas)
    d.text((3156, 1049), "10.15 小宝画：祝外公回家放风筝", font=fw6(21), fill=(146, 72, 16))

    draw_rounded(canvas, (3140, 1096, 3526, 1306), radius=16, fill=(238, 245, 252, 255), outline=(168, 198, 224, 255), outline_w=2, shadow=False)
    draw_badge_icon_circle(canvas, 3172, 1128, "care", r=18)
    d = ImageDraw.Draw(canvas)
    d.text((3198, 1114), "责任护士小结", font=fw6(27), fill=COL_MED)
    draw_wrapped_text(
        canvas, 3154, 1154,
        "“陈叔这七天很配合，从头两天戴面罩紧张，到写字板聊天、听戏练呼吸，一天比一天稳。转去12床继续加油，回家按签吸药！”",
        max_w=358, font_size=25, color=(38, 66, 94), line_gap=9,
    )

    # ================================================================
    # LAYER 7：★ 阶段三中下排 4 天（插画微收 8% 腾出右侧宽裕文本空间，正文直提至 23–25px！）
    # ================================================================

    bottom_days = [
        # (slot_x, day_lbl, date_lbl, punch_txt, accent_rgb, cutout_img, notes, fam_sticker, fam_role, fam_quote, mood_k, mood_txt, chip_x_offset)
        (
            3000, "第 4 天", "10月15日", "写字板交流", (52, 112, 156), cut_day4,
            [
                ("ICU 精细调参抗感染", 25, (34, 82, 118), True),
                ("护士备写字板逐字沟通", 23, (64, 78, 94), False),
                ("老伴女儿隔窗挥手打气", 23, (64, 78, 94), False),
            ],
            stk_kite, "小宝", "“外公快好，咱放风筝！”",
            "reassured", "老陈：写字方便，小宝画得真好", 8,
        ),
        (
            2378, "第 5 天", "10月16日", "炎症减轻", (46, 122, 146), cut_day5,
            [
                ("复查肺部炎症明显消退", 25, (32, 92, 114), True),
                ("医生门外画图告知好转", 23, (64, 78, 94), False),
                ("护士手机放老伴的语音", 23, (64, 78, 94), False),
            ],
            stk_soup, "老伴", "“回家天天给熬小米粥！”",
            "reassured", "老陈：听见回家熬粥睡踏实了", 8,
        ),
        (
            1756, "第 6 天", "10月17日", "听戏练气", (38, 134, 126), cut_day6,
            [
                ("呼吸机辅助力度调低", 25, (28, 102, 96), True),
                ("靠枕坐起练自主呼吸", 23, (64, 78, 94), False),
                ("对着护士竖起大拇指", 23, (34, 112, 92), True),
            ],
            stk_radio, "女儿", "“给您拷了最爱听的戏！”",
            "reassured", "老陈：喘气松快，听戏真解闷", 8,
        ),
        (
            1134, "第 7 天", "10月18日", "达标转床", (30, 142, 110), cut_day7,
            [
                ("通过自主呼吸脱机评估", 25, (24, 108, 86), True),
                ("老伴女儿拎保温壶喜迎", 23, (64, 78, 94), False),
                ("准备拔管转普通 12 床", 23, (64, 78, 94), False),
            ],
            stk_filter, "女婿", "“爸，滤网洗净晾好啦！”",
            "happy", "老陈：转普通病房浑身轻快！", 174,
        ),
    ]

    for sx, d_lbl, dt_lbl, punch, accent, cut_im, notes, f_stk, f_role, f_quote, mk, mtxt, chip_dx in bottom_days:
        pbox = draw_pill(canvas, sx + 6, 1368, f"{d_lbl}  {dt_lbl}", bg_rgb=accent, font_size=24, pad_x=13, pad_y=5, radius=11)
        draw_punch_word(canvas, pbox[2] + 12, 1362, punch, font_size=30, bg_rgb=accent, pad_x=14, pad_y=6, radius=10)
        iy = 1436 + (234 - cut_im.height) // 2
        canvas.alpha_composite(cut_im, dest=(sx + 4, iy))
        tx = sx + cut_im.width + 14
        draw_free_note(canvas, tx, 1438, notes, line_gap=9)

        # 生动家庭温情迷你小插画贴纸徽章（字号放大至 19/21px）
        fbox = (tx - 4, 1554, sx + 568, 1690)
        draw_rounded(canvas, fbox, radius=18, fill=(255, 248, 236, 255), outline=(236, 198, 146, 255), outline_w=2, shadow=True, shadow_alpha=10, shadow_offset=(2, 3))
        sx_img = fbox[0] + 6 + (98 - f_stk.width) // 2
        sy_img = fbox[1] + (136 - f_stk.height) // 2
        canvas.alpha_composite(f_stk, dest=(sx_img, sy_img))
        qtx = fbox[0] + 108
        draw_pill(canvas, qtx, fbox[1] + 10, f_role, bg_rgb=COL_FAM, font_size=19, pad_x=9, pad_y=2)
        draw_wrapped_text(canvas, qtx, fbox[1] + 46, f_quote, max_w=fbox[2] - qtx - 8, font_size=21, color=(118, 64, 22), bold=True, line_gap=5)

        draw_mood_chip(canvas, sx + chip_dx, 1712, mk, mtxt, font_size=22)

    # ================================================================
    # LAYER 8：阶段四（放大阶段主标题 44px + 标签 36px！）
    # ================================================================
    b4 = draw_brush_banner(canvas, 1344, 1790, "阶段四：拔管康复、居家氧疗与随访", (46, 136, 116), font_size=44)
    draw_time_tag(canvas, b4[2] + 18, 1795, "康复回归", font_size=36)

    # 6 拔管脱机与出院准备（移除阶段四老陈发言胶囊，正文垂直舒展居中！）
    canvas.alpha_composite(cut_walker, dest=(1138, 1894))
    draw_punch_word(canvas, 1456, 1916, "顺利拔管！", font_size=36, bg_rgb=(30, 136, 114), pad_x=16, pad_y=7, radius=11)
    routes.add_pointer((1448, 1946), (1436, 1958), (1424, 1968), color=(30, 136, 114), width=4.2)
    draw_free_note(canvas, 1458, 1994, [
        ("6 拔管脱机与出院准备", 30, (26, 112, 94), True),
        ("转 12 床试饮温水练缩唇呼吸", 25, (56, 78, 74), False),
        ("康复师和老伴扶着下床慢走", 25, (56, 78, 74), False),
        ("带走彩色打印版地图开心回家", 25, (56, 78, 74), False),
    ], line_gap=14)

    # 7 居家吸氧与规律用药
    p7 = draw_punch_word(canvas, 1956, 1894, "居家氧疗", font_size=34, bg_rgb=(42, 132, 112), pad_x=16, pad_y=7, radius=11)
    d = ImageDraw.Draw(canvas)
    d.text((p7[2] + 14, 1904), "7 居家吸氧与规律用药", font=fw6(30), fill=(26, 112, 94))
    canvas.alpha_composite(cut_home, dest=(1950, 1966))
    draw_free_note(canvas, 2386, 1996, [
        ("客厅安好制氧机、洗净滤网", 25, (56, 78, 74), False),
        ("吸入器贴大字 1-2-3 步骤签", 25, (56, 78, 74), False),
        ("老伴早晚拍背、测指氧记本", 25, (156, 88, 26), True),
    ], line_gap=22)

    # 8 出院一周后电话随访
    p8 = draw_punch_word(canvas, 2806, 1894, "电话随访", font_size=34, bg_rgb=(42, 114, 148), pad_x=16, pad_y=7, radius=11)
    d = ImageDraw.Draw(canvas)
    d.text((p8[2] + 14, 1904), "8 出院一周后电话随访", font=fw6(30), fill=(32, 92, 124))
    canvas.alpha_composite(cut_call, dest=(2802, 1962))
    draw_free_note(canvas, 3196, 1996, [
        ("护士来电问喘气、痰量和血氧", 25, (48, 74, 92), False),
        ("核对早晚吸药手法与氧流量", 25, (48, 74, 92), False),
        ("叮嘱换季防受凉、约好复查日", 25, (36, 108, 134), True),
    ], line_gap=22)

    # ★ 底部横贯左中两栏超大适老双贴士条（x = 28 .. 3566，吸药手法规范并入左下康复贴士！）
    # 贴士 A：康复与居家贴士（x = 28 .. 1784，翡翠绿大卡）
    tip1_box = (28, 2222, 1784, 2436)
    draw_rounded(canvas, tip1_box, radius=20, fill=(224, 246, 236, 255), outline=(46, 148, 120, 255), outline_w=3, shadow=True, shadow_alpha=18, shadow_offset=(3, 5))
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((28, 2222, 48, 2436), radius=9, fill=(28, 136, 108))
    d.rectangle((38, 2222, 48, 2436), fill=(28, 136, 108))
    draw_badge_icon_circle(canvas, 92, 2329, "idea", r=32)
    p_tip1 = draw_pill(canvas, 138, 2236, "康复与居家贴士", bg_rgb=(26, 132, 104), fg_rgb=(255, 255, 255), font_size=26, pad_x=16, pad_y=5, radius=11)
    d = ImageDraw.Draw(canvas)
    d.text((p_tip1[2] + 18, 2239), "把这几件事做到位，居家少喘气、少住院", font=fw6(31), fill=(18, 92, 74))

    rehab_rows = [
        ("● 呼吸与活动：", "每天练缩唇呼吸（鼻吸2秒、缩唇慢呼4秒）和腹式呼吸，分段慢走；活动指氧<88%或头晕立刻坐休"),
        ("● 氧疗与排痰：", "低流量吸氧（1–2升/分，每天≥15小时）切勿自行调大流量，远离明火、每周洗滤网；早晚空心掌拍背"),
        ("● 吸药与防复发：", "吸入药先呼尽再深吸憋气10秒（含激素药后深漱口）按时用不擅停；少食多餐补蛋白、戒烟打疫苗"),
    ]
    ry_t = 2292
    for head, body in rehab_rows:
        hw, _ = tsize(d, head, fw6(29))
        d.text((138, ry_t), head, font=fw6(29), fill=(20, 106, 84))
        d.text((138 + hw, ry_t), body, font=fw3(29), fill=(40, 80, 70))
        ry_t += 46

    # 贴士 B：送医红线与紧急应对（x = 1812 .. 3566，高警示暖红大卡！）
    tip2_box = (1812, 2222, 3566, 2436)
    draw_rounded(canvas, tip2_box, radius=20, fill=(255, 234, 226, 255), outline=(206, 62, 48, 255), outline_w=3, shadow=True, shadow_alpha=20, shadow_offset=(3, 5))
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((1812, 2222, 1832, 2436), radius=9, fill=(202, 50, 40))
    d.rectangle((1822, 2222, 1832, 2436), fill=(202, 50, 40))
    ov_al = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    odal = ImageDraw.Draw(ov_al)
    ax, ay, ar = 1876, 2329, 32
    odal.ellipse((ax - ar, ay - ar, ax + ar, ay + ar), fill=(204, 52, 42, 255), outline=(255, 255, 255, 255), width=3)
    odal.rounded_rectangle((ax - 5, ay - 18, ax + 5, ay + 5), radius=3, fill=(255, 255, 255, 255))
    odal.ellipse((ax - 5, ay + 11, ax + 5, ay + 21), fill=(255, 255, 255, 255))
    canvas.alpha_composite(ov_al)
    p_tip2 = draw_pill(canvas, 1922, 2236, "送医红线与急救", bg_rgb=(202, 50, 40), fg_rgb=(255, 255, 255), font_size=26, pad_x=16, pad_y=5, radius=11)
    d = ImageDraw.Draw(canvas)
    d.text((p_tip2[2] + 18, 2239), "出现以下任一危险信号，立刻拨打 120 送医！", font=fw6(31), fill=(168, 34, 26))

    red_rows = [
        ("● 严重缺氧：", "静息指氧持续<88%、口唇或指甲发紫、说话不成句、大汗淋漓，或突发胸口剧痛、突然憋喘加重"),
        ("● 废气滞留：", "白天异常嗜睡叫不醒、胡言乱语、烦躁不安或手抖剧烈头痛（别当成“累了睡觉”，须立刻送医）"),
        ("● 感染与急救：", "黄绿脓痰骤增、高热或双脚水肿加重、用救急药仍喘不上气；等120时半坐、低流量吸氧并带好药单"),
    ]
    ry_t = 2292
    for head, body in red_rows:
        hw, _ = tsize(d, head, fw6(29))
        d.text((1922, ry_t), head, font=fw6(29), fill=(176, 36, 28))
        d.text((1922 + hw, ry_t), body, font=fw3(29), fill=(116, 44, 36))
        ry_t += 46

    # ================================================================
    # LAYER 9：★ 右下角大板块 — 「出院后 3 周居家续记」+ 超大高清扫码入口！
    # ================================================================
    post_zone = (3646, 1824, 4632, 2436)
    draw_rounded(
        canvas, post_zone, radius=26,
        fill=(242, 250, 248, 255), outline=(92, 158, 144, 255), outline_w=3,
        shadow=True, shadow_alpha=22, shadow_offset=(5, 7),
    )
    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle((3646, 1824, 4632, 1908), radius=24, fill=(34, 128, 110))
    d.rectangle((3646, 1872, 4632, 1908), fill=(34, 128, 110))
    d.text((3676, 1842), "出院后 3 周居家续记", font=fw6(42), fill=(255, 255, 255))
    draw_pill(
        canvas, 4342, 1842, "医患家属共同填写",
        bg_rgb=(214, 244, 236), fg_rgb=(20, 90, 78), font_size=22, pad_x=16, pad_y=6,
    )

    # 三周居家打卡舒展卡片
    weeks_data = [
        (1924, "第 1 周", "10.22–10.28", (40, 124, 106), "calm", "慢慢稳下来",
         "每日低流量吸氧、照步骤签按时吸药，指氧稳在 92%–94%，夜里能睡整觉。"),
        (2020, "第 2 周", "10.29–11.04", (186, 98, 34), "reassured", "明显轻快",
         "能在小区慢走 15 分钟不憋喘；降温预报自动向家属和医护发出防受凉提醒。"),
        (2116, "第 3 周", "11.05–11.11", (44, 104, 150), "happy", "心里踏实",
         "按时去门诊复查肺部情况，大夫调好平时吃的药，喘得比以前轻多了。"),
    ]
    for wy, wk_lbl, dt_rng, wcol, mk, mlbl, wtxt in weeks_data:
        wbox = (3670, wy, 4608, wy + 84)
        draw_rounded(canvas, wbox, radius=14, fill=(255, 255, 255, 255), outline=(188, 218, 210, 255), outline_w=2, shadow=True, shadow_alpha=10, shadow_offset=(2, 3))
        dd = ImageDraw.Draw(canvas)
        dd.rounded_rectangle((3670, wy, 3682, wy + 84), radius=6, fill=wcol)
        dd.rectangle((3676, wy, 3682, wy + 84), fill=wcol)
        pw = draw_pill(canvas, 3696, wy + 8, wk_lbl, bg_rgb=wcol, font_size=22, pad_x=12, pad_y=3)
        dd = ImageDraw.Draw(canvas)
        dd.text((pw[2] + 12, wy + 11), dt_rng, font=fw3(22), fill=(96, 114, 118))
        # 右上角本周情绪小标
        draw_mood_face(canvas, 4424, wy + 23, mk, r=15)
        dd = ImageDraw.Draw(canvas)
        dd.text((4448, wy + 11), mlbl, font=fw6(22), fill=COL_PAT)
        dd.text((3696, wy + 48), wtxt, font=fw3(24), fill=(44, 68, 66))

    # 底部放大版扫码入口区（172×172 高清大二维码，纸质打印一眼扫出！）
    qr_card = (3670, 2216, 4608, 2416)
    draw_rounded(canvas, qr_card, radius=20, fill=(246, 244, 254, 255), outline=(156, 146, 206, 255), outline_w=3, shadow=True, shadow_alpha=14, shadow_offset=(2, 4))
    draw_stylized_qr(canvas, 3688, 2230, size=172)
    draw_pill(canvas, 3884, 2230, "居家随访网页入口", bg_rgb=COL_WEB, fg_rgb=(255, 255, 255), font_size=23, pad_x=14, pad_y=5)
    d = ImageDraw.Draw(canvas)
    d.text((3884, 2278), "扫码继续填写出院后 3 周居家记录", font=fw6(32), fill=(52, 40, 102))
    draw_wrapped_text(
        canvas, 3884, 2328,
        "回家后随时记每日血氧、吸药与家人留言；指标异常波动及时提醒家属和医生。",
        max_w=704, font_size=24, color=(76, 68, 116), line_gap=8,
    )

    # ================================================================
    # LAYER 10：合成超采样矢量路线层 + 换季防复发插画与提醒椭圆
    # ================================================================
    routes.composite_onto(canvas)

    canvas.alpha_composite(cut_relapse, dest=(3660, 1580))
    draw_organic_blob(
        canvas, 4260, 1672, 286, 70,
        fill_rgba=(224, 118, 56, 255),
        border_rgba=(255, 255, 255, 255),
        lines=[
            ("换季防复发提醒", 34, (255, 255, 255), True),
            ("受凉或漏药易波动，规律复诊可减少住院", 24, (255, 242, 232), False),
        ],
    )

    # ================================================================
    # LAYER 11：医护鼓励贴纸与护士手写小留言（四阶段各精选 1 枚，共 4 枚！）
    # ================================================================
    draw_all_nurse_encouragement_overlays(canvas)

    d = ImageDraw.Draw(canvas)
    d.line([(36, 2448), (3566, 2448)], fill=(220, 224, 230), width=2)
    d.text(
        (40, 2460),
        "呼吸与危重症医学科患者全周期生命旅程地图示例（基于本土临床场景脱敏重构，已隐去全部个人隐私信息）",
        font=fw3(25),
        fill=(108, 120, 134),
    )

    canvas.convert("RGB").save(OUT_PNG, format="PNG", dpi=(300, 300))
    print(f"Saved Stage-3-Summary + 7-Day-Uniform 4K Map: {OUT_PNG} ({CW}x{CH})")


if __name__ == "__main__":
    main()
