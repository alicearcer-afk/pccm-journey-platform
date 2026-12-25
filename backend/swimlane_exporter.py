#!/usr/bin/env python3
"""
PCCM 患者全周期旅程泳道矩阵表多格式导出引擎（XLSX / CSV / PNG）。
严格对齐前端 SwimlaneMatrixView 与泳道矩阵规则手册 V2.0 的列数守恒、合并单元格、
三层拼图、三轨症状留白、1.0–5.0 情绪曲线（9 类矢量表情）及交互事件三子行结构。
"""

from __future__ import annotations

import csv
import io
import math
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from PIL import Image, ImageDraw

import a3_base as base


MACRO_TONE_HEX: dict[str, str] = {
    "teal-1": "#E8F3FA",
    "teal-2": "#E8F3FA",
    "teal-3": "#E8F3FA",
    "teal-4": "#E8F3FA",
    "alert": "#DCECF8",
}

MOOD_HEX: dict[str, str] = {
    "distressed": "#0076A9",
    "anxious": "#0076A9",
    "worried": "#0076A9",
    "tired": "#0076A9",
    "neutral": "#0076A9",
    "relieved": "#0076A9",
    "hopeful": "#0076A9",
    "reassured": "#0076A9",
    "happy": "#0076A9",
}


def _rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _ox_color(hex_color: str) -> str:
    return hex_color.lstrip("#").upper()


def _fill(hex_color: str) -> PatternFill:
    c = _ox_color(hex_color)
    return PatternFill(start_color=c, end_color=c, fill_type="solid")


def _thin_border(color: str = "D5DCE4") -> Border:
    s = Side(style="thin", color=_ox_color(color))
    return Border(left=s, right=s, top=s, bottom=s)


def _estimate_lines(text: str, chars_per_line: int) -> int:
    if not text:
        return 1
    total = 0
    for para in str(text).split("\n"):
        if not para:
            total += 1
            continue
        # 中文字符按 1 格宽，ASCII 按 0.55 格宽估算
        eff = sum(0.55 if ord(ch) < 128 else 1.0 for ch in para)
        total += max(1, math.ceil(eff / max(4, chars_per_line)))
    return total


def _apply_range_style(
    ws: Any,
    r1: int,
    c1: int,
    r2: int,
    c2: int,
    *,
    fill: PatternFill | None = None,
    font: Font | None = None,
    align: Alignment | None = None,
    border: Border | None = None,
) -> None:
    for r in range(r1, r2 + 1):
        for c in range(c1, c2 + 1):
            cell = ws.cell(row=r, column=c)
            if fill is not None:
                cell.fill = fill
            if font is not None:
                cell.font = font
            if align is not None:
                cell.alignment = align
            if border is not None:
                cell.border = border


# =============================================================================
# 1. XLSX 导出（带真实合并单元格、主题配色、冻结表头与打印适配）
# =============================================================================

