import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Download,
  FilePlus2,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { AppState, PatientRecord, apiRequest } from '../api';

interface SwimlaneMatrixViewProps {
  patient: PatientRecord;
  highlightedNodeId: string | null;
  geminiKey?: string;
  onStateUpdated?: (next: AppState, toastMsg?: string) => void;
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
  geminiKey,
  onStateUpdated,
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

  const [activePanel, setActivePanel] = useState<'none' | 'qa' | 'rules' | 'extract'>('none');
  const [manual, setManual] = useState<SwimlaneManualPayload | null>(null);
  const [extractText, setExtractText] = useState<string>('');
  const [extracting, setExtracting] = useState<boolean>(false);
  const [extractFeedback, setExtractFeedback] = useState<string>('');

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

  useEffect(() => {
    if (activePanel === 'rules' && !manual) {
      apiRequest<{ ok: boolean } & SwimlaneManualPayload>('/api/rules/swimlane-manual')
        .then((res) => {
          if (res.ok) setManual(res);
        })
        .catch(() => {});
    }
  }, [activePanel, manual]);

  const handleExportJson = () => {
    if (!matrix) return;
    const blob = new Blob([JSON.stringify(matrix, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${patient.name}_泳道矩阵_${granularity}_${provenance}_V2.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExtractIntoMatrix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractText.trim()) return;
    setExtracting(true);
    setExtractFeedback('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        usedGemini: boolean;
        extractedFactsCount: number;
        matrix: StructuredMatrixPayload;
        qa: SwimlaneQaReport;
        state: AppState;
      }>(`/api/patients/${encodeURIComponent(patient.id)}/swimlane-matrix/extract`, {
        method: 'POST',
        body: { rawText: extractText, provenance, granularity },
        geminiKey,
      });
      if (res.ok) {
        setMatrix(res.matrix);
        setQa(res.qa);
        setExtractText('');
        const msg = `已完成两层解耦入表（Step 1 纯代码确定性抽取 ${res.extractedFactsCount} 项事实 → Step 2 ${
          res.usedGemini ? 'Gemini 2.5 Flash' : '本地分析兜底'
        } 解析需求、痛点与改进机会，质检 ${res.qa.passedCount}/${res.qa.totalCount}）`;
        setExtractFeedback(msg);
        onStateUpdated?.(res.state, msg);
      }
    } catch (err) {
      setExtractFeedback(err instanceof Error ? err.message : '文本抽取失败');
    } finally {
      setExtracting(false);
    }
  };

  const totalCols = matrix?.subStages.length ?? 0;
  // 左列总宽 144px（交互事件区拆分为 42px 大格 + 5px 间距 + 97px 子格 = 144px，与全表严格像素对齐）
  const gridColsStyle = `144px repeat(${Math.max(1, totalCols)}, minmax(110px, 1fr))`;
  const interactionSubGridColsStyle = `97px repeat(${Math.max(1, totalCols)}, minmax(110px, 1fr))`;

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
              住院期间每日完整入表，随护理日志上传、患者心声提交与病历抽取自动实时同步更新；支持点击任意日期列双向跳转旅程地图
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

        {/* 控制工具条：双粒度 + 双口径 + 质检 + 文本抽取 + 规则手册 + 导出 JSON */}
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
              className={`a3-tool-btn ${activePanel === 'extract' ? 'active' : ''}`}
              onClick={() => setActivePanel((p) => (p === 'extract' ? 'none' : 'extract'))}
            >
              <FilePlus2 size={14} />
              文本抽取入表
            </button>

            <button
              type="button"
              className={`a3-tool-btn ${activePanel === 'rules' ? 'active' : ''}`}
              onClick={() => setActivePanel((p) => (p === 'rules' ? 'none' : 'rules'))}
            >
              <BookOpen size={14} />
              泳道规则 V2.0
            </button>

            <button
              type="button"
              className="a3-tool-btn"
              disabled={!matrix}
              onClick={handleExportJson}
            >
              <Download size={14} />
              导出标准 JSON
            </button>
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

        {/* 可折叠 2：粘贴原始文本 → 两层解耦抽取更新泳道矩阵 */}
        {activePanel === 'extract' && (
          <form
            onSubmit={handleExtractIntoMatrix}
            style={{
              background: '#ffffff',
              border: '1px solid #d8e0e8',
              borderRadius: 12,
              padding: '16px 18px',
              marginBottom: 14,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: 14.5, color: '#0278C7' }}>
                从原始病历 / 护理记录 / 手绘转录 / 访谈文本增量入表（Step 1 纯代码确定性抽取事实 → Step 2 大模型分析解析与改写）
              </strong>
              <button type="button" className="sk-link-btn" onClick={() => setActivePanel('none')}>
                收起
              </button>
            </div>
            <textarea
              className="rea-wb-textarea"
              rows={3}
              placeholder="粘贴病历、手绘人形图转录或患者访谈片段，例如：6月16日停病重，改用头孢他啶抗感染，出现腹胀予抬高床头30°–45°及胃肠动力药，患者稍松一口气但仍担心腹胀反复..."
              value={extractText}
              onChange={(e) => setExtractText(e.target.value)}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="rea-wb-btn-primary" style={{ minHeight: 38, padding: '6px 18px' }} disabled={extracting || !extractText.trim()}>
                {extracting ? '正在抽取并执行 8 项质检...' : '执行两层解耦抽取并更新矩阵'}
              </button>
              {extractFeedback && <span style={{ fontSize: 13, color: '#166a54', fontWeight: 600 }}>{extractFeedback}</span>}
            </div>
          </form>
        )}

        {/* 可折叠 3：内置泳道规则手册 V2.0 */}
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
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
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
            <div
              style={{
                background: '#275A63',
                color: '#fff',
                borderRadius: '16px 16px 0 0',
                padding: '14px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <strong style={{ fontSize: 18 }}>
                {matrix.meta.patientName} 全周期旅程泳道矩阵表
              </strong>
            </div>

            <div
              style={{
                background: '#ffffff',
                border: '1px solid #dfdbd5',
                borderTop: 'none',
                borderRadius: '0 0 16px 16px',
                padding: 18,
                overflowX: 'auto',
              }}
            >
              {/* 一级忠实临床档案摘录行 */}
              <div
                style={{
                  background: '#f8f6f0',
                  border: '1px solid #e4ddd0',
                  borderRadius: 10,
                  padding: '10px 14px',
                  marginBottom: 16,
                  fontSize: 12.5,
                  lineHeight: 1.65,
                  color: '#334155',
                }}
              >
                <div>
                  <strong>患者：</strong>
                  {matrix.meta.patientName}（{matrix.meta.gender}，{matrix.meta.age}岁） ／ <strong>床号：</strong>
                  {matrix.meta.bedNo} ／ <strong>主管医生：</strong>
                  {matrix.meta.doctor} ／ <strong>责任护士：</strong>
                  {matrix.meta.assignedNurseName} ／{' '}
                  <strong style={{ color: '#DE4E31' }}>药物过敏史：{matrix.meta.allergies}</strong>
                </div>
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
                  <div style={{ background: '#faebd7', borderRadius: 8, padding: 8, fontWeight: 700, fontSize: 13, color: '#8f4d14', display: 'grid', placeItems: 'center' }}>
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
                  <div style={{ background: '#ecf8f3', borderRadius: 8, padding: 10, fontWeight: 700, fontSize: 13, color: '#1E876C', display: 'grid', placeItems: 'center' }}>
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
                <div style={{ display: 'grid', gridTemplateColumns: '144px 1fr', gap: 5, marginBottom: 6 }}>
                  <div style={{ background: '#f6f2ea', borderRadius: 8, padding: 10, fontWeight: 700, fontSize: 13, color: '#4a5a6a', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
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
                  <div style={{ background: '#eceff3', borderRadius: 8, padding: 10, fontWeight: 700, fontSize: 13, color: '#3b4a5a', display: 'grid', placeItems: 'center' }}>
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
                <div style={{ display: 'grid', gridTemplateColumns: '42px 1fr', gap: 5, alignItems: 'stretch' }}>
                  <div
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

              {/* 表底数据溯源口径声明（手册第 2 章与第 8.7 条强制要求） */}
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 10,
                  borderTop: '1px dashed #d8e0e8',
                  fontSize: 12,
                  color: '#5b6c7d',
                  lineHeight: 1.6,
                }}
              >
                <strong style={{ color: '#275A63' }}>数据溯源与口径声明：</strong>
                {matrix.meta.dataProvenanceNote}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
};
