import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  LayoutList,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import { PatientRecord, apiRequest } from '../api';

interface SwimlaneMatrixViewProps {
  patient: PatientRecord;
  highlightedNodeId: string | null;
  onJumpMapNode: (nodeId: string) => void;
}

interface MatrixMacroStage {
  id: string;
  stage: number;
  title: string;
  tone: 'teal-1' | 'teal-2' | 'teal-3' | 'teal-4' | 'alert';
  colStart: number;
  colEnd: number;
  colSpan: number;
}

interface MatrixSubStage {
  id: string;
  name: string;
  dateLabel: string;
  linkedNodeId: string;
  reviewStatus?: string;
}

interface MatrixTreatmentCell {
  rowStart: number;
  rowEnd: number;
  colStart: number;
  colEnd: number;
  text: string;
  emphasis?: boolean;
}

interface MatrixSymptomBar {
  track: number;
  colStart: number;
  colEnd: number;
  tone: 'warm' | 'alert' | 'calm';
  label: string;
}

interface MatrixEmotionPoint {
  colPos: number;
  score: number;
  mood:
    | 'distressed'
    | 'anxious'
    | 'worried'
    | 'tired'
    | 'neutral'
    | 'relieved'
    | 'hopeful'
    | 'reassured'
    | 'happy';
  label: string;
  quote: string;
  labelPosition: 'top' | 'bottom';
  linkedNodeId: string;
}

interface MatrixStakeholderBar {
  row: number;
  colStart: number;
  colEnd: number;
  label: string;
}

interface StructuredMatrixPayload {
  schemaVersion: string;
  granularity: 'compact' | 'daily';
  provenanceMode: 'clinical' | 'research';
  meta: {
    patientId: string;
    patientName: string;
    gender: string;
    age: number | string;
    bedNo: string;
    doctor: string;
    assignedNurseName: string;
    allergies: string;
    diagnoses: string[];
    chiefComplaint: string;
    pastHistory: string;
    keyExams: string;
    subtitle: string;
    dataProvenanceNote: string;
  };
  macroStages: MatrixMacroStage[];
  subStages: MatrixSubStage[];
  durations: Array<{ colStart: number; colEnd: number; label: string }>;
  treatmentGrid: { rows: number; cells: MatrixTreatmentCell[] };
  symptomBars: { tracks: number; items: MatrixSymptomBar[] };
  patientNeeds: Array<{ colStart: number; colEnd: number; items: string[] }>;
  emotions: MatrixEmotionPoint[];
  difficulties: Array<{ colStart: number; colEnd: number; items: string[] }>;
  stakeholders: {
    family: MatrixStakeholderBar[];
    medical: MatrixStakeholderBar[];
    others: MatrixStakeholderBar[];
  };
}

interface SwimlaneQaReport {
  rulesVersion: string;
  passedCount: number;
  totalCount: number;
  allPassed: boolean;
  checks: Array<{ id: string; title: string; passed: boolean; detail: string }>;
}

interface SwimlaneManualPayload {
  version: string;
  title: string;
  keyRules: Array<{ id: number; title: string; desc: string }>;
}

const MACRO_TONE_BG: Record<MatrixMacroStage['tone'], string> = {
  'teal-1': '#3D7E8A',
  'teal-2': '#2F6F82',
  'teal-3': '#26617A',
  'teal-4': '#1E876C',
  alert: '#B84234',
};

const MOOD_COLORS: Record<MatrixEmotionPoint['mood'], string> = {
  distressed: '#C93B2B',
  anxious: '#DE4E31',
  worried: '#D67B28',
  tired: '#9E7342',
  neutral: '#64748B',
  relieved: '#2C8A99',
  hopeful: '#1E876C',
  reassured: '#187B5E',
  happy: '#138A63',
};

/** 9 类法定情绪矢量表情圆标（严禁使用 emoji） */
const renderMoodFaceSvg = (cx: number, cy: number, mood: MatrixEmotionPoint['mood']) => {
  const col = MOOD_COLORS[mood] || '#2C8A99';
  const r = 13;
  let mouth: React.ReactNode = <line x1={cx - 4.5} y1={cy + 4.5} x2={cx + 4.5} y2={cy + 4.5} stroke={col} strokeWidth="1.8" strokeLinecap="round" />;
  if (mood === 'distressed' || mood === 'anxious') {
    mouth = <path d={`M ${cx - 5} ${cy + 6.5} Q ${cx} ${cy + 1.5} ${cx + 5} ${cy + 6.5}`} fill="none" stroke={col} strokeWidth="1.8" strokeLinecap="round" />;
  } else if (mood === 'worried' || mood === 'tired') {
    mouth = <path d={`M ${cx - 4.5} ${cy + 5.5} Q ${cx} ${cy + 3} ${cx + 4.5} ${cy + 5.5}`} fill="none" stroke={col} strokeWidth="1.7" strokeLinecap="round" />;
  } else if (mood === 'relieved' || mood === 'hopeful') {
    mouth = <path d={`M ${cx - 4.5} ${cy + 3.5} Q ${cx} ${cy + 7} ${cx + 4.5} ${cy + 3.5}`} fill="none" stroke={col} strokeWidth="1.8" strokeLinecap="round" />;
  } else if (mood === 'reassured' || mood === 'happy') {
    mouth = <path d={`M ${cx - 5.5} ${cy + 2.8} Q ${cx} ${cy + 8.5} ${cx + 5.5} ${cy + 2.8}`} fill="none" stroke={col} strokeWidth="2" strokeLinecap="round" />;
  }
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#ffffff" stroke={col} strokeWidth="2.2" />
      <circle cx={cx - 4.2} cy={cy - 2.6} r={1.6} fill={col} />
      <circle cx={cx + 4.2} cy={cy - 2.6} r={1.6} fill={col} />
      {mouth}
    </g>
  );
};