def export_swimlane_xlsx(matrix: dict[str, Any]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "患者旅程泳道矩阵"
    ws.views.sheetView[0].showGridLines = True

    meta = matrix.get("meta") or {}
    macro_stages = matrix.get("macroStages") or []
    sub_stages = matrix.get("subStages") or []
    durations = matrix.get("durations") or []
    treatment_cells = (matrix.get("treatmentGrid") or {}).get("cells") or []
    symptom_items = (matrix.get("symptomBars") or {}).get("items") or []
    patient_needs = matrix.get("patientNeeds") or []
    emotions = matrix.get("emotions") or []
    difficulties = matrix.get("difficulties") or []
    stakeholders = matrix.get("stakeholders") or {}

    total_cols = max(1, len(sub_stages))
    # 列 1 = 泳道大类（交互事件纵向合并），列 2 = 泳道子行标题，列 3..(2+total_cols) = 各时间列
    first_data_col = 3
    last_col = 2 + total_cols

    font_family = "PingFang SC"
    bdr_default = _thin_border("#D5DCE4")
    align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    align_left = Alignment(horizontal="left", vertical="center", wrap_text=True)

    # Row 1: 医疗蓝白表头栏
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=last_col)
    ws.cell(row=1, column=1, value=f"{meta.get('patientName', '患者')} 全周期旅程泳道矩阵表")
    _apply_range_style(
        ws, 1, 1, 1, last_col,
        fill=_fill("#FFFFFF"),
        font=Font(name=font_family, size=14, bold=True, color="111827"),
        align=Alignment(horizontal="left", vertical="center", indent=1),
        border=_thin_border("#CDE0EE"),
    )
    ws.row_dimensions[1].height = 34

    # Row 2: 患者核心临床档案摘要
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=last_col)
    diags = "；".join(meta.get("diagnoses") or [])
    dossier_text = (
        f"患者：{meta.get('patientName', '')}（{meta.get('gender', '')}，{meta.get('age', '')}岁）"
        f" ／ 床号：{meta.get('bedNo', '')} ／ 主管医生：{meta.get('doctor', '')}"
        f" ／ 责任护士：{meta.get('assignedNurseName', '')} ／ 药物过敏史：{meta.get('allergies', '无')}\n"
        f"临床诊断：{diags} ／ 主诉：{meta.get('chiefComplaint', '')}\n"
        f"既往史与主要检查：{meta.get('pastHistory', '')}；{meta.get('keyExams', '')}"
    )
    ws.cell(row=2, column=1, value=dossier_text)
    _apply_range_style(
        ws, 2, 1, 2, last_col,
        fill=_fill("#F5F9FD"),
        font=Font(name=font_family, size=10, color="111827"),
        align=Alignment(horizontal="left", vertical="center", wrap_text=True),
        border=_thin_border("#CDE0EE"),
    )
    ws.row_dimensions[2].height = 54

    # Row 3–4: 合并表头「阶段」= 宏观阶段 × 子阶段
    ws.merge_cells(start_row=3, start_column=1, end_row=4, end_column=2)
    ws.cell(row=3, column=1, value="阶段")
    _apply_range_style(
        ws, 3, 1, 4, 2,
        fill=_fill("#F0F6FB"),
        font=Font(name=font_family, size=11, bold=True, color="111827"),
        align=align_center,
        border=_thin_border("#CDE0EE"),
    )

    for ms in macro_stages:
        c1 = first_data_col + int(ms["colStart"])
        c2 = first_data_col + int(ms["colEnd"])
        if c2 > c1:
            ws.merge_cells(start_row=3, start_column=c1, end_row=3, end_column=c2)
        title = str(ms.get("title") or "")
        if ms.get("tone") == "alert":
            title += " [危重期]"
        ws.cell(row=3, column=c1, value=title)
        bg = MACRO_TONE_HEX.get(str(ms.get("tone")), "#E8F3FA")
        _apply_range_style(
            ws, 3, c1, 3, c2,
            fill=_fill(bg),
            font=Font(name=font_family, size=11, bold=True, color="111827"),
            align=align_center,
            border=_thin_border("#CDE0EE"),
        )
    ws.row_dimensions[3].height = 28

    for idx, sub in enumerate(sub_stages):
        c = first_data_col + idx
        ws.cell(row=4, column=c, value=f"{sub.get('name', '')}\n{sub.get('dateLabel', '')}")
        _apply_range_style(
            ws, 4, c, 4, c,
            fill=_fill("#F6FAFD"),
            font=Font(name=font_family, size=10, bold=True, color="111827"),
            align=align_center,
            border=_thin_border("#DBE6EF"),
        )
    ws.row_dimensions[4].height = 34

    # Row 5: 时长
    ws.merge_cells(start_row=5, start_column=1, end_row=5, end_column=2)
    ws.cell(row=5, column=1, value="时长")
    _apply_range_style(
        ws, 5, 1, 5, 2,
        fill=_fill("#F0F6FB"),
        font=Font(name=font_family, size=10.5, bold=True, color="111827"),
        align=align_center,
        border=_thin_border("#CDE0EE"),
    )
    for dur in durations:
        c1 = first_data_col + int(dur["colStart"])
        c2 = first_data_col + int(dur["colEnd"])
        if c2 > c1:
            ws.merge_cells(start_row=5, start_column=c1, end_row=5, end_column=c2)
        ws.cell(row=5, column=c1, value=dur.get("label", ""))
        _apply_range_style(
            ws, 5, c1, 5, c2,
            fill=_fill("#FFFFFF"),
            font=Font(name=font_family, size=10, bold=True, color="111827"),
            align=align_center,
            border=_thin_border("#DBE6EF"),
        )
    ws.row_dimensions[5].height = 24

    # Rows 6–8: 诊疗内容
    tr_start = 6
    tr_rows = max(3, int((matrix.get("treatmentGrid") or {}).get("rows") or 3))
    tr_end = tr_start + tr_rows - 1
    ws.merge_cells(start_row=tr_start, start_column=1, end_row=tr_end, end_column=2)
    ws.cell(row=tr_start, column=1, value="诊疗内容")
    _apply_range_style(
        ws, tr_start, 1, tr_end, 2,
        fill=_fill("#F0F6FB"),
        font=Font(name=font_family, size=10.5, bold=True, color="111827"),
        align=align_center,
        border=_thin_border("#CDE0EE"),
    )
    _apply_range_style(ws, tr_start, first_data_col, tr_end, last_col, fill=_fill("#FFFFFF"), border=_thin_border("#DBE6EF"))

    tr_row_lines = [2] * tr_rows
    for cell_info in treatment_cells:
        r1 = tr_start + int(cell_info["rowStart"])
        r2 = tr_start + int(cell_info["rowEnd"])
        c1 = first_data_col + int(cell_info["colStart"])
        c2 = first_data_col + int(cell_info["colEnd"])
        if r2 > r1 or c2 > c1:
            ws.merge_cells(start_row=r1, start_column=c1, end_row=r2, end_column=c2)
        txt = str(cell_info.get("text") or "")
        emph = bool(cell_info.get("emphasis"))
        bg = "#F5FAFF" if emph else "#FFFFFF"
        fg = "111827"
        bdr = _thin_border("#DBE6EF")
        ws.cell(row=r1, column=c1, value=txt)
        _apply_range_style(
            ws, r1, c1, r2, c2,
            fill=_fill(bg),
            font=Font(name=font_family, size=9.5, bold=emph, color=fg),
            align=align_center if c2 > c1 else align_left,
            border=bdr,
        )
        span_cols = max(1, c2 - c1 + 1)
        span_rows = max(1, r2 - r1 + 1)
        need_lines = math.ceil(_estimate_lines(txt, span_cols * 11) / span_rows)
        for ri in range(int(cell_info["rowStart"]), min(tr_rows, int(cell_info["rowEnd"]) + 1)):
            tr_row_lines[ri] = max(tr_row_lines[ri], need_lines)
    for ri in range(tr_rows):
        ws.row_dimensions[tr_start + ri].height = max(28, tr_row_lines[ri] * 16 + 10)

    # Rows 9–11: 症状管理
    sym_start = tr_end + 1
    sym_tracks = max(3, int((matrix.get("symptomBars") or {}).get("tracks") or 3))
    sym_end = sym_start + sym_tracks - 1
    ws.merge_cells(start_row=sym_start, start_column=1, end_row=sym_end, end_column=2)
    ws.cell(row=sym_start, column=1, value="症状管理")
    _apply_range_style(
        ws, sym_start, 1, sym_end, 2,
        fill=_fill("#F0F6FB"),
        font=Font(name=font_family, size=10.5, bold=True, color="111827"),
        align=align_center,
        border=_thin_border("#CDE0EE"),
    )
    _apply_range_style(ws, sym_start, first_data_col, sym_end, last_col, fill=_fill("#FFFFFF"), border=_thin_border("#DBE6EF"))

    for bar in symptom_items:
        tr_idx = int(bar.get("track", 0))
        r = sym_start + tr_idx
        c1 = first_data_col + int(bar["colStart"])
        c2 = first_data_col + int(bar["colEnd"])
        if c2 > c1:
            ws.merge_cells(start_row=r, start_column=c1, end_row=r, end_column=c2)
        tone = str(bar.get("tone") or "calm")
        bg = "#F5FAFF" if tone == "alert" else "#FFFFFF"
        ws.cell(row=r, column=c1, value=bar.get("label", ""))
        _apply_range_style(
            ws, r, c1, r, c2,
            fill=_fill(bg),
            font=Font(name=font_family, size=9.5, bold=(tone == "alert"), color="111827"),
            align=align_center,
            border=_thin_border("#DBE6EF"),
        )
    for ri in range(sym_tracks):
        ws.row_dimensions[sym_start + ri].height = 26

    # Row: 患者需求
    need_row = sym_end + 1
    ws.merge_cells(start_row=need_row, start_column=1, end_row=need_row, end_column=2)
    ws.cell(row=need_row, column=1, value="患者需求")
    _apply_range_style(
        ws, need_row, 1, need_row, 2,
        fill=_fill("#F0F6FB"),
        font=Font(name=font_family, size=10.5, bold=True, color="111827"),
        align=align_center,
        border=_thin_border("#CDE0EE"),
    )
    max_need_lines = 3
    for blk in patient_needs:
        c1 = first_data_col + int(blk["colStart"])
        c2 = first_data_col + int(blk["colEnd"])
        if c2 > c1:
            ws.merge_cells(start_row=need_row, start_column=c1, end_row=need_row, end_column=c2)
        items = [f"• {str(it)}" for it in (blk.get("items") or [])]
        txt = "\n".join(items)
        ws.cell(row=need_row, column=c1, value=txt)
        _apply_range_style(
            ws, need_row, c1, need_row, c2,
            fill=_fill("#FFFFFF"),
            font=Font(name=font_family, size=9.5, color="111827"),
            align=align_left,
            border=_thin_border("#DBE6EF"),
        )
        max_need_lines = max(max_need_lines, _estimate_lines(txt, max(1, c2 - c1 + 1) * 11))
    ws.row_dimensions[need_row].height = max(48, max_need_lines * 16 + 12)

    # Row: 患者情绪（1–5分 + 标签 + 心声短注）
    emo_row = need_row + 1
    ws.merge_cells(start_row=emo_row, start_column=1, end_row=emo_row, end_column=2)
    ws.cell(row=emo_row, column=1, value="情绪\n（1–5分）")
    _apply_range_style(
        ws, emo_row, 1, emo_row, 2,
        fill=_fill("#F0F6FB"),
        font=Font(name=font_family, size=10.5, bold=True, color="111827"),
        align=align_center,
        border=_thin_border("#CDE0EE"),
    )
    _apply_range_style(ws, emo_row, first_data_col, emo_row, last_col, fill=_fill("#FFFFFF"), border=_thin_border("#DBE6EF"))
    max_emo_lines = 3
    for em in emotions:
        c = first_data_col + int(em.get("colPos", 0))
        score = float(em.get("score", 3.0))
        lbl = str(em.get("label") or "")
        qt = str(em.get("quote") or "")
        txt = f"{score:.1f}分｜{lbl}" + (f"\n“{qt}”" if qt else "")
        ws.cell(row=emo_row, column=c, value=txt)
        _apply_range_style(
            ws, emo_row, c, emo_row, c,
            fill=_fill("#FFFFFF"),
            font=Font(name=font_family, size=9.5, bold=True, color="111827"),
            align=align_center,
            border=_thin_border("#DBE6EF"),
        )
        max_emo_lines = max(max_emo_lines, _estimate_lines(txt, 11))
    ws.row_dimensions[emo_row].height = max(42, max_emo_lines * 16 + 10)

    # Row: 困难
    diff_row = emo_row + 1
    ws.merge_cells(start_row=diff_row, start_column=1, end_row=diff_row, end_column=2)
    ws.cell(row=diff_row, column=1, value="困难")
    _apply_range_style(
        ws, diff_row, 1, diff_row, 2,
        fill=_fill("#F0F6FB"),
        font=Font(name=font_family, size=10.5, bold=True, color="111827"),
        align=align_center,
        border=_thin_border("#CDE0EE"),
    )
    max_diff_lines = 3
    for blk in difficulties:
        c1 = first_data_col + int(blk["colStart"])
        c2 = first_data_col + int(blk["colEnd"])
        if c2 > c1:
            ws.merge_cells(start_row=diff_row, start_column=c1, end_row=diff_row, end_column=c2)
        items = [f"• {str(it)}" for it in (blk.get("items") or [])]
        txt = "\n".join(items)
        ws.cell(row=diff_row, column=c1, value=txt)
        _apply_range_style(
            ws, diff_row, c1, diff_row, c2,
            fill=_fill("#FFFFFF"),
            font=Font(name=font_family, size=9.5, color="111827"),
            align=align_left,
            border=_thin_border("#DBE6EF"),
        )
        max_diff_lines = max(max_diff_lines, _estimate_lines(txt, max(1, c2 - c1 + 1) * 11))
    ws.row_dimensions[diff_row].height = max(48, max_diff_lines * 16 + 12)

    # Rows: 交互事件（家人亲友 / 医护人员 / 其他人员 三子行）
    inter_start = diff_row + 1
    cur_r = inter_start
    stakeholder_specs = [
        ("family", "家人亲友", "#F0F6FB", "#CDE0EE", "111827"),
        ("medical", "医护人员", "#F0F6FB", "#CDE0EE", "111827"),
        ("others", "其他人员", "#F0F6FB", "#CDE0EE", "111827"),
    ]
    for key, label, bg, bdr_hex, fg in stakeholder_specs:
        items = stakeholders.get(key) or []
        sub_rows = max(1, max((int(it.get("row", 0)) for it in items), default=0) + 1)
        r_start = cur_r
        r_end = cur_r + sub_rows - 1
        if r_end > r_start:
            ws.merge_cells(start_row=r_start, start_column=2, end_row=r_end, end_column=2)
        ws.cell(row=r_start, column=2, value=label)
        _apply_range_style(
            ws, r_start, 2, r_end, 2,
            fill=_fill(bg),
            font=Font(name=font_family, size=10, bold=True, color=fg),
            align=align_center,
            border=_thin_border(bdr_hex),
        )
        _apply_range_style(ws, r_start, first_data_col, r_end, last_col, fill=_fill("#FFFFFF"), border=_thin_border("#DBE6EF"))
        for bar in items:
            rr = r_start + int(bar.get("row", 0))
            c1 = first_data_col + int(bar["colStart"])
            c2 = first_data_col + int(bar["colEnd"])
            if c2 > c1:
                ws.merge_cells(start_row=rr, start_column=c1, end_row=rr, end_column=c2)
            ws.cell(row=rr, column=c1, value=bar.get("label", ""))
            _apply_range_style(
                ws, rr, c1, rr, c2,
                fill=_fill("#FFFFFF"),
                font=Font(name=font_family, size=9.5, bold=False, color="111827"),
                align=align_center,
                border=_thin_border("#DBE6EF"),
            )
        for rr in range(r_start, r_end + 1):
            ws.row_dimensions[rr].height = 26
        cur_r = r_end + 1

    inter_end = cur_r - 1
    ws.merge_cells(start_row=inter_start, start_column=1, end_row=inter_end, end_column=1)
    ws.cell(row=inter_start, column=1, value="交\n互\n事\n件")
    _apply_range_style(
        ws, inter_start, 1, inter_end, 1,
        fill=_fill("#F0F6FB"),
        font=Font(name=font_family, size=10.5, bold=True, color="111827"),
        align=align_center,
        border=_thin_border("#CDE0EE"),
    )

    # 列宽、冻结表头与打印设置
    ws.column_dimensions["A"].width = 7
    ws.column_dimensions["B"].width = 14
    for idx in range(total_cols):
        ws.column_dimensions[get_column_letter(first_data_col + idx)].width = 21

    ws.freeze_panes = "C5"
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A3
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 1

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


# =============================================================================
# 2. CSV 导出（UTF-8 with BOM，Excel/Numbers 打开零乱码）
# =============================================================================

def export_swimlane_csv(matrix: dict[str, Any]) -> bytes:
    meta = matrix.get("meta") or {}
    macro_stages = matrix.get("macroStages") or []
    sub_stages = matrix.get("subStages") or []
    durations = matrix.get("durations") or []
    treatment_cells = (matrix.get("treatmentGrid") or {}).get("cells") or []
    symptom_items = (matrix.get("symptomBars") or {}).get("items") or []
    patient_needs = matrix.get("patientNeeds") or []
    emotions = matrix.get("emotions") or []
    difficulties = matrix.get("difficulties") or []
    stakeholders = matrix.get("stakeholders") or {}

    total_cols = max(1, len(sub_stages))

    out = io.StringIO()
    writer = csv.writer(out)

    # 患者基础摘要行
    writer.writerow([f"{meta.get('patientName', '患者')} 全周期旅程泳道矩阵表"])
    writer.writerow([
        "患者档案",
        f"{meta.get('patientName', '')}（{meta.get('gender', '')}，{meta.get('age', '')}岁 / {meta.get('bedNo', '')}）",
        f"主管医生：{meta.get('doctor', '')}",
        f"责任护士：{meta.get('assignedNurseName', '')}",
        f"药物过敏史：{meta.get('allergies', '无')}",
        f"临床诊断：{'；'.join(meta.get('diagnoses') or [])}",
    ])
    writer.writerow([])

    # 列头：各旅程子阶段（含日期）
    writer.writerow(
        ["泳道维度"] + [f"{sub.get('name', '')}（{sub.get('dateLabel', '')}）" for sub in sub_stages]
    )

    # 宏观阶段
    macro_row = [""] * total_cols
    for ms in macro_stages:
        label = str(ms.get("title") or "") + (" [危重窗]" if ms.get("tone") == "alert" else "")
        for c in range(int(ms["colStart"]), min(total_cols, int(ms["colEnd"]) + 1)):
            macro_row[c] = label
    writer.writerow(["宏观阶段"] + macro_row)

    # 时长
    dur_row = [""] * total_cols
    for d in durations:
        for c in range(int(d["colStart"]), min(total_cols, int(d["colEnd"]) + 1)):
            dur_row[c] = str(d.get("label") or "")
    writer.writerow(["时长"] + dur_row)

    # 诊疗内容（三层）
    tr_labels = ["诊疗内容（单日/特异）", "诊疗内容（专项干预）", "诊疗内容（持续监护）"]
    tr_rows_data = [[""] * total_cols for _ in range(3)]
    for cell_info in treatment_cells:
        txt = str(cell_info.get("text") or "")
        for r in range(int(cell_info["rowStart"]), min(3, int(cell_info["rowEnd"]) + 1)):
            for c in range(int(cell_info["colStart"]), min(total_cols, int(cell_info["colEnd"]) + 1)):
                tr_rows_data[r][c] = f"{tr_rows_data[r][c]}；{txt}" if tr_rows_data[r][c] else txt
    for r in range(3):
        writer.writerow([tr_labels[r]] + tr_rows_data[r])

    # 症状管理（三轨）
    sym_labels = ["症状管理（轨道1-基础主症）", "症状管理（轨道2-急性加重）", "症状管理（轨道3-心理与康复）"]
    sym_rows_data = [[""] * total_cols for _ in range(3)]
    for bar in symptom_items:
        tr_idx = min(2, max(0, int(bar.get("track", 0))))
        for c in range(int(bar["colStart"]), min(total_cols, int(bar["colEnd"]) + 1)):
            sym_rows_data[tr_idx][c] = str(bar.get("label") or "")
    for r in range(3):
        writer.writerow([sym_labels[r]] + sym_rows_data[r])

    # 患者需求
    need_row = [""] * total_cols
    for blk in patient_needs:
        txt = "；".join(str(x) for x in (blk.get("items") or []))
        for c in range(int(blk["colStart"]), min(total_cols, int(blk["colEnd"]) + 1)):
            need_row[c] = txt
    writer.writerow(["患者需求"] + need_row)

    # 患者情绪（分值 + 标签心声）
    emo_score_row = [""] * total_cols
    emo_text_row = [""] * total_cols
    for em in emotions:
        c = int(em.get("colPos", 0))
        if 0 <= c < total_cols:
            emo_score_row[c] = f"{float(em.get('score', 3.0)):.1f}"
            lbl = str(em.get("label") or "")
            qt = str(em.get("quote") or "")
            emo_text_row[c] = f"{lbl}：{qt}" if qt else lbl
    writer.writerow(["患者情绪（1-5分）"] + emo_score_row)
    writer.writerow(["情绪标签与心声"] + emo_text_row)

    # 困难
    diff_row = [""] * total_cols
    for blk in difficulties:
        txt = "；".join(str(x) for x in (blk.get("items") or []))
        for c in range(int(blk["colStart"]), min(total_cols, int(blk["colEnd"]) + 1)):
            diff_row[c] = txt
    writer.writerow(["困难"] + diff_row)

    # 交互事件 / 相关人员
    for key, label in (("family", "交互事件-家人亲友"), ("medical", "交互事件-医护人员"), ("others", "交互事件-其他人员")):
        row_vals = [""] * total_cols
        for bar in (stakeholders.get(key) or []):
            lbl = str(bar.get("label") or "")
            for c in range(int(bar["colStart"]), min(total_cols, int(bar["colEnd"]) + 1)):
                row_vals[c] = f"{row_vals[c]}；{lbl}" if row_vals[c] else lbl
        writer.writerow([label] + row_vals)

    return out.getvalue().encode("utf-8-sig")