/** 生成平滑三次贝塞尔路径 */
function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export const SwimlaneMatrixView: React.FC<SwimlaneMatrixViewProps> = ({
  patient,
  highlightedNodeId,
  onJumpMapNode,
}) => {
  // 固定采用「住院逐日全展开」实时视图，确保住院期间每一天都完整入表
  const granularity = 'daily' as const;
  const provenance = 'clinical' as const;
  const [matrix, setMatrix] = useState<StructuredMatrixPayload | null>(null);
  const [qa, setQa] = useState<SwimlaneQaReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const [activePanel, setActivePanel] = useState<'none' | 'qa' | 'rules'>('none');
  const [manual, setManual] = useState<SwimlaneManualPayload | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<'xlsx' | 'csv' | 'png' | null>(null);
  const exportWrapRef = useRef<HTMLDivElement | null>(null);
  const [mobileViewMode, setMobileViewMode] = useState<'card' | 'table'>('card');
  const [selectedColIdx, setSelectedColIdx] = useState<number>(0);
  const [metaExpanded, setMetaExpanded] = useState<boolean>(false);

  // 细粒度数据签名：任何护理日志上传、节点编辑、患者/亲属提交心情或随访都会触发实时自动重算入表
  const realtimeDataSig = [
    patient.id,
    patient.reviewState.lastUpdatedAt,
    patient.dailyBriefs.length,
    patient.postDischargeLogs.length,
    patient.blessings.length,
    ...patient.journeyNodes.map(
      (n) => `${n.id}:${n.date}:${n.badge}:${n.moodScore}:${n.spo2 ?? ''}:${n.reviewStatus ?? ''}`
    ),
  ].join('|');

  const inpatientDaysCount = patient.journeyNodes.filter((n) => n.stage === 3).length;

  const loadMatrix = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        matrix: StructuredMatrixPayload;
        qa: SwimlaneQaReport;
      }>(
        `/api/patients/${encodeURIComponent(patient.id)}/swimlane-matrix?granularity=${granularity}&provenance=${provenance}`
      );
      if (res.ok) {
        setMatrix(res.matrix);
        setQa(res.qa);
        const now = new Date();
        setLastSyncedAt(
          `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
        );
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : '加载结构化泳道矩阵失败');
    } finally {
      setLoading(false);
    }
  }, [patient.id, realtimeDataSig, granularity, provenance]);

  useEffect(() => {
    void loadMatrix();
  }, [loadMatrix]);

  // 高亮锚定节点变化或切换患者时，同步定位手机逐日视图到对应列
  useEffect(() => {
    if (!matrix || matrix.subStages.length === 0) return;
    if (highlightedNodeId) {
      const matchIdx = matrix.subStages.findIndex((s) => s.linkedNodeId === highlightedNodeId);
      if (matchIdx >= 0) {
        setSelectedColIdx(matchIdx);
        return;
      }
    }
    setSelectedColIdx((prev) => (prev < matrix.subStages.length ? prev : 0));
  }, [matrix, highlightedNodeId]);

  useEffect(() => {
    if (activePanel === 'rules' && !manual) {
      apiRequest<{ ok: boolean } & SwimlaneManualPayload>('/api/rules/swimlane-manual')
        .then((res) => {
          if (res.ok) setManual(res);
        })
        .catch(() => {});
    }
  }, [activePanel, manual]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen]);

  const handleExportFormat = async (fmt: 'xlsx' | 'csv' | 'png') => {
    if (!matrix || exportingFormat) return;
    setExportMenuOpen(false);
    setExportingFormat(fmt);
    setErrorMsg('');
    try {
      const url = `/api/patients/${encodeURIComponent(patient.id)}/swimlane-matrix/export?format=${fmt}&granularity=${granularity}&provenance=${provenance}`;
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) {
        let msg = `导出失败（HTTP ${res.status}）`;
        try {
          const raw = await res.text();
          if (raw) {
            const parsed = JSON.parse(raw) as { detail?: string };
            if (parsed.detail) msg = parsed.detail;
          }
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `${patient.name}_全周期旅程泳道矩阵.${fmt}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '导出泳道矩阵失败，请稍后重试');
    } finally {
      setExportingFormat(null);
    }
  };

  const totalCols = matrix?.subStages.length ?? 0;
  // 左列总宽桌面 144px / 手机宽表 76px（交互事件区严格像素对齐：grp + 5px + sub = left）
  const gridColsStyle = `var(--sl-left-w, 144px) repeat(${Math.max(1, totalCols)}, minmax(110px, 1fr))`;
  const interactionSubGridColsStyle = `var(--sl-sub-w, 97px) repeat(${Math.max(1, totalCols)}, minmax(110px, 1fr))`;

  // 手机逐日卡片视图当前选中列的全部泳道数据切片
  const safeColIdx = Math.min(selectedColIdx, Math.max(0, totalCols - 1));
  const activeSubStage = matrix?.subStages[safeColIdx] ?? null;
  const activeMacroStage =
    matrix?.macroStages.find((ms) => safeColIdx >= ms.colStart && safeColIdx <= ms.colEnd) ?? null;
  const activeDuration =
    matrix?.durations.find((d) => safeColIdx >= d.colStart && safeColIdx <= d.colEnd) ?? null;
  const activeTreatments = (matrix?.treatmentGrid.cells ?? []).filter(
    (c) => safeColIdx >= c.colStart && safeColIdx <= c.colEnd
  );
  const activeSymptoms = (matrix?.symptomBars.items ?? []).filter(
    (b) => safeColIdx >= b.colStart && safeColIdx <= b.colEnd
  );
  const activeNeeds = (matrix?.patientNeeds ?? [])
    .filter((blk) => safeColIdx >= blk.colStart && safeColIdx <= blk.colEnd)
    .flatMap((blk) => blk.items);
  const activeDifficulties = (matrix?.difficulties ?? [])
    .filter((blk) => safeColIdx >= blk.colStart && safeColIdx <= blk.colEnd)
    .flatMap((blk) => blk.items);
  const activeEmotion = (() => {
    const ems = matrix?.emotions ?? [];
    if (ems.length === 0) return null;
    const exact = ems.find((e) => Math.round(e.colPos) === safeColIdx);
    if (exact) return exact;
    return ems.reduce((best, cur) =>
      Math.abs(cur.colPos - safeColIdx) < Math.abs(best.colPos - safeColIdx) ? cur : best
    );
  })();
  const activeFamilyEvents = (matrix?.stakeholders.family ?? []).filter(
    (b) => safeColIdx >= b.colStart && safeColIdx <= b.colEnd
  );
  const activeMedicalEvents = (matrix?.stakeholders.medical ?? []).filter(
    (b) => safeColIdx >= b.colStart && safeColIdx <= b.colEnd
  );
  const activeOtherEvents = (matrix?.stakeholders.others ?? []).filter(
    (b) => safeColIdx >= b.colStart && safeColIdx <= b.colEnd
  );
  const activeSubClickable =
    Boolean(activeSubStage?.linkedNodeId) &&
    !activeSubStage!.linkedNodeId.startsWith('placeholder_') &&
    !activeSubStage!.linkedNodeId.startsWith('unrecorded_');

  const svgW = Math.max(880, totalCols * 124);
  const svgH = 198;
  const emPoints = (matrix?.emotions ?? []).map((em) => {
    const x = Math.round(((em.colPos + 0.5) / Math.max(1, totalCols)) * (svgW - 44) + 34);
    const y = Math.round(150 - ((em.score - 1) / 4) * 96);
    return { x, y, em };
  });
  const smoothCurve = buildSmoothPath(emPoints);

  return (
    <section className="sk-band-sand no-print">
      <div className="sk-container">
        {/* 标题与实时逐日同步标识 */}
        <div className="sk-section-header" style={{ marginBottom: 14 }}>
          <div>
            <h2 className="sk-section-title">患者全周期旅程泳道矩阵表（住院逐日实时更新）</h2>
            <p className="sk-section-sub">
              住院期间每日完整入表，由科室病历建档、责任护士查房日志与患者/家属记录自动同步制表；支持点击任意日期列双向跳转旅程地图
            </p>
          </div>
          <span className="src-badge clinician">
            <Lock size={12} />
            临床内部专业视图（患者与家属端严格隐藏）
          </span>
        </div>

        {/* 实时自动更新与住院逐日覆盖状态条 */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 12,
            padding: '10px 15px',
            borderRadius: 11,
            background: '#edf8f4',
            border: '1px solid #bce2d4',
            fontSize: 13,
            color: '#155745',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                background: '#1E876C',
                boxShadow: '0 0 0 4px rgba(30, 135, 108, 0.2)',
                flexShrink: 0,
              }}
              aria-hidden="true"
            />
            <strong>实时自动同步入表</strong>
            <span>
              住院期间已逐日覆盖 <strong className="num-tabular">{inpatientDaysCount}</strong> 天（每日 1 列不遗漏），任何新增查房日志、心情与随访数据提交后自动即时刷新矩阵
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {lastSyncedAt && (
              <span className="num-tabular" style={{ fontSize: 12, color: '#2b6f5c' }}>
                最近同步 {lastSyncedAt}
              </span>
            )}
            <button
              type="button"
              className="a3-tool-btn"
              style={{ minHeight: 28, padding: '3px 10px', fontSize: 12, borderColor: '#86c8b2', color: '#155745' }}
              onClick={() => void loadMatrix()}
            >
              立即刷新
            </button>
          </div>
        </div>

        {/* 控制工具条：住院逐日视图 + 质检 + 规则手册 + 导出 JSON */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 14,
            padding: '10px 14px',
            background: '#ffffff',
            border: '1px solid #d8e0e8',
            borderRadius: 12,
          }}
        >
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0278C7' }}>
              住院逐日完整视图
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {qa && (
              <button
                type="button"
                className={`a3-tool-btn ${activePanel === 'qa' ? 'active' : ''}`}
                style={{
                  borderColor: qa.allPassed ? '#1E876C' : '#d98218',
                  color: qa.allPassed ? '#166a54' : '#9a5408',
                }}
                onClick={() => setActivePanel((p) => (p === 'qa' ? 'none' : 'qa'))}
              >
                {qa.allPassed ? <ShieldCheck size={14} /> : <AlertTriangle size={14} />}
                <span className="num-tabular">
                  矩阵质检 {qa.passedCount}/{qa.totalCount}
                </span>
              </button>
            )}

            <button
              type="button"
              className={`a3-tool-btn ${activePanel === 'rules' ? 'active' : ''}`}
              onClick={() => setActivePanel((p) => (p === 'rules' ? 'none' : 'rules'))}
            >
              <BookOpen size={14} />
              泳道规则 V2.0
            </button>

            <div className="swimlane-export-wrap" ref={exportWrapRef}>
              <button
                type="button"
                className={`a3-tool-btn ${exportMenuOpen ? 'active' : ''}`}
                disabled={!matrix || Boolean(exportingFormat)}
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((v) => !v)}
              >
                {exportingFormat ? <Loader2 size={14} className="spin-icon" /> : <Download size={14} />}
                <span>{exportingFormat ? `正在导出 ${exportingFormat.toUpperCase()}...` : '导出'}</span>
                <ChevronDown size={13} style={{ marginLeft: 1 }} />
              </button>

              {exportMenuOpen && (
                <div className="swimlane-export-menu" role="menu" aria-label="选择泳道矩阵导出格式">
                  <button
                    type="button"
                    role="menuitem"
                    className="swimlane-export-item"
                    onClick={() => void handleExportFormat('xlsx')}
                  >
                    <FileSpreadsheet size={16} color="#1E876C" style={{ flexShrink: 0 }} />
                    <div>
                      <div className="swimlane-export-item-title">Excel 表格（.xlsx）</div>
                      <div className="swimlane-export-item-desc">保留合并单元格、配色与分栏排版</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="swimlane-export-item"
                    onClick={() => void handleExportFormat('csv')}
                  >
                    <FileText size={16} color="#0278C7" style={{ flexShrink: 0 }} />
                    <div>
                      <div className="swimlane-export-item-title">数据表格（.csv）</div>
                      <div className="swimlane-export-item-desc">UTF-8 通用格式，适配 Excel 与统计分析</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="swimlane-export-item"
                    onClick={() => void handleExportFormat('png')}
                  >
                    <ImageIcon size={16} color="#B84234" style={{ flexShrink: 0 }} />
                    <div>
                      <div className="swimlane-export-item-title">高清长图（.png）</div>
                      <div className="swimlane-export-item-desc">完整列宽无裁切，适合汇报与打印</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 可折叠 1：8 项程序化自动质检报告 */}
        {activePanel === 'qa' && qa && (
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #d8e0e8',
              borderRadius: 12,
              padding: '14px 18px',
              marginBottom: 14,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 14.5, color: '#222' }}>
                泳道矩阵 8 项程序化自动质检（规则 {qa.rulesVersion}）
              </strong>
              <button type="button" className="sk-link-btn" onClick={() => setActivePanel('none')}>
                收起
              </button>
            </div>
            <div className="a3-qa-grid">
              {qa.checks.map((ck) => (
                <div key={ck.id} className={`a3-qa-item ${ck.passed ? 'is-pass' : 'is-warn'}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
                    {ck.passed ? <CheckCircle2 size={14} color="#1E876C" /> : <AlertTriangle size={14} color="#d98218" />}
                    <span>{ck.title}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#556575', marginTop: 4, lineHeight: 1.5 }}>{ck.detail}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 可折叠 2：内置泳道规则手册 V2.0 */}
        {activePanel === 'rules' && (
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #d8e0e8',
              borderRadius: 12,
              padding: '14px 18px',
              marginBottom: 14,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <strong style={{ fontSize: 14.5, color: '#0278C7' }}>
                {manual?.title || 'PCCM 患者旅程泳道矩阵表：文本抽取、多源同步与结构化转换规则（V2.0）'}
              </strong>
              <button type="button" className="sk-link-btn" onClick={() => setActivePanel('none')}>
                收起
              </button>
            </div>
            <div className="swimlane-rules-grid">
              {(manual?.keyRules ?? []).map((r) => (
                <div key={r.id} className="a3-qa-item" style={{ borderLeftColor: '#0278C7' }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#222' }}>
                    {r.id}. {r.title}
                  </div>
                  <div style={{ fontSize: 12, color: '#556575', marginTop: 4, lineHeight: 1.5 }}>{r.desc}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {loading && !matrix ? (
          <div style={{ padding: 48, textAlign: 'center', background: '#fff', borderRadius: 14, border: '1px solid #dfdbd5' }}>
            <Loader2 size={24} color="#0278C7" className="spin-icon" />
            <div style={{ marginTop: 8, color: '#556575' }}>正在按 V2.0 规则构建结构化泳道矩阵并执行 8 项自动质检...</div>
          </div>
        ) : errorMsg ? (
          <div style={{ padding: 28, background: '#fff5f3', border: '1px solid #de4e31', borderRadius: 12, color: '#a62c16' }}>
            {errorMsg}
          </div>
        ) : matrix && (
          <>
            {/* 顶部深青临床表头 */}
            <div className="swimlane-banner-head">
              <strong>{matrix.meta.patientName} 全周期旅程泳道矩阵表</strong>
              <div className="swimlane-mobile-mode-switch" role="tablist" aria-label="手机端泳道浏览模式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileViewMode === 'card'}
                  className={mobileViewMode === 'card' ? 'is-active' : ''}
                  onClick={() => setMobileViewMode('card')}
                >
                  <LayoutList size={13} />
                  逐日卡片
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileViewMode === 'table'}
                  className={mobileViewMode === 'table' ? 'is-active' : ''}
                  onClick={() => setMobileViewMode('table')}
                >
                  <Table2 size={13} />
                  完整宽表
                </button>
              </div>
            </div>

            {/* 外层白卡壳体：档案摘录始终全宽稳固，绝不随宽表横滑被截断 */}
            <div className={`swimlane-shell ${mobileViewMode === 'table' ? 'is-mobile-table' : 'is-mobile-card'}`}>
              {/* 一级忠实临床档案摘录行（独立于横滑区之外，手机端可折叠次要长文本） */}
              <div className="swimlane-meta-card">
                <div className="swimlane-meta-primary">
                  <span>
                    <strong>患者：</strong>
                    {matrix.meta.patientName}（{matrix.meta.gender}，{matrix.meta.age}岁）
                  </span>
                  <span>
                    <strong>床号：</strong>
                    {matrix.meta.bedNo}
                  </span>
                  <span>
                    <strong>医护：</strong>
                    {matrix.meta.doctor} ／ {matrix.meta.assignedNurseName}
                  </span>
                  <span style={{ color: '#DE4E31', fontWeight: 700 }}>
                    药物过敏史：{matrix.meta.allergies}
                  </span>
                </div>
                <div className={`swimlane-meta-extra ${metaExpanded ? 'is-open' : ''}`}>
                  <div>
                    <strong>临床诊断：</strong>
                    {matrix.meta.diagnoses.join('；')} ／ <strong>主诉：</strong>
                    {matrix.meta.chiefComplaint}
                  </div>
                  <div>
                    <strong>既往史与主要检查：</strong>
                    {matrix.meta.pastHistory}；{matrix.meta.keyExams}
                  </div>
                </div>
                <button
                  type="button"
                  className="swimlane-meta-toggle"
                  onClick={() => setMetaExpanded((v) => !v)}
                >
                  {metaExpanded ? '收起诊断与既往史' : '展开临床诊断、主诉与检查摘要'}
                </button>
              </div>

              {/* ================= 手机端默认：清爽逐日卡片视图（桌面端自动隐藏） ================= */}
              {activeSubStage && (
                <div className="swimlane-mobile-cards">
                  {/* 横滑日期/子阶段选择胶囊条 */}
                  <div className="swimlane-day-pills" role="tablist" aria-label="选择住院阶段与日期">
                    {matrix.subStages.map((sub, idx) => {
                      const ms = matrix.macroStages.find((m) => idx >= m.colStart && idx <= m.colEnd);
                      const dotColor = ms ? MACRO_TONE_BG[ms.tone] : '#275A63';
                      const isSel = idx === safeColIdx;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          role="tab"
                          aria-selected={isSel}
                          className={`swimlane-day-pill ${isSel ? 'is-active' : ''}`}
                          onClick={() => setSelectedColIdx(idx)}
                        >
                          <span className="swimlane-day-pill-top">
                            <i style={{ background: dotColor }} />
                            <span>{sub.name}</span>
                          </span>
                          <span className="swimlane-day-pill-date num-tabular">{sub.dateLabel}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 上一站 / 计数 / 下一站快捷翻页条 */}
                  <div className="swimlane-day-stepper">
                    <button
                      type="button"
                      className="swimlane-step-btn"
                      disabled={safeColIdx <= 0}
                      onClick={() => setSelectedColIdx((i) => Math.max(0, i - 1))}
                    >
                      <ChevronLeft size={15} />
                      上一站
                    </button>
                    <span className="num-tabular swimlane-step-index">
                      第 {safeColIdx + 1} / {totalCols} 列
                    </span>
                    <button
                      type="button"
                      className="swimlane-step-btn"
                      disabled={safeColIdx >= totalCols - 1}
                      onClick={() => setSelectedColIdx((i) => Math.min(totalCols - 1, i + 1))}
                    >
                      下一站
                      <ChevronRight size={15} />
                    </button>
                  </div>

                  {/* 当日完整泳道详情卡 */}
                  <div className="swimlane-day-card">
                    {/* 顶部宏观阶段与子阶段头 */}
                    <div
                      className="swimlane-day-card-head"
                      style={{ background: activeMacroStage ? MACRO_TONE_BG[activeMacroStage.tone] : '#275A63' }}
                    >
                      <div>
                        <div className="swimlane-day-card-macro">
                          {activeMacroStage?.title || '病程阶段'}
                          {activeDuration ? ` ／ ${activeDuration.label}` : ''}
                        </div>
                        <div className="swimlane-day-card-title">
                          {activeSubStage.name}
                          <span className="num-tabular">{activeSubStage.dateLabel}</span>
                        </div>
                      </div>
                      {activeSubClickable && (
                        <button
                          type="button"
                          className="swimlane-day-jump-btn"
                          onClick={() => onJumpMapNode(activeSubStage.linkedNodeId)}
                        >
                          旅程地图
                          <ArrowUpRight size={13} />
                        </button>
                      )}
                    </div>

                    {/* 1. 情绪状态 */}
                    {activeEmotion && (
                      <div className="swimlane-lane-block swimlane-lane-block--mood">
                        <div className="swimlane-lane-label">情绪波动（1–5分）</div>
                        <div className="swimlane-mood-row">
                          <svg width="36" height="36" viewBox="0 0 36 36" style={{ flexShrink: 0 }}>
                            {renderMoodFaceSvg(18, 18, activeEmotion.mood)}
                          </svg>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: 14, color: MOOD_COLORS[activeEmotion.mood] }}>
                              {activeEmotion.label}（<span className="num-tabular">{activeEmotion.score.toFixed(1)}</span> 分）
                            </div>
                            <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2, lineHeight: 1.5 }}>
                              {activeEmotion.quote}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 2. 诊疗内容 */}
                    <div className="swimlane-lane-block">
                      <div className="swimlane-lane-label swimlane-lane-label--teal">诊疗内容</div>
                      {activeTreatments.length === 0 ? (
                        <div className="swimlane-lane-empty">当日无特异新增诊疗记录</div>
                      ) : (
                        <div className="swimlane-lane-chips">
                          {activeTreatments.map((cell, idx) => (
                            <div
                              key={idx}
                              className={`swimlane-lane-item ${cell.emphasis ? 'is-emphasis' : ''}`}
                            >
                              {cell.emphasis && <ShieldAlert size={13} style={{ flexShrink: 0, marginTop: 2 }} />}
                              <span>{cell.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 3. 症状管理 */}
                    <div className="swimlane-lane-block">
                      <div className="swimlane-lane-label swimlane-lane-label--amber">症状管理</div>
                      {activeSymptoms.length === 0 ? (
                        <div className="swimlane-lane-empty">当日无重点症状波动（留白边界）</div>
                      ) : (
                        <div className="swimlane-lane-tags">
                          {activeSymptoms.map((bar, idx) => (
                            <span key={idx} className={`swimlane-sym-tag is-${bar.tone}`}>
                              {bar.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 4. 患者需求 */}
                    <div className="swimlane-lane-block">
                      <div className="swimlane-lane-label swimlane-lane-label--green">患者需求</div>
                      {activeNeeds.length === 0 ? (
                        <div className="swimlane-lane-empty">本阶段暂无新增需求条目</div>
                      ) : (
                        <ul className="swimlane-lane-list">
                          {activeNeeds.map((it, idx) => (
                            <li key={idx}>{it}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* 5. 困难 */}
                    <div className="swimlane-lane-block">
                      <div className="swimlane-lane-label swimlane-lane-label--slate">困难与痛点</div>
                      {activeDifficulties.length === 0 ? (
                        <div className="swimlane-lane-empty">本阶段暂无显著困难记录</div>
                      ) : (
                        <ul className="swimlane-lane-list swimlane-lane-list--slate">
                          {activeDifficulties.map((df, idx) => (
                            <li key={idx}>{df}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* 6. 交互事件 */}
                    <div className="swimlane-lane-block">
                      <div className="swimlane-lane-label swimlane-lane-label--blue">交互事件</div>
                      <div className="swimlane-stakeholder-rows">
                        <div className="swimlane-stakeholder-row">
                          <span className="swimlane-sh-role is-family">家人亲友</span>
                          <div className="swimlane-sh-vals">
                            {activeFamilyEvents.length > 0
                              ? activeFamilyEvents.map((ev, i) => <span key={i}>{ev.label}</span>)
                              : <em className="swimlane-lane-empty">无</em>}
                          </div>
                        </div>
                        <div className="swimlane-stakeholder-row">
                          <span className="swimlane-sh-role is-medical">医护人员</span>
                          <div className="swimlane-sh-vals">
                            {activeMedicalEvents.length > 0
                              ? activeMedicalEvents.map((ev, i) => <span key={i}>{ev.label}</span>)
                              : <em className="swimlane-lane-empty">无</em>}
                          </div>
                        </div>
                        <div className="swimlane-stakeholder-row">
                          <span className="swimlane-sh-role is-others">其他人员</span>
                          <div className="swimlane-sh-vals">
                            {activeOtherEvents.length > 0
                              ? activeOtherEvents.map((ev, i) => <span key={i}>{ev.label}</span>)
                              : <em className="swimlane-lane-empty">无</em>}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ================= 桌面端默认 & 手机端可选：完整跨列宽表 ================= */}
              <div className="swimlane-table-pane">
                <div className="swimlane-scroll-hint">
                  左右滑动浏览完整逐日列（可随时点右上角切回「逐日卡片」）
                </div>
                <div className="swimlane-scroll-wrap">

              {/* 严格按 V2.0 列数守恒的跨列矩阵主体 */}
              <div style={{ minWidth: Math.max(980, 112 + totalCols * 102) }}>
                {/* 1. 合并表头「阶段」＝ 宏观阶段 × 旅程子阶段 */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: gridColsStyle,
                    gridTemplateRows: 'auto auto',
                    gap: 5,
                    marginBottom: 6,
                  }}
                >
                  <div
                    className="swimlane-sticky-col"
                    style={{
                      gridColumn: '1 / 2',
                      gridRow: '1 / 3',
                      background: '#ece8df',
                      borderRadius: 8,
                      fontWeight: 700,
                      fontSize: 14,
                      color: '#223042',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    阶段
                  </div>

                  {matrix.macroStages.map((ms) => (
                    <div
                      key={ms.id}
                      style={{
                        gridColumn: `${ms.colStart + 2} / ${ms.colEnd + 3}`,
                        gridRow: '1 / 2',
                        background: MACRO_TONE_BG[ms.tone],
                        color: '#ffffff',
                        borderRadius: 8,
                        padding: '9px 10px',
                        fontWeight: 700,
                        fontSize: 13.5,
                        textAlign: 'center',
                      }}
                    >
                      {ms.title}
                      {ms.tone === 'alert' && (
                        <span
                          style={{
                            marginLeft: 6,
                            fontSize: 11,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: 'rgba(255,255,255,0.22)',
                          }}
                        >
                          危重窗
                        </span>
                      )}
                    </div>
                  ))}

                  {matrix.subStages.map((sub, cIdx) => {
                    const isActive = highlightedNodeId === sub.linkedNodeId;
                    const clickable = Boolean(sub.linkedNodeId) && !sub.linkedNodeId.startsWith('placeholder_') && !sub.linkedNodeId.startsWith('unrecorded_');
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        disabled={!clickable}
                        onClick={() => clickable && onJumpMapNode(sub.linkedNodeId)}
                        title={clickable ? '点击双向锚定跳转至旅程地图对应卡片' : '规范补全/未记录占位列'}
                        style={{
                          gridColumn: `${cIdx + 2} / ${cIdx + 3}`,
                          gridRow: '2 / 3',
                          border: isActive ? '2px solid #0278C7' : '1px solid #d7e2ea',
                          background: isActive ? '#e6f3fc' : '#f4f8fb',
                          borderRadius: 8,
                          padding: '6px 6px',
                          textAlign: 'center',
                          cursor: clickable ? 'pointer' : 'default',
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#1F3348', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          {sub.name}
                          {clickable && <ArrowUpRight size={11} color="#0278C7" />}
                        </div>
                        <div className="num-tabular" style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                          {sub.dateLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* 2. 时长行（浅暖橙，严格按宏观阶段合并） */}
                <div style={{ display: 'grid', gridTemplateColumns: gridColsStyle, gap: 5, marginBottom: 6 }}>
                  <div className="swimlane-sticky-col" style={{ background: '#faebd7', borderRadius: 8, padding: 8, fontWeight: 700, fontSize: 13, color: '#8f4d14', display: 'grid', placeItems: 'center' }}>
                    时长
                  </div>
                  {matrix.durations.map((dur, idx) => (
                    <div
                      key={idx}
                      className="num-tabular"
                      style={{
                        gridColumn: `${dur.colStart + 2} / ${dur.colEnd + 3}`,
                        background: '#fdf5e8',
                        border: '1px solid #ecd6b4',
                        borderRadius: 8,
                        padding: '6px 10px',
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: '#7c4816',
                        textAlign: 'center',
                      }}
                    >
                      {dur.label}
                    </div>
                  ))}
                </div>

                {/* 3. 任务 — 诊疗内容（三层参差拼图：r0 单列特异事件 / r1 跨列专项干预 / r2 跨阶段底座监护） */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: gridColsStyle,
                    gridTemplateRows: 'auto auto auto',
                    gap: 5,
                    marginBottom: 6,
                  }}
                >
                  <div
                    className="swimlane-sticky-col"
                    style={{
                      gridColumn: '1 / 2',
                      gridRow: '1 / 4',
                      background: '#e4f2f2',
                      borderRadius: 8,
                      padding: 10,
                      fontWeight: 700,
                      fontSize: 13,
                      color: '#1b646d',
                      display: 'grid',
                      placeItems: 'center',
                      textAlign: 'center',
                    }}
                  >
                    诊疗内容
                    <span style={{ fontSize: 10.5, fontWeight: 500, opacity: 0.85 }}>（三层拼图）</span>
                  </div>

                  {matrix.treatmentGrid.cells.map((cell, idx) => (
                    <div
                      key={idx}
                      style={{
                        gridColumn: `${cell.colStart + 2} / ${cell.colEnd + 3}`,
                        gridRow: `${cell.rowStart + 1} / ${cell.rowEnd + 2}`,
                        background: cell.emphasis ? '#fff1ed' : cell.rowStart === 2 ? '#ebf6f5' : '#f4faf9',
                        border: `1px solid ${cell.emphasis ? '#e59a8c' : '#cbe4e1'}`,
                        color: cell.emphasis ? '#a62c16' : '#1f3b44',
                        fontWeight: cell.emphasis ? 700 : 500,
                        borderRadius: 8,
                        padding: '7px 9px',
                        fontSize: 12,
                        lineHeight: 1.48,
                        textAlign: cell.colEnd > cell.colStart ? 'center' : 'left',
                      }}
                    >
                      {cell.emphasis && <ShieldAlert size={12} style={{ verticalAlign: -2, marginRight: 4 }} />}
                      {cell.text}
                    </div>
                  ))}
                </div>

                {/* 4. 任务 — 症状管理（三轨留白条带：未发生列严格留白） */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: gridColsStyle,
                    gridTemplateRows: 'auto auto auto',
                    gap: 5,
                    marginBottom: 6,
                  }}
                >
                  <div
                    className="swimlane-sticky-col"
                    style={{
                      gridColumn: '1 / 2',
                      gridRow: '1 / 4',
                      background: '#fdf4e6',
                      borderRadius: 8,
                      padding: 10,
                      fontWeight: 700,
                      fontSize: 13,
                      color: '#9c5616',
                      display: 'grid',
                      placeItems: 'center',
                      textAlign: 'center',
                    }}
                  >
                    症状管理
                    <span style={{ fontSize: 10.5, fontWeight: 500, opacity: 0.85 }}>（留白边界）</span>
                  </div>

                  {matrix.symptomBars.items.map((bar, idx) => (
                    <div
                      key={idx}
                      style={{
                        gridColumn: `${bar.colStart + 2} / ${bar.colEnd + 3}`,
                        gridRow: `${bar.track + 1} / ${bar.track + 2}`,
                        background: bar.tone === 'alert' ? '#fbe6da' : bar.tone === 'warm' ? '#fef5db' : '#e8f5f0',
                        border: `1px solid ${bar.tone === 'alert' ? '#ebbda5' : bar.tone === 'warm' ? '#ecd89f' : '#bfe2d6'}`,
                        color: bar.tone === 'alert' ? '#8c3718' : bar.tone === 'warm' ? '#785014' : '#1b5e4c',
                        borderRadius: 8,
                        padding: '6px 10px',
                        fontSize: 12,
                        fontWeight: 600,
                        textAlign: 'center',
                      }}
                    >
                      {bar.label}
                    </div>
                  ))}
                </div>

                {/* 5. 任务 — 患者需求（按宏观阶段 3 行） */}
                <div style={{ display: 'grid', gridTemplateColumns: gridColsStyle, gap: 5, marginBottom: 6 }}>
                  <div className="swimlane-sticky-col" style={{ background: '#ecf8f3', borderRadius: 8, padding: 10, fontWeight: 700, fontSize: 13, color: '#1E876C', display: 'grid', placeItems: 'center' }}>
                    患者需求
                  </div>
                  {matrix.patientNeeds.map((blk, idx) => (
                    <div
                      key={idx}
                      style={{
                        gridColumn: `${blk.colStart + 2} / ${blk.colEnd + 3}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {blk.items.map((it, i2) => (
                        <div
                          key={i2}
                          style={{
                            background: '#f3fbf7',
                            border: '1px solid #cce8dd',
                            borderRadius: 7,
                            padding: '6px 9px',
                            fontSize: 12,
                            color: '#224a3f',
                            lineHeight: 1.45,
                          }}
                        >
                          {it}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                {/* 6. 情绪泳道（1.0–5.0 平滑三次贝塞尔曲线 + 9 类矢量表情 + 上下交替避让短注） */}
                <div style={{ display: 'grid', gridTemplateColumns: 'var(--sl-left-w, 144px) 1fr', gap: 5, marginBottom: 6 }}>
                  <div className="swimlane-sticky-col" style={{ background: '#f6f2ea', borderRadius: 8, padding: 10, fontWeight: 700, fontSize: 13, color: '#4a5a6a', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
                    情绪
                    <span style={{ fontSize: 11, fontWeight: 500 }}>（1–5分）</span>
                  </div>
                  <div style={{ background: '#ffffff', border: '1px solid #e4ddd0', borderRadius: 8, padding: '6px 8px' }}>
                    <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: 192, display: 'block' }}>
                      {[1, 2, 3, 4, 5].map((lv) => {
                        const gy = Math.round(150 - ((lv - 1) / 4) * 96);
                        return (
                          <g key={lv}>
                            <line x1={28} y1={gy} x2={svgW - 10} y2={gy} stroke="#eee9df" strokeWidth="1" />
                            <text x={10} y={gy + 4} fontSize="11" fill="#8b96a3">
                              {lv}
                            </text>
                          </g>
                        );
                      })}
                      <path d={smoothCurve} fill="none" stroke="#4D7896" strokeWidth="2.6" />
                      {emPoints.map(({ x, y, em }) => {
                        const putTop = em.labelPosition === 'top' && y > 68 ? true : y > 132;
                        const lblY = putTop ? y - 22 : y + 27;
                        const qtY = putTop ? y - 36 : y + 41;
                        const col = MOOD_COLORS[em.mood] || '#2C8A99';
                        const clickable = Boolean(em.linkedNodeId) && !em.linkedNodeId.startsWith('placeholder_') && !em.linkedNodeId.startsWith('unrecorded_');
                        return (
                          <g
                            key={em.colPos}
                            style={{ cursor: clickable ? 'pointer' : 'default' }}
                            onClick={() => clickable && onJumpMapNode(em.linkedNodeId)}
                          >
                            {renderMoodFaceSvg(x, y, em.mood)}
                            <text x={x} y={lblY} textAnchor="middle" fontSize="11.5" fontWeight="700" fill={col}>
                              {em.label}（{em.score.toFixed(1)}）
                            </text>
                            <text x={x} y={qtY} textAnchor="middle" fontSize="10.5" fill="#5b6c7d">
                              {em.quote}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* 7. 困难（按手册统一使用术语「困难」，浅冷灰 3 行分阶段网格） */}
                <div style={{ display: 'grid', gridTemplateColumns: gridColsStyle, gap: 5, marginBottom: 6 }}>
                  <div className="swimlane-sticky-col" style={{ background: '#eceff3', borderRadius: 8, padding: 10, fontWeight: 700, fontSize: 13, color: '#3b4a5a', display: 'grid', placeItems: 'center' }}>
                    困难
                  </div>
                  {matrix.difficulties.map((blk, idx) => (
                    <div
                      key={idx}
                      style={{
                        gridColumn: `${blk.colStart + 2} / ${blk.colEnd + 3}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {blk.items.map((df, i2) => (
                        <div
                          key={i2}
                          style={{
                            background: '#f7f9fb',
                            border: '1px solid #d7dfe8',
                            borderRadius: 7,
                            padding: '6px 9px',
                            fontSize: 12,
                            color: '#364554',
                            lineHeight: 1.45,
                          }}
                        >
                          {df}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                {/* 8. 交互事件（左侧纵向大单元格囊括 家人亲友 / 医护人员 / 其他人员 三子行） */}
                <div style={{ display: 'grid', gridTemplateColumns: 'var(--sl-grp-w, 42px) 1fr', gap: 5, alignItems: 'stretch' }}>
                  <div
                    className="swimlane-sticky-group"
                    style={{
                      background: '#edf3f8',
                      border: '1px solid #c9d8e6',
                      borderRadius: 8,
                      color: '#1b4d74',
                      fontWeight: 700,
                      fontSize: 13.5,
                      letterSpacing: '0.28em',
                      writingMode: 'vertical-rl',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '10px 0',
                    }}
                  >
                    交互事件
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                    {(
                      [
                        { key: 'family', label: '家人亲友', bg: '#e8f3fb', border: '#bfdcf0', color: '#1b5a8a', items: matrix.stakeholders.family },
                        { key: 'medical', label: '医护人员', bg: '#e6f4f1', border: '#b8dfd7', color: '#166353', items: matrix.stakeholders.medical },
                        { key: 'others', label: '其他人员', bg: '#f1eef9', border: '#d2c8eb', color: '#4d3a82', items: matrix.stakeholders.others },
                      ] as const
                    ).map((grp) => {
                      const maxRow = Math.max(0, ...grp.items.map((it) => it.row));
                      return (
                        <div
                          key={grp.key}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: interactionSubGridColsStyle,
                            gridTemplateRows: `repeat(${maxRow + 1}, auto)`,
                            gap: 5,
                          }}
                        >
                          <div
                            className="swimlane-sticky-sub"
                            style={{
                              gridColumn: '1 / 2',
                              gridRow: `1 / ${maxRow + 2}`,
                              background: grp.bg,
                              borderRadius: 8,
                              padding: 8,
                              fontWeight: 700,
                              fontSize: 12.5,
                              color: grp.color,
                              display: 'grid',
                              placeItems: 'center',
                              textAlign: 'center',
                            }}
                          >
                            {grp.label}
                          </div>
                          {grp.items.map((bar, i2) => (
                            <div
                              key={i2}
                              style={{
                                gridColumn: `${bar.colStart + 2} / ${bar.colEnd + 3}`,
                                gridRow: `${bar.row + 1} / ${bar.row + 2}`,
                                background: grp.bg,
                                border: `1px solid ${grp.border}`,
                                color: grp.color,
                                borderRadius: 7,
                                padding: '6px 10px',
                                fontSize: 12,
                                fontWeight: 600,
                                textAlign: 'center',
                              }}
                            >
                              {bar.label}
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
};