# =============================================================================
# 3. PNG 导出（2× HiDPI 全列宽无裁切高清可视化长图）
# =============================================================================

def _text_size(text: str, font: Any) -> tuple[int, int]:
    if not text:
        return (0, 0)
    b = font.getbbox(text)
    return (int(b[2] - b[0]), int(b[3] - b[1]))


def _rrect(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    radius: int,
    fill: tuple[int, int, int] | None = None,
    outline: tuple[int, int, int] | None = None,
    width: int = 1,
) -> None:
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def _wrap_lines_px(text: str, font: Any, max_w: int) -> list[str]:
    lines: list[str] = []
    for para in str(text or "").split("\n"):
        if not para:
            lines.append("")
            continue
        cur = ""
        for ch in para:
            cand = cur + ch
            w, _ = _text_size(cand, font)
            if w <= max_w or not cur:
                cur = cand
            else:
                lines.append(cur)
                cur = ch
        if cur:
            lines.append(cur)
    return lines or [""]


def _draw_centered_text(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    lines: list[str],
    font: Any,
    fill: tuple[int, int, int],
    line_gap: int = 8,
    align: str = "center",
    pad_x: int = 16,
) -> None:
    x0, y0, x1, y1 = box
    heights = [_text_size(ln or "测", font)[1] for ln in lines]
    total_h = sum(heights) + line_gap * max(0, len(lines) - 1)
    y = y0 + max(4, (y1 - y0 - total_h) // 2)
    for ln, lh in zip(lines, heights):
        tw, _ = _text_size(ln, font)
        if align == "center":
            x = x0 + max(pad_x, (x1 - x0 - tw) // 2)
        else:
            x = x0 + pad_x
        draw.text((x, y), ln, font=font, fill=fill)
        y += lh + line_gap


def _draw_vector_mood_face(
    draw: ImageDraw.ImageDraw,
    cx: int,
    cy: int,
    mood: str,
    r: int = 24,
) -> None:
    col = _rgb(MOOD_HEX.get(mood, "#2C8A99"))
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 255, 255), outline=col, width=4)
    er = max(3, int(r * 0.13))
    ex = int(r * 0.32)
    ey = int(r * 0.20)
    draw.ellipse((cx - ex - er, cy - ey - er, cx - ex + er, cy - ey + er), fill=col)
    draw.ellipse((cx + ex - er, cy - ey - er, cx + ex + er, cy - ey + er), fill=col)

    mx = int(r * 0.36)
    my = int(r * 0.32)
    if mood in ("distressed", "anxious"):
        pts = base.bezier_pts((cx - mx, cy + my + 5), (cx, cy + my - 9), (cx + mx, cy + my + 5), steps=18)
        draw.line(pts, fill=col, width=4, joint="curve")
    elif mood in ("worried", "tired"):
        pts = base.bezier_pts((cx - mx, cy + my + 2), (cx, cy + my - 4), (cx + mx, cy + my + 2), steps=18)
        draw.line(pts, fill=col, width=4, joint="curve")
    elif mood in ("relieved", "hopeful"):
        pts = base.bezier_pts((cx - mx, cy + my - 3), (cx, cy + my + 9), (cx + mx, cy + my - 3), steps=18)
        draw.line(pts, fill=col, width=4, joint="curve")
    elif mood in ("reassured", "happy"):
        pts = base.bezier_pts((cx - mx - 2, cy + my - 5), (cx, cy + my + 12), (cx + mx + 2, cy + my - 5), steps=18)
        draw.line(pts, fill=col, width=4, joint="curve")
    else:
        draw.line((cx - mx, cy + my, cx + mx, cy + my), fill=col, width=4)


def export_swimlane_png(matrix: dict[str, Any]) -> bytes:
    meta = matrix.get("meta") or {}
    macro_stages = matrix.get("macroStages") or []
    sub_stages = matrix.get("subStages") or []
    durations = matrix.get("durations") or []
    treatment_cells = (matrix.get("treatmentGrid") or {}).get("cells") or []
    symptom_items = (matrix.get("symptomBars") or {}).get("items") or []
    patient_needs = matrix.get("patientNeeds") or []
    emotions = matrix.get("emotions") or []
    difficulties = matrix.get("difficulties") or []
    stakeholders = matrix.get("stakeholders") or {}

    total_cols = max(1, len(sub_stages))

    # 2× 高清坐标体系（视觉清晰锐利，完整展开全部列）
    PAD = 36
    INNER_PAD = 30
    GAP = 10
    LEFT_W = 248
    INTER_G_W = 74
    INTER_S_W = LEFT_W - INTER_G_W - GAP
    COL_W = 228 if total_cols <= 10 else (206 if total_cols <= 14 else 192)
    GRID_W = LEFT_W + GAP + total_cols * COL_W + max(0, total_cols - 1) * GAP
    CARD_W = GRID_W + INNER_PAD * 2
    IMG_W = CARD_W + PAD * 2

    f_banner = base.fw6(34)
    f_dossier = base.fw3(21)
    f_dossier_b = base.fw6(21)
    f_lane = base.fw6(24)
    f_lane_sub = base.fw3(18)
    f_macro = base.fw6(24)
    f_sub = base.fw6(22)
    f_date = base.fw3(19)
    f_cell = base.fw3(21)
    f_cell_b = base.fw6(21)
    f_emo_lbl = base.fw6(20)
    f_emo_qt = base.fw3(18)
    f_axis = base.fw3(18)

    def col_x0(c: int) -> int:
        return PAD + INNER_PAD + LEFT_W + GAP + c * (COL_W + GAP)

    def col_x1(c: int) -> int:
        return col_x0(c) + COL_W

    left_x0 = PAD + INNER_PAD
    left_x1 = left_x0 + LEFT_W

    # 预先测量各动态行高度，保证绝不重叠或裁切
    banner_h = 92

    diags = "；".join(meta.get("diagnoses") or [])
    dossier_lines_raw = [
        f"患者：{meta.get('patientName', '')}（{meta.get('gender', '')}，{meta.get('age', '')}岁） ／ 床号：{meta.get('bedNo', '')} ／ 主管医生：{meta.get('doctor', '')} ／ 责任护士：{meta.get('assignedNurseName', '')} ／ 药物过敏史：{meta.get('allergies', '无')}",
        f"临床诊断：{diags} ／ 主诉：{meta.get('chiefComplaint', '')}",
        f"既往史与主要检查：{meta.get('pastHistory', '')}；{meta.get('keyExams', '')}",
    ]
    dossier_wrapped: list[str] = []
    for raw_ln in dossier_lines_raw:
        dossier_wrapped.extend(_wrap_lines_px(raw_ln, f_dossier, GRID_W - 44))
    dossier_h = 28 + len(dossier_wrapped) * 32

    macro_h = 64
    sub_h = 84
    dur_h = 54

    # 诊疗内容 3 行动态测高
    tr_rows = max(3, int((matrix.get("treatmentGrid") or {}).get("rows") or 3))
    tr_heights = [76] * tr_rows
    for cell_info in treatment_cells:
        c1, c2 = int(cell_info["colStart"]), int(cell_info["colEnd"])
        r1, r2 = int(cell_info["rowStart"]), int(cell_info["rowEnd"])
        w = col_x1(c2) - col_x0(c1) - 28
        lines = _wrap_lines_px(str(cell_info.get("text") or ""), f_cell, w)
        need_h = len(lines) * 30 + 26
        span_r = max(1, r2 - r1 + 1)
        per_r = math.ceil((need_h - GAP * (span_r - 1)) / span_r)
        for rr in range(r1, min(tr_rows, r2 + 1)):
            tr_heights[rr] = max(tr_heights[rr], per_r)

    # 症状管理 3 轨
    sym_tracks = max(3, int((matrix.get("symptomBars") or {}).get("tracks") or 3))
    sym_heights = [54] * sym_tracks
    for bar in symptom_items:
        ti = min(sym_tracks - 1, max(0, int(bar.get("track", 0))))
        w = col_x1(int(bar["colEnd"])) - col_x0(int(bar["colStart"])) - 28
        lines = _wrap_lines_px(str(bar.get("label") or ""), f_cell_b, w)
        sym_heights[ti] = max(sym_heights[ti], len(lines) * 28 + 24)

    # 患者需求测高
    need_h = 110
    for blk in patient_needs:
        w = col_x1(int(blk["colEnd"])) - col_x0(int(blk["colStart"])) - 28
        h_sum = 0
        items = blk.get("items") or []
        for it in items:
            lns = _wrap_lines_px(str(it), f_cell, w)
            h_sum += len(lns) * 28 + 22
        h_sum += max(0, len(items) - 1) * 8
        need_h = max(need_h, h_sum)

    # 情绪曲线区固定高
    emo_h = 350

    # 困难测高
    diff_h = 110
    for blk in difficulties:
        w = col_x1(int(blk["colEnd"])) - col_x0(int(blk["colStart"])) - 28
        h_sum = 0
        items = blk.get("items") or []
        for it in items:
            lns = _wrap_lines_px(str(it), f_cell, w)
            h_sum += len(lns) * 28 + 22
        h_sum += max(0, len(items) - 1) * 8
        diff_h = max(diff_h, h_sum)

    # 交互事件三子行测高（统一医疗蓝白风格）
    stakeholder_specs = [
        ("family", "家人亲友", "#F0F6FB", "#CDE0EE", "#111827"),
        ("medical", "医护人员", "#F0F6FB", "#CDE0EE", "#111827"),
        ("others", "其他人员", "#F0F6FB", "#CDE0EE", "#111827"),
    ]
    st_group_row_heights: dict[str, list[int]] = {}
    inter_total_h = 0
    for g_idx, (key, _, _, _, _) in enumerate(stakeholder_specs):
        items = stakeholders.get(key) or []
        n_rows = max(1, max((int(it.get("row", 0)) for it in items), default=0) + 1)
        rhs = [56] * n_rows
        for bar in items:
            ri = min(n_rows - 1, max(0, int(bar.get("row", 0))))
            w = col_x1(int(bar["colEnd"])) - col_x0(int(bar["colStart"])) - 28
            lns = _wrap_lines_px(str(bar.get("label") or ""), f_cell_b, w)
            rhs[ri] = max(rhs[ri], len(lns) * 28 + 24)
        st_group_row_heights[key] = rhs
        inter_total_h += sum(rhs) + max(0, n_rows - 1) * GAP
        if g_idx < len(stakeholder_specs) - 1:
            inter_total_h += GAP

    body_h = (
        INNER_PAD
        + dossier_h + 24
        + macro_h + GAP + sub_h + 14
        + dur_h + 14
        + sum(tr_heights) + GAP * (tr_rows - 1) + 14
        + sum(sym_heights) + GAP * (sym_tracks - 1) + 14
        + need_h + 14
        + emo_h + 14
        + diff_h + 14
        + inter_total_h
        + INNER_PAD
    )
    IMG_H = PAD + banner_h + body_h + PAD

    img = Image.new("RGB", (IMG_W, IMG_H), _rgb("#F2F7FB"))
    draw = ImageDraw.Draw(img)

    # 卡片主体白底 + 医疗蓝顶边
    card_x0, card_y0 = PAD, PAD
    card_x1, card_y1 = PAD + CARD_W, PAD + banner_h + body_h
    _rrect(draw, (card_x0, card_y0, card_x1, card_y1), 16, fill=(255, 255, 255), outline=_rgb("#CDE0EE"), width=2)
    draw.rectangle((card_x0, card_y0, card_x1, card_y0 + 8), fill=_rgb("#0076A9"))
    draw.line((card_x0, card_y0 + banner_h, card_x1, card_y0 + banner_h), fill=_rgb("#CDE0EE"), width=2)
    draw.text((card_x0 + INNER_PAD, card_y0 + 28), f"{meta.get('patientName', '患者')} 全周期旅程泳道矩阵表", font=f_banner, fill=_rgb("#111827"))

    y = card_y0 + banner_h + INNER_PAD

    # 1. 患者临床档案条
    _rrect(draw, (left_x0, y, left_x0 + GRID_W, y + dossier_h), 10, fill=_rgb("#F5F9FD"), outline=_rgb("#CDE0EE"), width=2)
    draw.rectangle((left_x0, y + 2, left_x0 + 6, y + dossier_h - 2), fill=_rgb("#0076A9"))
    dy = y + 16
    for ln in dossier_wrapped:
        draw.text((left_x0 + 24, dy), ln, font=f_dossier, fill=_rgb("#111827"))
        dy += 32
    y += dossier_h + 24

    # 2. 合并表头「阶段」
    stage_y0 = y
    stage_y1 = y + macro_h + GAP + sub_h
    _rrect(draw, (left_x0, stage_y0, left_x1, stage_y1), 8, fill=_rgb("#F0F6FB"), outline=_rgb("#CDE0EE"), width=2)
    _draw_centered_text(draw, (left_x0, stage_y0, left_x1, stage_y1), ["阶段"], f_lane, _rgb("#111827"))

    for ms in macro_stages:
        x0 = col_x0(int(ms["colStart"]))
        x1 = col_x1(int(ms["colEnd"]))
        bg = _rgb(MACRO_TONE_HEX.get(str(ms.get("tone")), "#E8F3FA"))
        _rrect(draw, (x0, stage_y0, x1, stage_y0 + macro_h), 8, fill=bg, outline=_rgb("#CDE0EE"), width=2)
        draw.line((x0 + 2, stage_y0 + macro_h - 2, x1 - 2, stage_y0 + macro_h - 2), fill=_rgb("#005B87" if ms.get("tone") == "alert" else "#0076A9"), width=4)
        lbl = str(ms.get("title") or "") + ("  [危重期]" if ms.get("tone") == "alert" else "")
        _draw_centered_text(draw, (x0, stage_y0, x1, stage_y0 + macro_h), [lbl], f_macro, _rgb("#111827"))

    sub_y0 = stage_y0 + macro_h + GAP
    sub_y1 = sub_y0 + sub_h
    for idx, sub in enumerate(sub_stages):
        x0, x1 = col_x0(idx), col_x1(idx)
        _rrect(draw, (x0, sub_y0, x1, sub_y1), 8, fill=_rgb("#F6FAFD"), outline=_rgb("#DBE6EF"), width=2)
        name_txt = str(sub.get("name") or "")
        dt_txt = str(sub.get("dateLabel") or "")
        nw, nh = _text_size(name_txt, f_sub)
        dw, dh = _text_size(dt_txt, f_date)
        draw.text((x0 + max(8, (x1 - x0 - nw) // 2), sub_y0 + 14), name_txt, font=f_sub, fill=_rgb("#111827"))
        draw.text((x0 + max(8, (x1 - x0 - dw) // 2), sub_y0 + 14 + nh + 8), dt_txt, font=f_date, fill=_rgb("#4B5563"))

    y = stage_y1 + 14

    # 3. 时长行
    _rrect(draw, (left_x0, y, left_x1, y + dur_h), 8, fill=_rgb("#F0F6FB"), outline=_rgb("#CDE0EE"), width=2)
    _draw_centered_text(draw, (left_x0, y, left_x1, y + dur_h), ["时长"], f_lane, _rgb("#111827"))
    for dur in durations:
        x0, x1 = col_x0(int(dur["colStart"])), col_x1(int(dur["colEnd"]))
        _rrect(draw, (x0, y, x1, y + dur_h), 8, fill=(255, 255, 255), outline=_rgb("#DBE6EF"), width=2)
        _draw_centered_text(draw, (x0, y, x1, y + dur_h), [str(dur.get("label") or "")], f_cell_b, _rgb("#111827"))
    y += dur_h + 14

    # 4. 诊疗内容
    tr_y0 = y
    tr_row_tops: list[int] = []
    cur_ty = tr_y0
    for rh in tr_heights:
        tr_row_tops.append(cur_ty)
        cur_ty += rh + GAP
    tr_y1 = cur_ty - GAP
    _rrect(draw, (left_x0, tr_y0, left_x1, tr_y1), 8, fill=_rgb("#F0F6FB"), outline=_rgb("#CDE0EE"), width=2)
    _draw_centered_text(draw, (left_x0, tr_y0, left_x1, tr_y1), ["诊疗内容"], f_lane, _rgb("#111827"))

    for cell_info in treatment_cells:
        c1, c2 = int(cell_info["colStart"]), int(cell_info["colEnd"])
        r1, r2 = int(cell_info["rowStart"]), int(cell_info["rowEnd"])
        x0, x1 = col_x0(c1), col_x1(c2)
        cy0 = tr_row_tops[r1]
        cy1 = tr_row_tops[r2] + tr_heights[r2]
        emph = bool(cell_info.get("emphasis"))
        bg = _rgb("#F5FAFF" if emph else "#FFFFFF")
        ol = _rgb("#DBE6EF")
        fg = _rgb("#111827")
        fnt = f_cell_b if emph else f_cell
        _rrect(draw, (x0, cy0, x1, cy1), 8, fill=bg, outline=ol, width=2)
        if emph:
            draw.rectangle((x0, cy0 + 2, x0 + 6, cy1 - 2), fill=_rgb("#0076A9"))
        lns = _wrap_lines_px(str(cell_info.get("text") or ""), fnt, x1 - x0 - 28)
        _draw_centered_text(draw, (x0, cy0, x1, cy1), lns, fnt, fg, line_gap=7, align="center" if c2 > c1 else "left", pad_x=16)
    y = tr_y1 + 14

    # 5. 症状管理
    sym_y0 = y
    sym_tops: list[int] = []
    cur_sy = sym_y0
    for rh in sym_heights:
        sym_tops.append(cur_sy)
        cur_sy += rh + GAP
    sym_y1 = cur_sy - GAP
    _rrect(draw, (left_x0, sym_y0, left_x1, sym_y1), 8, fill=_rgb("#F0F6FB"), outline=_rgb("#CDE0EE"), width=2)
    _draw_centered_text(draw, (left_x0, sym_y0, left_x1, sym_y1), ["症状管理"], f_lane, _rgb("#111827"))

    for bar in symptom_items:
        ti = min(sym_tracks - 1, max(0, int(bar.get("track", 0))))
        x0, x1 = col_x0(int(bar["colStart"])), col_x1(int(bar["colEnd"]))
        by0, by1 = sym_tops[ti], sym_tops[ti] + sym_heights[ti]
        tone = str(bar.get("tone") or "calm")
        bg = _rgb("#F5FAFF" if tone == "alert" else "#FFFFFF")
        bar_col = _rgb("#005B87" if tone == "alert" else ("#4A9EC7" if tone == "warm" else "#BDD9EC"))
        fnt = f_cell_b if tone == "alert" else f_cell
        _rrect(draw, (x0, by0, x1, by1), 8, fill=bg, outline=_rgb("#DBE6EF"), width=2)
        draw.rectangle((x0, by0 + 2, x0 + 6, by1 - 2), fill=bar_col)
        lns = _wrap_lines_px(str(bar.get("label") or ""), fnt, x1 - x0 - 28)
        _draw_centered_text(draw, (x0, by0, x1, by1), lns, fnt, _rgb("#111827"), line_gap=6, align="center")
    y = sym_y1 + 14

    # 6. 患者需求
    _rrect(draw, (left_x0, y, left_x1, y + need_h), 8, fill=_rgb("#F0F6FB"), outline=_rgb("#CDE0EE"), width=2)
    _draw_centered_text(draw, (left_x0, y, left_x1, y + need_h), ["患者需求"], f_lane, _rgb("#111827"))
    for blk in patient_needs:
        x0, x1 = col_x0(int(blk["colStart"])), col_x1(int(blk["colEnd"]))
        items = blk.get("items") or []
        ny = y
        for it in items:
            lns = _wrap_lines_px(str(it), f_cell, x1 - x0 - 28)
            ih = len(lns) * 28 + 22
            _rrect(draw, (x0, ny, x1, ny + ih), 8, fill=(255, 255, 255), outline=_rgb("#DBE6EF"), width=2)
            _draw_centered_text(draw, (x0, ny, x1, ny + ih), lns, f_cell, _rgb("#111827"), line_gap=6, align="left", pad_x=14)
            ny += ih + 8
    y += need_h + 14

    # 7. 情绪曲线泳道（1.0–5.0 平滑三次贝塞尔曲线 + 医疗蓝线性表情 + 纯黑文字）
    emo_y0, emo_y1 = y, y + emo_h
    _rrect(draw, (left_x0, emo_y0, left_x1, emo_y1), 8, fill=_rgb("#F0F6FB"), outline=_rgb("#CDE0EE"), width=2)
    _draw_centered_text(draw, (left_x0, emo_y0, left_x1, emo_y1 - 24), ["情绪"], f_lane, _rgb("#111827"))
    _draw_centered_text(draw, (left_x0, emo_y0 + 28, left_x1, emo_y1), ["（1–5分）"], f_lane_sub, _rgb("#4B5563"))

    chart_x0, chart_x1 = col_x0(0), col_x1(total_cols - 1)
    _rrect(draw, (chart_x0, emo_y0, chart_x1, emo_y1), 8, fill=(255, 255, 255), outline=_rgb("#DBE6EF"), width=2)

    plot_top = emo_y0 + 96
    plot_bot = emo_y1 - 92
    for lv in (1, 2, 3, 4, 5):
        gy = int(round(plot_bot - ((lv - 1) / 4.0) * (plot_bot - plot_top)))
        draw.line((chart_x0 + 46, gy, chart_x1 - 18, gy), fill=_rgb("#E6EFF6"), width=2)
        draw.text((chart_x0 + 18, gy - 11), str(lv), font=f_axis, fill=_rgb("#4B5563"))

    em_pts: list[tuple[int, int, dict[str, Any]]] = []
    for em in emotions:
        c = int(em.get("colPos", 0))
        px = (col_x0(c) + col_x1(c)) // 2
        sc = max(1.0, min(5.0, float(em.get("score", 3.0))))
        py = int(round(plot_bot - ((sc - 1.0) / 4.0) * (plot_bot - plot_top)))
        em_pts.append((px, py, em))

    # 绘制平滑三次贝塞尔情绪曲线
    if len(em_pts) >= 2:
        curve_pts: list[tuple[float, float]] = []
        for i in range(len(em_pts) - 1):
            x0p, y0p, _ = em_pts[i]
            x1p, y1p, _ = em_pts[i + 1]
            mx = (x0p + x1p) / 2.0
            for step in range(21):
                t = step / 20.0
                mt = 1.0 - t
                bx = (mt ** 3) * x0p + 3 * (mt ** 2) * t * mx + 3 * mt * (t ** 2) * mx + (t ** 3) * x1p
                by = (mt ** 3) * y0p + 3 * (mt ** 2) * t * y0p + 3 * mt * (t ** 2) * y1p + (t ** 3) * y1p
                curve_pts.append((bx, by))
        draw.line(curve_pts, fill=_rgb("#0076A9"), width=4, joint="curve")

    for px, py, em in em_pts:
        mood = str(em.get("mood") or "neutral")
        _draw_vector_mood_face(draw, px, py, mood, r=22)
        lbl_txt = f"{em.get('label', '')}（{float(em.get('score', 3.0)):.1f}）"
        qt_txt = str(em.get("quote") or "")
        put_top = (em.get("labelPosition") == "top" and py > emo_y0 + 106) or (py > emo_y1 - 110)
        lw, lh = _text_size(lbl_txt, f_emo_lbl)
        qw, qh = _text_size(qt_txt, f_emo_qt)
        if put_top:
            draw.text((px - lw // 2, py - 28 - lh), lbl_txt, font=f_emo_lbl, fill=_rgb("#111827"))
            if qt_txt:
                draw.text((px - qw // 2, py - 32 - lh - qh), qt_txt, font=f_emo_qt, fill=_rgb("#374151"))
        else:
            draw.text((px - lw // 2, py + 28), lbl_txt, font=f_emo_lbl, fill=_rgb("#111827"))
            if qt_txt:
                draw.text((px - qw // 2, py + 32 + lh), qt_txt, font=f_emo_qt, fill=_rgb("#374151"))
    y = emo_y1 + 14

    # 8. 困难
    _rrect(draw, (left_x0, y, left_x1, y + diff_h), 8, fill=_rgb("#F0F6FB"), outline=_rgb("#CDE0EE"), width=2)
    _draw_centered_text(draw, (left_x0, y, left_x1, y + diff_h), ["困难"], f_lane, _rgb("#111827"))
    for blk in difficulties:
        x0, x1 = col_x0(int(blk["colStart"])), col_x1(int(blk["colEnd"]))
        items = blk.get("items") or []
        dy2 = y
        for df in items:
            lns = _wrap_lines_px(str(df), f_cell, x1 - x0 - 28)
            ih = len(lns) * 28 + 22
            _rrect(draw, (x0, dy2, x1, dy2 + ih), 8, fill=(255, 255, 255), outline=_rgb("#DBE6EF"), width=2)
            _draw_centered_text(draw, (x0, dy2, x1, dy2 + ih), lns, f_cell, _rgb("#111827"), line_gap=6, align="left", pad_x=14)
            dy2 += ih + 8
    y += diff_h + 14

    # 9. 交互事件（左侧竖排大单元格 + 家人亲友 / 医护人员 / 其他人员 三子行）
    inter_y0 = y
    inter_y1 = inter_y0 + inter_total_h
    _rrect(draw, (left_x0, inter_y0, left_x0 + INTER_G_W, inter_y1), 8, fill=_rgb("#F0F6FB"), outline=_rgb("#CDE0EE"), width=2)
    _draw_centered_text(draw, (left_x0, inter_y0, left_x0 + INTER_G_W, inter_y1), ["交", "互", "事", "件"], f_lane, _rgb("#111827"), line_gap=10)

    sub_x0 = left_x0 + INTER_G_W + GAP
    sub_x1 = sub_x0 + INTER_S_W
    cur_iy = inter_y0
    for key, label, bg_hex, bdr_hex, fg_hex in stakeholder_specs:
        rhs = st_group_row_heights[key]
        grp_h = sum(rhs) + max(0, len(rhs) - 1) * GAP
        bg, ol, fg = _rgb(bg_hex), _rgb(bdr_hex), _rgb(fg_hex)
        _rrect(draw, (sub_x0, cur_iy, sub_x1, cur_iy + grp_h), 8, fill=bg, outline=ol, width=2)
        _draw_centered_text(draw, (sub_x0, cur_iy, sub_x1, cur_iy + grp_h), [label], f_cell_b, fg)

        row_tops: list[int] = []
        ry = cur_iy
        for rh in rhs:
            row_tops.append(ry)
            ry += rh + GAP

        for bar in (stakeholders.get(key) or []):
            ri = min(len(rhs) - 1, max(0, int(bar.get("row", 0))))
            x0, x1 = col_x0(int(bar["colStart"])), col_x1(int(bar["colEnd"]))
            by0, by1 = row_tops[ri], row_tops[ri] + rhs[ri]
            _rrect(draw, (x0, by0, x1, by1), 8, fill=(255, 255, 255), outline=_rgb("#DBE6EF"), width=2)
            lns = _wrap_lines_px(str(bar.get("label") or ""), f_cell, x1 - x0 - 26)
            _draw_centered_text(draw, (x0, by0, x1, by1), lns, f_cell, fg, line_gap=6, align="center")
        cur_iy += grp_h + GAP

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
