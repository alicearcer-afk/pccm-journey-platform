import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Heart,
  Layers,
  List,
  Map as MapIcon,
  PencilLine,
  PhoneCall,
  Printer,
  Trash2,
  Users,
  Volume2,
  Wind,
  X,
} from 'lucide-react';
import {
  AppState,
  JourneyNode,
  PatientRecord,
  PortalRole,
  apiRequest,
  speakChinese,
} from '../api';
import { FadeContent, SpringStepper } from './motion/MotionPrimitives';
import { FamilyGenogramTree } from './FamilyGenogramTree';
import { A3PreviewModal } from './A3PreviewModal';

interface JourneyMapCanvasProps {
  role: PortalRole;
  patient: PatientRecord;
  geminiKey: string;
  highlightedNodeId: string | null;
  onStateUpdated: (next: AppState, toastMsg?: string) => void;
  onJumpSwimlane: (nodeId: string) => void;
  onOpenEmergencyCard: () => void;
  onJumpFollowup: () => void;
}

type DisplayMode = 'island' | 'steps';

export const JourneyMapCanvas: React.FC<JourneyMapCanvasProps> = ({
  role,
  patient,
  geminiKey,
  highlightedNodeId,
  onStateUpdated,
  onJumpSwimlane,
  onOpenEmergencyCard,
  onJumpFollowup,
}) => {
  const isClinician = role === 'department' || role === 'nurse';
  const [displayMode, setDisplayMode] = useState<DisplayMode>('island');
  const [selectedNode, setSelectedNode] = useState<JourneyNode | null>(null);
  const [activeStepDayIdx, setActiveStepDayIdx] = useState<number>(0);
  const [stepTransitioning, setStepTransitioning] = useState<boolean>(false);
  const [showA3Preview, setShowA3Preview] = useState<boolean>(false);
  const [unitRejectNote, setUnitRejectNote] = useState<string>('');

  const handleStepDayChange = (nextIdx: number) => {
    if (nextIdx === activeStepDayIdx) return;
    setStepTransitioning(true);
    window.setTimeout(() => {
      setActiveStepDayIdx(nextIdx);
      setStepTransitioning(false);
    }, 90);
  };

  // 二级详情弹窗：个人档案与四代家谱 / 阶段三 ICU 总结 / C10 康复呼吸贴士
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showStage3SummaryModal, setShowStage3SummaryModal] = useState(false);
  const [showRehabTool, setShowRehabTool] = useState(false);

  // 医护端按需展开的编辑区（默认折叠，保持 L1 阅读器洁净）
  const [showEditPanel, setShowEditPanel] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBadge, setEditBadge] = useState('');
  const [editLines, setEditLines] = useState('');
  const [aiCmd, setAiCmd] = useState('');
  const [saving, setSaving] = useState(false);

  // C10 缩唇呼吸节拍状态
  const [breathPhase, setBreathPhase] = useState<'inhale' | 'exhale'>('inhale');
  const [breathSec, setBreathSec] = useState(2);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedNode(null);
        setShowProfileModal(false);
        setShowStage3SummaryModal(false);
        setShowRehabTool(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!showRehabTool) return;
    let phase: 'inhale' | 'exhale' = 'inhale';
    let sec = 2;
    setBreathPhase(phase);
    setBreathSec(sec);
    const id = window.setInterval(() => {
      sec -= 1;
      if (sec <= 0) {
        phase = phase === 'inhale' ? 'exhale' : 'inhale';
        sec = phase === 'inhale' ? 2 : 4;
      }
      setBreathPhase(phase);
      setBreathSec(sec);
    }, 1000);
    return () => window.clearInterval(id);
  }, [showRehabTool]);

  useEffect(() => {
    if (selectedNode) {
      const fresh = patient.journeyNodes.find((n) => n.id === selectedNode.id) ?? null;
      if (fresh) {
        setSelectedNode(fresh);
        setEditTitle(fresh.title);
        setEditBadge(fresh.badge);
        setEditLines(fresh.summaryLines.join('\n'));
      }
    }
  }, [patient.journeyNodes, selectedNode?.id]);

  const openNodeReader = (node: JourneyNode) => {
    setSelectedNode(node);
    setEditTitle(node.title);
    setEditBadge(node.badge);
    setEditLines(node.summaryLines.join('\n'));
    setAiCmd('');
    setUnitRejectNote('');
    setShowEditPanel(false);
  };

  const hasOpenRedAlert = patient.alerts.some((a) => a.status === 'open' && a.severity === 'red');
  const hasOpenYellowAlert = patient.alerts.some((a) => a.status === 'open' && a.severity === 'yellow');
  const latestNodeId = patient.journeyNodes[patient.journeyNodes.length - 1]?.id;

  const draftUnitCount = patient.journeyNodes.filter((n) => (n.reviewStatus ?? 'published') === 'draft').length;
  const nurseReviewedUnitCount = patient.journeyNodes.filter(
    (n) => (n.reviewStatus ?? 'published') === 'nurse_reviewed'
  ).length;
  const publishedUnitCount = patient.journeyNodes.filter(
    (n) => (n.reviewStatus ?? 'published') === 'published'
  ).length;

  const submitUnitReview = async (node: JourneyNode, decision: 'approve' | 'reject') => {
    if (!isClinician) return;
    setSaving(true);
    try {
      const actorRole = role === 'nurse' ? 'nurse' : 'department';
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/review/transition', {
        method: 'POST',
        body: {
          patientId: patient.id,
          nodeId: node.id,
          actorRole,
          actorName: actorRole === 'nurse' ? patient.assignedNurseName : '科室管理员',
          decision,
          note: unitRejectNote.trim(),
        },
      });
      setUnitRejectNote('');
      onStateUpdated(
        res.state,
        decision === 'approve'
          ? actorRole === 'nurse'
            ? `已单独通过「${node.date} ${node.badge}」一级初审，提交科室终审`
            : `已单独终审投放「${node.date} ${node.badge}」至患者端与家属端`
          : `已退回「${node.date} ${node.badge}」至待初审草稿`
      );
    } finally {
      setSaving(false);
    }
  };

  const earlyNodes = useMemo(
    () => patient.journeyNodes.filter((n) => n.stage === 1 || n.stage === 2),
    [patient.journeyNodes]
  );
  const stage3 = useMemo(() => patient.journeyNodes.filter((n) => n.stage === 3), [patient.journeyNodes]);
  const stage4 = useMemo(() => patient.journeyNodes.filter((n) => n.stage === 4), [patient.journeyNodes]);

  const selectedIndex = selectedNode
    ? patient.journeyNodes.findIndex((n) => n.id === selectedNode.id)
    : -1;

  const stepNode = (delta: number) => {
    if (selectedIndex < 0) return;
    const nextIdx = selectedIndex + delta;
    if (nextIdx >= 0 && nextIdx < patient.journeyNodes.length) {
      openNodeReader(patient.journeyNodes[nextIdx]);
    }
  };

  const saveNodeEdits = async () => {
    if (!selectedNode) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/nodes/update', {
        method: 'POST',
        body: {
          patientId: patient.id,
          nodeId: selectedNode.id,
          title: editTitle.trim(),
          badge: editBadge.trim(),
          summaryLines: editLines
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      });
      onStateUpdated(res.state, '节点已修改并同步至患者档案库（待两级审核）');
      setShowEditPanel(false);
    } finally {
      setSaving(false);
    }
  };

  const toggleArtMode = async (node: JourneyNode) => {
    setSaving(true);
    try {
      const nextMode = node.artMode === 'watercolor' ? 'original' : 'watercolor';
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/nodes/update', {
        method: 'POST',
        body: { patientId: patient.id, nodeId: node.id, artMode: nextMode },
      });
      onStateUpdated(
        res.state,
        nextMode === 'watercolor' ? '已切换为暖系水彩画风' : '已切换为保留原始图片/手绘真迹'
      );
    } finally {
      setSaving(false);
    }
  };

  const runAiRewrite = async () => {
    if (!selectedNode || !aiCmd.trim()) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/nodes/ai-rewrite', {
        method: 'POST',
        body: { patientId: patient.id, nodeId: selectedNode.id, instruction: aiCmd.trim() },
        geminiKey,
      });
      onStateUpdated(res.state, 'AI 已按指令润色该节点文案并标记为今日变更');
      setAiCmd('');
    } finally {
      setSaving(false);
    }
  };

  const deleteNode = async () => {
    if (!selectedNode) return;
    if (!window.confirm(`确认删除站点「${selectedNode.title}」吗？`)) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/nodes/update', {
        method: 'POST',
        body: { patientId: patient.id, nodeId: selectedNode.id, deleteNode: true },
      });
      setSelectedNode(null);
      onStateUpdated(res.state, '站点已删除，地图布局已重构');
    } finally {
      setSaving(false);
    }
  };

  // Iwatsuki 极简浮岛站点组件：透明水彩插画 + 1 枚白底短牌匾 + 蓝圆箭头，配 React Bits FadeContent 滚动渐现
  const renderTownStation = (node: JourneyNode, idx: number) => {
    const unitStatus = node.reviewStatus ?? 'published';
    const isFlash = highlightedNodeId === node.id;
    const isAlertAnchor =
      (hasOpenRedAlert || hasOpenYellowAlert) && node.id === latestNodeId && !patient.hasSeasonalRelapseRoute;
    const arrowTone = node.stage === 3 ? 'coral' : node.stage === 4 ? 'teal' : '';

    return (
      <FadeContent key={node.id} delayMs={(idx % 4) * 70}>
        <button
          type="button"
          onClick={() => openNodeReader(node)}
          style={{ width: '100%' }}
          className={`jm-station ${isFlash ? 'anchor-flash' : ''} ${isAlertAnchor ? 'alert-pulse' : ''}`}
        >
        <div className="jm-station-pad">
          <img
            src={node.image}
            alt={node.title}
            className="jm-station-art"
            style={{
              filter:
                node.artMode === 'watercolor'
                  ? undefined
                  : 'contrast(1.06) drop-shadow(0 5px 0 #d7dde6)',
            }}
          />
          {isClinician && unitStatus !== 'published' && (
            <span
              style={{
                position: 'absolute',
                top: 10,
                left: 10,
                background: unitStatus === 'draft' ? '#d98218' : '#0278C7',
                color: '#fff',
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 4,
              }}
            >
              {unitStatus === 'draft' ? '待护士初审' : '待科室终审'}
            </span>
          )}
          {isAlertAnchor && (
            <span
              style={{
                position: 'absolute',
                top: 10,
                right: 10,
                background: '#de4e31',
                color: '#fff',
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 4,
              }}
            >
              异常锚点
            </span>
          )}
        </div>

        <span className="jm-plaque">
          <span>
            {node.dayNum
              ? `${node.date.replace(/^(\d{1,2})\.(\d{1,2})$/, '$1月$2日')}  ${node.badge}`
              : node.badge}
          </span>
          <span className={`jm-plaque-arrow ${arrowTone}`} aria-hidden="true">
            <ArrowRight size={13} />
          </span>
        </span>

        <span className="jm-station-sub num-tabular">
          {node.dayNum
            ? (node.spo2 ? `SpO2 ${node.spo2}% ／ ${node.moodLabel}` : node.moodLabel)
            : node.date}
        </span>
        </button>
      </FadeContent>
    );
  };

  return (
    <section className="jm-mist-band">
      <div className="sk-container">
        {/* 顶部极简控制行 */}
        <div className="sk-section-header no-print" style={{ marginBottom: 24 }}>
          <div>
            <h2 className="sk-section-title" style={{ color: '#1E68C9' }}>
              患者全周期生命旅程地图
            </h2>
            <p className="sk-section-sub">
              点击任意旅程卡片展开当日诊疗详情、患者心声与编辑功能
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* 双模式切换：地图漫游 / 分阶段清单 */}
            <div style={{ display: 'inline-flex', background: '#ffffff', padding: 3, borderRadius: 10, border: '1px solid #dce3ec', gap: 2 }}>
              <button
                type="button"
                onClick={() => setDisplayMode('island')}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '6px 13px',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: displayMode === 'island' ? '#1E68C9' : 'transparent',
                  color: displayMode === 'island' ? '#ffffff' : '#556575',
                }}
              >
                <MapIcon size={14} />
                地图漫游
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('steps')}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '6px 13px',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: displayMode === 'steps' ? '#1E68C9' : 'transparent',
                  color: displayMode === 'steps' ? '#ffffff' : '#556575',
                }}
              >
                <List size={14} />
                分阶段清单
              </button>
            </div>

            <button
              type="button"
              className="sk-btn-primary"
              style={{ minHeight: 38, padding: '7px 16px' }}
              onClick={() => setShowA3Preview(true)}
            >
              <Printer size={14} />
              预览并打印
            </button>
          </div>
        </div>

        {/* 逐日单元独立审核进度提示条 */}
        {patient.journeyNodes.length === 0 && !isClinician ? (
          <div className="no-print" style={{ marginBottom: 20 }}>
            <div
              style={{
                padding: '18px 22px',
                borderRadius: 12,
                background: '#f6f2ea',
                border: '1px solid #e2ddd4',
                fontSize: 14,
                color: '#455565',
                lineHeight: 1.75,
              }}
            >
              <strong style={{ color: '#0278C7', display: 'block', marginBottom: 4 }}>
                医护团队正在逐日审核您的旅程地图单元
              </strong>
              目前所有每日记录正待责任护士初审与科室二级终审；科室每终审通过一天，对应的旅程卡片就会第一时间出现在这里供您查看和下载。
            </div>
          </div>
        ) : (draftUnitCount > 0 || nurseReviewedUnitCount > 0) && (
          <div className="no-print" style={{ marginBottom: 20 }}>
            <div
              style={{
                padding: '11px 18px',
                borderRadius: 12,
                background: '#fffaf0',
                border: '1px solid #eed295',
                fontSize: 13.5,
                color: '#8f5004',
              }}
            >
              {isClinician
                ? `每日单元独立审核进度：已终审投放 ${publishedUnitCount} 个，待护士初审 ${draftUnitCount} 个，待科室终审 ${nurseReviewedUnitCount} 个。点击任意待审单元可直接逐日审核，点击右上角「预览并打印」实时生成标准 A3 大图。`
                : '医护团队正在逐日核验最新记录单元，当前完整展示已终审投放的全部每日单元。'}
            </div>
          </div>
        )}

        {/* ================================================================
            视图 1：Iwatsuki 纯白浮岛水彩漫游地图（默认，极致呼吸感）
        ================================================================ */}
        {displayMode === 'island' && (
          <div className="jm-island">
            <div>
            {/* 顶部患者地标卡 + 极简阶段图例 */}
            <div className="jm-island-head">
              <div className="jm-patient-pad">
                <img src={patient.avatar} alt={patient.name} />
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#222' }}>
                    {patient.name}
                    <span style={{ fontSize: 13, fontWeight: 500, color: '#676767', marginLeft: 8 }}>
                      {patient.gender} {patient.age}岁  {patient.bedNo}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#676767', marginTop: 2 }}>
                    {patient.diagnoses[0]}
                  </div>
                </div>
                <button
                  type="button"
                  className="jm-plaque"
                  style={{ marginTop: 0, marginLeft: 6 }}
                  onClick={() => setShowProfileModal(true)}
                >
                  <Users size={14} color="#1E68C9" />
                  <span>档案与四代家谱</span>
                  <span className="jm-plaque-arrow" aria-hidden="true">
                    <ArrowRight size={12} />
                  </span>
                </button>
              </div>

              <div style={{ display: 'flex', gap: 18, fontSize: 12.5, color: '#676767', flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#1E68C9' }} />
                  就诊与确诊
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#DE4E31' }} />
                  住院逐日历程
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#1E876C' }} />
                  康复与居家随访
                </span>
              </div>
            </div>

            {/* 区域 01：就诊前与明确诊断 */}
            <div className="jm-stage-block">
              <div className="jm-stage-heading">
                <h3 className="jm-stage-title">
                  <span className="jm-stage-num">01</span>
                  就诊前与明确诊断
                </h3>
                <span style={{ fontSize: 13, color: '#708094' }}>共 {earlyNodes.length} 站</span>
              </div>
              <div className="jm-town-grid">
                {earlyNodes.map((n, idx) => renderTownStation(n, idx))}
              </div>
            </div>

            {/* 柔和虚线路径分隔 */}
            <div className="jm-path-divider" aria-hidden="true">
              <span className="jm-path-dash" />
              <span style={{ fontSize: 12, color: '#7b8ea6', fontWeight: 600 }}>进入住院照护阶段</span>
              <span className="jm-path-dash" />
            </div>

            {/* 区域 02：住院逐日历程（ICU 地标 + 7 天水彩站） */}
            <div className="jm-stage-block">
              <div className="jm-stage-heading">
                <h3 className="jm-stage-title" style={{ color: '#B8483E' }}>
                  <span className="jm-stage-num" style={{ color: '#C57B74' }}>02</span>
                  住院逐日历程
                </h3>
                <span style={{ fontSize: 13, color: '#708094' }}>每日一图，点击查看当日身体与心理详情</span>
              </div>

              {/* ICU 暖光主地标岛（极简一图 + 1 句导语 + 白牌匾点击展开小结与外孙画作） */}
              <div className="jm-icu-landmark">
                <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                  <img
                    src="/assets/icu_main.jpg"
                    alt="ICU 暖光病房"
                    style={{
                      width: 200,
                      height: 126,
                      objectFit: 'cover',
                      borderRadius: 16,
                      outline: '1px solid oklch(0 0 0 / 0.1)',
                      outlineOffset: -1,
                      flexShrink: 0,
                    }}
                  />
                  <div>
                    <div style={{ fontSize: 16.5, fontWeight: 700, color: '#222', marginBottom: 6 }}>
                      重症监护与医护陪伴小结
                    </div>
                    <p style={{ margin: '0 0 12px', fontSize: 13.5, color: '#556575', lineHeight: 1.65 }}>
                      从紧急转运、气管插管到写字板对话与顺利拔管，家人与医护始终陪伴在侧。
                    </p>
                    <button
                      type="button"
                      className="jm-plaque"
                      style={{ marginTop: 0 }}
                      onClick={() => setShowStage3SummaryModal(true)}
                    >
                      <span>查看住院小结与外孙画作</span>
                      <span className="jm-plaque-arrow coral" aria-hidden="true">
                        <ArrowRight size={12} />
                      </span>
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 14, justifyContent: 'flex-end' }}>
                  <img
                    src="/assets/grandson_kite_drawing.jpg"
                    alt="外孙小宝放风筝蜡笔画"
                    style={{
                      width: 112,
                      height: 84,
                      objectFit: 'cover',
                      borderRadius: 12,
                      outline: '1px solid oklch(0 0 0 / 0.1)',
                      outlineOffset: -1,
                    }}
                  />
                  <div style={{ fontSize: 12.5, color: '#708094', maxWidth: 160, lineHeight: 1.55 }}>
                    <strong style={{ color: '#222', display: 'block', marginBottom: 2 }}>外孙小宝的画</strong>
                    “外公快好，一起放风筝”
                  </div>
                </div>
              </div>

              <div className="jm-town-grid jm-town-grid-4">
                {stage3.map((n, idx) => renderTownStation(n, idx))}
              </div>
            </div>

            {/* 柔和虚线路径分隔 */}
            <div className="jm-path-divider" aria-hidden="true">
              <span className="jm-path-dash" />
              <span style={{ fontSize: 12, color: '#7b8ea6', fontWeight: 600 }}>出院康复与回家</span>
              <span className="jm-path-dash" />
            </div>

            {/* 区域 03：出院康复与居家随访 */}
            <div className="jm-stage-block" style={{ paddingBottom: 12 }}>
              <div className="jm-stage-heading">
                <h3 className="jm-stage-title" style={{ color: '#1E876C' }}>
                  <span className="jm-stage-num" style={{ color: '#619D8D' }}>03</span>
                  拔管康复与居家氧疗
                </h3>
                <span style={{ fontSize: 13, color: '#708094' }}>
                  {patient.hasSeasonalRelapseRoute ? '含换季防复发提醒站' : '多病共管长期居家随访'}
                </span>
              </div>
              <div className="jm-town-grid">
                {stage4.map((n, idx) => renderTownStation(n, idx))}
                {patient.hasSeasonalRelapseRoute && (
                  <FadeContent delayMs={210}>
                    <button
                      type="button"
                      className="jm-station"
                      style={{ width: '100%' }}
                      onClick={onJumpFollowup}
                    >
                      <div className="jm-station-pad" style={{ borderStyle: 'dashed', borderColor: '#dfc3a3', background: '#fdf9f3' }}>
                        <img
                          src="/assets/scenes/relapse.png"
                          alt="换季防复发提醒"
                          className="jm-station-art"
                        />
                      </div>
                      <span className="jm-plaque">
                        <span>换季防复发提醒</span>
                        <span className="jm-plaque-arrow teal" aria-hidden="true">
                          <ArrowRight size={12} />
                        </span>
                      </span>
                      <span className="jm-station-sub">降温受凉早监测</span>
                    </button>
                  </FadeContent>
                )}
              </div>
            </div>

            {/* 底部三联轻盈功能浮岛（替代原先铺满文字的底部贴士墙） */}
            <div className="jm-bottom-dock no-print">
              <button type="button" className="jm-shortcut-island" onClick={onJumpFollowup}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#222', marginBottom: 4 }}>
                    出院后 3 周居家续记
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, color: '#676767' }}>
                    {patient.postDischargeWeeks.map((w) => (
                      <span key={w.week} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: w.status === 'red' ? '#DE4E31' : w.status === 'yellow' ? '#E8A217' : '#1E876C',
                          }}
                        />
                        第{w.week}周
                      </span>
                    ))}
                  </div>
                </div>
                <span className="jm-plaque-arrow teal">
                  <ArrowRight size={13} />
                </span>
              </button>

              <button type="button" className="jm-shortcut-island" onClick={() => setShowRehabTool(true)}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#222', marginBottom: 4 }}>
                    居家康复与适老贴士
                  </div>
                  <div style={{ fontSize: 12.5, color: '#676767' }}>
                    缩唇呼吸节拍与吸入器 1-2-3 图解
                  </div>
                </div>
                <span className="jm-plaque-arrow">
                  <ArrowRight size={13} />
                </span>
              </button>

              <button type="button" className="jm-shortcut-island" onClick={onOpenEmergencyCard}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#A62C16', marginBottom: 4 }}>
                    送医红线与 120 急救卡
                  </div>
                  <div style={{ fontSize: 12.5, color: '#676767' }}>
                    紧急时一键亮屏出示核心诊断、过敏史与用药
                  </div>
                </div>
                <span className="jm-plaque-arrow coral">
                  <PhoneCall size={12} />
                </span>
              </button>
            </div>
            </div>
          </div>
        )}

        {/* ================================================================
            视图 2：Iwatsuki /features & /service 风格「分阶段清单」（一次只看 1 天）
        ================================================================ */}
        {displayMode === 'steps' && (
          <div className="jm-island" style={{ display: 'grid', gridTemplateColumns: '220px minmax(0, 1fr)', gap: 40, alignItems: 'start' }}>
            <aside style={{ position: 'sticky', top: 112 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#708094', marginBottom: 14 }}>旅程阶段索引</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[
                  { id: 'step-s1', num: '01', label: '就诊前与明确诊断' },
                  { id: 'step-s2', num: '02', label: '住院七日逐日历程' },
                  { id: 'step-s3', num: '03', label: '出院康复与随访' },
                ].map((nav) => (
                  <a
                    key={nav.id}
                    href={`#${nav.id}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 10,
                      textDecoration: 'none',
                      color: '#334155',
                      fontSize: 14,
                      fontWeight: 600,
                      background: '#f5f8fa',
                    }}
                  >
                    <span className="num-tabular" style={{ color: '#1E68C9', fontSize: 12 }}>{nav.num}</span>
                    {nav.label}
                  </a>
                ))}
              </div>
              <button
                type="button"
                className="sk-btn-ghost"
                style={{ width: '100%', marginTop: 18 }}
                onClick={() => setShowProfileModal(true)}
              >
                查看四代家谱与病历
              </button>
            </aside>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 48 }}>
              <div id="step-s1">
                <h3 className="jm-stage-title" style={{ marginBottom: 20 }}>
                  <span className="jm-stage-num">01</span>
                  就诊前与明确诊断
                </h3>
                {earlyNodes.map((n, idx) => (
                  <div
                    key={n.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(0, 1fr) 180px',
                      gap: 24,
                      alignItems: 'center',
                      padding: '22px 0',
                      borderBottom: '1px dashed #dce3ec',
                    }}
                  >
                    <div>
                      <div className="num-tabular" style={{ fontSize: 12.5, color: '#1E68C9', fontWeight: 700, marginBottom: 4 }}>
                        0{idx + 1}  {n.date}
                      </div>
                      <h4 style={{ margin: '0 0 8px', fontSize: 18, color: '#222' }}>{n.title}</h4>
                      <p style={{ margin: '0 0 12px', fontSize: 14, color: '#556575', lineHeight: 1.7 }}>
                        {n.summaryLines.join('；')}
                      </p>
                      <button type="button" className="sk-link-btn" style={{ paddingLeft: 0, color: '#1E68C9' }} onClick={() => openNodeReader(n)}>
                        展开详情与编辑 <ArrowRight size={14} />
                      </button>
                    </div>
                    <div style={{ background: '#f5f8fa', borderRadius: 16, padding: 14, display: 'grid', placeItems: 'center' }}>
                      <img src={n.image} alt={n.title} style={{ width: 132, height: 100, objectFit: 'contain' }} />
                    </div>
                  </div>
                ))}
              </div>

              {/* 住院 7 天 React Bits SpringStepper 弹簧滑轨翻阅台 */}
              <div id="step-s2">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                  <h3 className="jm-stage-title" style={{ color: '#B8483E', margin: 0 }}>
                    <span className="jm-stage-num" style={{ color: '#C57B74' }}>02</span>
                    住院逐日历程（按天翻阅）
                  </h3>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="sk-link-btn"
                      disabled={activeStepDayIdx <= 0}
                      onClick={() => handleStepDayChange(Math.max(0, activeStepDayIdx - 1))}
                    >
                      <ArrowLeft size={14} /> 上一天
                    </button>
                    <button
                      type="button"
                      className="sk-link-btn"
                      disabled={activeStepDayIdx >= stage3.length - 1}
                      onClick={() => handleStepDayChange(Math.min(stage3.length - 1, activeStepDayIdx + 1))}
                    >
                      下一天 <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
                <div style={{ marginBottom: 20 }}>
                  <SpringStepper
                    items={stage3.map((n) => ({
                      id: n.id,
                      label: n.date.replace(/^(\d{1,2})\.(\d{1,2})$/, '$1月$2日'),
                    }))}
                    activeIndex={activeStepDayIdx}
                    accentColor="#B8483E"
                    onChange={handleStepDayChange}
                  />
                </div>

                {stage3[activeStepDayIdx] && (() => {
                  const cur = stage3[activeStepDayIdx];
                  return (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 0.95fr)',
                        gap: 28,
                        alignItems: 'center',
                        background: '#f5f8fa',
                        borderRadius: 22,
                        padding: '28px 30px',
                        opacity: stepTransitioning ? 0.55 : 1,
                        filter: stepTransitioning ? 'blur(2px)' : 'blur(0px)',
                        transition: 'opacity 160ms ease, filter 160ms ease',
                      }}
                    >
                      <div>
                        <div className="num-tabular" style={{ fontSize: 13, color: '#B8483E', fontWeight: 700, marginBottom: 6 }}>
                          {cur.date} {cur.spo2 ? ` ／ SpO2 ${cur.spo2}%` : ''}
                        </div>
                        <h4 style={{ margin: '0 0 10px', fontSize: 20, color: '#222' }}>{cur.title}</h4>
                        <p style={{ margin: '0 0 14px', fontSize: 14.5, color: '#455565', lineHeight: 1.75 }}>
                          {cur.summaryLines.join('；')}
                        </p>
                        {cur.chenQuote && (
                          <div className="jm-quote-bubble" style={{ marginBottom: 16 }}>
                            {patient.nickname}：“{cur.chenQuote}”
                          </div>
                        )}
                        <button type="button" className="sk-btn-primary" onClick={() => openNodeReader(cur)}>
                          查看当日完整记录与编辑
                        </button>
                      </div>
                      <div style={{ display: 'grid', placeItems: 'center' }}>
                        <img
                          src={cur.image}
                          alt={cur.title}
                          style={{ maxWidth: 260, maxHeight: 200, objectFit: 'contain', filter: 'drop-shadow(0 6px 0 #d7dde6)' }}
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div id="step-s3">
                <h3 className="jm-stage-title" style={{ color: '#1E876C', marginBottom: 20 }}>
                  <span className="jm-stage-num" style={{ color: '#619D8D' }}>03</span>
                  拔管康复与居家随访
                </h3>
                {stage4.map((n, idx) => (
                  <div
                    key={n.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(0, 1fr) 180px',
                      gap: 24,
                      alignItems: 'center',
                      padding: '22px 0',
                      borderBottom: '1px dashed #dce3ec',
                    }}
                  >
                    <div>
                      <div className="num-tabular" style={{ fontSize: 12.5, color: '#1E876C', fontWeight: 700, marginBottom: 4 }}>
                        0{idx + 1}  {n.date}
                      </div>
                      <h4 style={{ margin: '0 0 8px', fontSize: 18, color: '#222' }}>{n.title}</h4>
                      <p style={{ margin: '0 0 12px', fontSize: 14, color: '#556575', lineHeight: 1.7 }}>
                        {n.summaryLines.join('；')}
                      </p>
                      <button type="button" className="sk-link-btn" style={{ paddingLeft: 0, color: '#1E876C' }} onClick={() => openNodeReader(n)}>
                        展开详情与编辑 <ArrowRight size={14} />
                      </button>
                    </div>
                    <div style={{ background: '#f5f8fa', borderRadius: 16, padding: 14, display: 'grid', placeItems: 'center' }}>
                      <img src={n.image} alt={n.title} style={{ width: 132, height: 100, objectFit: 'contain' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ====================================================================
          L1 粘性双栏站点阅读器（对标 Iwatsuki /cases：左无框水彩+金句，右舒展白卡）
      ==================================================================== */}
      {selectedNode && (
        <div className="sk-modal-backdrop no-print" onClick={() => setSelectedNode(null)}>
          <div className="jm-reader-box" onClick={(e) => e.stopPropagation()}>
            {/* 左栏：透明水彩插画 + 情绪气泡 + 上/下一站步进 */}
            <div className="jm-reader-stage">
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: '#1E68C9' }}>
                    {selectedNode.stageName}
                  </span>
                  <span className="num-tabular" style={{ fontSize: 12.5, color: '#676767' }}>
                    {selectedNode.date}
                  </span>
                </div>

                <div style={{ display: 'grid', placeItems: 'center', padding: '16px 0 22px' }}>
                  <img
                    src={selectedNode.image}
                    alt={selectedNode.title}
                    style={{
                      maxWidth: '100%',
                      maxHeight: 220,
                      objectFit: 'contain',
                      filter: 'drop-shadow(0 8px 0 #d7dde6)',
                    }}
                  />
                </div>

                {selectedNode.stage === 3 && selectedNode.chenQuote && (
                  <div className="jm-quote-bubble">
                    <div style={{ fontSize: 12, color: '#1E876C', fontWeight: 700, marginBottom: 4 }}>
                      {patient.nickname}的心声
                    </div>
                    “{selectedNode.chenQuote}”
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="sk-link-btn"
                        style={{ padding: 0, color: '#1E68C9', fontSize: 12 }}
                        onClick={() => speakChinese(`${selectedNode.title}。${selectedNode.chenQuote}`)}
                      >
                        <Volume2 size={13} />
                        语音朗读这一站
                      </button>
                    </div>
                  </div>
                )}

                {selectedNode.familyNote && (
                  <div style={{ marginTop: 14, display: 'flex', gap: 10, alignItems: 'center', background: '#ffffff', borderRadius: 14, padding: '10px 14px' }}>
                    {selectedNode.familyNote.sticker && (
                      <img
                        src={selectedNode.familyNote.sticker}
                        alt={selectedNode.familyNote.role}
                        style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                      />
                    )}
                    <div style={{ fontSize: 13, color: '#455565', lineHeight: 1.55 }}>
                      <strong style={{ color: '#a94f17' }}>{selectedNode.familyNote.role}：</strong>“{selectedNode.familyNote.text}”
                    </div>
                  </div>
                )}
              </div>

              {/* 上/下一站无缝翻阅 */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTop: '1px dashed #d7dde6' }}>
                <button
                  type="button"
                  className="sk-link-btn"
                  disabled={selectedIndex <= 0}
                  onClick={() => stepNode(-1)}
                >
                  <ArrowLeft size={14} />
                  上一站
                </button>
                <span className="num-tabular" style={{ fontSize: 12, color: '#708094' }}>
                  {selectedIndex + 1} / {patient.journeyNodes.length}
                </span>
                <button
                  type="button"
                  className="sk-link-btn"
                  disabled={selectedIndex >= patient.journeyNodes.length - 1}
                  onClick={() => stepNode(1)}
                >
                  下一站
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>

            {/* 右栏：舒展白卡叙事 + 医护按需编辑 */}
            <div className="jm-reader-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
                <div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
                    <span className={`src-badge ${selectedNode.sourceType}`}>{selectedNode.sourceLabel}</span>
                    {selectedNode.spo2 && (
                      <span className="num-tabular" style={{ fontSize: 12.5, fontWeight: 700, color: selectedNode.spo2 < 90 ? '#DE4E31' : '#1E876C' }}>
                        SpO2 {selectedNode.spo2}%
                      </span>
                    )}
                    <span className="num-tabular" style={{ fontSize: 12.5, color: '#676767' }}>
                      心情 {selectedNode.moodScore}/5（{selectedNode.moodLabel}）
                    </span>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 21, color: '#222', lineHeight: 1.4 }}>{selectedNode.title}</h3>
                </div>
                <button type="button" className="sk-link-btn" aria-label="关闭详情" onClick={() => setSelectedNode(null)}>
                  <X size={18} />
                </button>
              </div>

              <div className="sk-drawer-section">
                <div className="sk-drawer-label">这一站发生了什么</div>
                <p style={{ margin: 0, fontSize: 15, color: '#222', lineHeight: 1.75 }}>
                  {selectedNode.summaryLines.join('；')}
                </p>
              </div>

              <div className="sk-drawer-section">
                <div className="sk-drawer-label">身体与诊疗叙事</div>
                <p style={{ margin: 0, fontSize: 14, color: '#334155', lineHeight: 1.75 }}>
                  {selectedNode.physicalDetails}
                </p>
              </div>

              <div className="sk-drawer-section">
                <div className="sk-drawer-label">生活日常与情绪叙事</div>
                <p style={{ margin: 0, fontSize: 14, color: '#334155', lineHeight: 1.75 }}>
                  {selectedNode.psychologicalDetails}
                </p>
              </div>

              {selectedNode.nursingNotes && (
                <div className="sk-drawer-section">
                  <div className="sk-drawer-label">照护与护理记录</div>
                  <p style={{ margin: 0, fontSize: 14, color: '#455565', lineHeight: 1.75 }}>
                    {selectedNode.nursingNotes}
                  </p>
                </div>
              )}

              {/* 医护端按需展开工具栏 + 本单元独立审核操作区 */}
              {isClinician && (
                <div style={{ paddingTop: 18 }}>
                  {/* 当前单日单元独立审核条 */}
                  {(() => {
                    const uStatus = selectedNode.reviewStatus ?? 'published';
                    return (
                      <div
                        style={{
                          padding: '12px 14px',
                          borderRadius: 10,
                          background: uStatus === 'published' ? '#f1faf6' : '#fbf7ef',
                          border: `1px solid ${uStatus === 'published' ? '#b8e2d2' : '#e5d4b3'}`,
                          marginBottom: 14,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: uStatus === 'published' ? '#166a54' : '#8f5004' }}>
                            本单元审核状态：
                            {uStatus === 'published'
                              ? '已终审投放（患者与家属端可见）'
                              : uStatus === 'nurse_reviewed'
                                ? '待科室管理员二级终审'
                                : '待责任护士一级初审'}
                          </span>
                          {selectedNode.nurseReviewedBy && (
                            <span style={{ fontSize: 12, color: '#67727c' }}>
                              初审：{selectedNode.nurseReviewedBy}
                              {selectedNode.deptApprovedBy ? ` ／ 终审：${selectedNode.deptApprovedBy}` : ''}
                            </span>
                          )}
                        </div>
                        {selectedNode.rejectReason && (
                          <div style={{ marginTop: 6, fontSize: 12.5, color: '#b53118' }}>
                            退回意见：{selectedNode.rejectReason}
                          </div>
                        )}
                        {uStatus !== 'published' && (
                          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            {role === 'nurse' && uStatus === 'draft' && (
                              <button
                                type="button"
                                className="sk-btn-primary"
                                style={{ minHeight: 34, padding: '5px 14px', fontSize: 13 }}
                                disabled={saving}
                                onClick={() => void submitUnitReview(selectedNode, 'approve')}
                              >
                                <ClipboardCheck size={14} />
                                本单元一级初审通过
                              </button>
                            )}
                            {role === 'department' && (
                              <>
                                <input
                                  className="sk-input"
                                  style={{ flex: '1 1 180px', minHeight: 34, padding: '5px 10px', fontSize: 12.5 }}
                                  placeholder="退回修改意见（仅退回时填写）"
                                  value={unitRejectNote}
                                  onChange={(e) => setUnitRejectNote(e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="sk-btn-primary"
                                  style={{ minHeight: 34, padding: '5px 14px', fontSize: 13 }}
                                  disabled={saving}
                                  onClick={() => void submitUnitReview(selectedNode, 'approve')}
                                >
                                  <CheckCircle2 size={14} />
                                  本单元终审投放
                                </button>
                                <button
                                  type="button"
                                  className="sk-link-btn"
                                  style={{ color: '#DE4E31', fontSize: 13 }}
                                  disabled={saving}
                                  onClick={() => void submitUnitReview(selectedNode, 'reject')}
                                >
                                  退回护士修改
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="sk-btn-ghost"
                      onClick={() => setShowEditPanel((v) => !v)}
                    >
                      <PencilLine size={14} />
                      {showEditPanel ? '收起编辑面板' : '编辑文案 / AI 润色'}
                    </button>
                    <button
                      type="button"
                      className="sk-btn-ghost"
                      disabled={saving}
                      onClick={() => toggleArtMode(selectedNode)}
                    >
                      画风：{selectedNode.artMode === 'watercolor' ? '水彩融合' : '原始真迹'}
                    </button>
                    <button
                      type="button"
                      className="sk-link-btn"
                      style={{ color: '#1E68C9' }}
                      onClick={() => {
                        setSelectedNode(null);
                        onJumpSwimlane(selectedNode.id);
                      }}
                    >
                      <Layers size={14} />
                      定位至泳道矩阵
                    </button>
                  </div>

                  {showEditPanel && (
                    <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px dashed #dce3ec' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div className="sk-field">
                          <label>站点标题</label>
                          <input className="sk-input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                        </div>
                        <div className="sk-field">
                          <label>牌匾短标签</label>
                          <input className="sk-input" value={editBadge} onChange={(e) => setEditBadge(e.target.value)} />
                        </div>
                      </div>
                      <div className="sk-field">
                        <label>主图摘要（每行一句）</label>
                        <textarea className="sk-textarea" rows={2} value={editLines} onChange={(e) => setEditLines(e.target.value)} />
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                        <button type="button" className="sk-btn-primary" disabled={saving} onClick={saveNodeEdits}>
                          <CheckCircle2 size={14} />
                          保存修改
                        </button>
                        <button type="button" className="sk-link-btn" style={{ color: '#DE4E31' }} disabled={saving} onClick={deleteNode}>
                          <Trash2 size={14} />
                          删除该站
                        </button>
                      </div>

                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          className="sk-input"
                          placeholder="输入 AI 局部修改指令，例如：改得更温暖通俗、去掉专业术语"
                          value={aiCmd}
                          onChange={(e) => setAiCmd(e.target.value)}
                        />
                        <button type="button" className="sk-btn-teal" style={{ flexShrink: 0 }} disabled={saving || !aiCmd.trim()} onClick={runAiRewrite}>
                          AI 润色
                        </button>
                      </div>

                      {selectedNode.illustrationPrompt && (
                        <details style={{ marginTop: 12, fontSize: 12, color: '#556575' }}>
                          <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#0278C7' }}>
                            查看内置规则 V2.0 四段式无字插画 Prompt（人设锁定 + 手部防错）
                          </summary>
                          <div
                            style={{
                              marginTop: 6,
                              padding: '8px 10px',
                              borderRadius: 8,
                              background: '#f5f8fa',
                              border: '1px solid #dce3ec',
                              lineHeight: 1.55,
                              wordBreak: 'break-word',
                            }}
                          >
                            {selectedNode.illustrationPrompt}
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          个人档案与完整四代家谱树弹窗（从顶部地标点进，告别首页信息过载）
      ==================================================================== */}
      {showProfileModal && (
        <div className="sk-modal-backdrop no-print" onClick={() => setShowProfileModal(false)}>
          <div className="sk-modal-box" onClick={(e) => e.stopPropagation()} style={{ width: 'min(760px, 95vw)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <strong style={{ fontSize: 19, color: '#222' }}>患者档案与四代近亲家谱树</strong>
              <button type="button" className="sk-link-btn" onClick={() => setShowProfileModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 16, alignItems: 'center', paddingBottom: 18, borderBottom: '1px dashed #dce3ec' }}>
              <img
                src={patient.avatar}
                alt={patient.name}
                style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', outline: '1px solid oklch(0 0 0 / 0.1)', outlineOffset: -1 }}
              />
              <div>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#222' }}>
                  {patient.name}
                  <span style={{ fontSize: 13.5, fontWeight: 500, color: '#676767', marginLeft: 10 }}>
                    {patient.gender} {patient.age}岁  住院号 {patient.id}  {patient.bedNo}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: '#676767', marginTop: 4 }}>
                  主管医生：{patient.doctor} ／ 责任护士：{patient.assignedNurseName} ／ 过敏史：{patient.allergies}
                </div>
              </div>
            </div>

            <div className="sk-drawer-section">
              <div className="sk-drawer-label">临床诊断与主诉</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#222' }}>{patient.diagnoses.join(' ／ ')}</div>
              <div style={{ fontSize: 13.5, color: '#556575', marginTop: 4 }}>主诉：{patient.chiefComplaint}</div>
            </div>

            <div className="sk-drawer-section" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
              <div>
                <div className="sk-drawer-label">既往病史与吸烟史</div>
                <div style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.7 }}>
                  {patient.pastHistory}；吸烟史：{patient.smokingHistory}
                </div>
              </div>
              <div>
                <div className="sk-drawer-label">关键检查摘要</div>
                <div style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.7 }}>{patient.keyExams}</div>
              </div>
            </div>

            <div className="sk-drawer-section">
              <div className="sk-drawer-label">四代近亲家谱树形图</div>
              <FamilyGenogramTree patient={patient} />
            </div>
          </div>
        </div>
      )}

      {/* 阶段三住院小结与外孙画作详情弹窗 */}
      {showStage3SummaryModal && (
        <div className="sk-modal-backdrop no-print" onClick={() => setShowStage3SummaryModal(false)}>
          <div className="jm-reader-box" onClick={(e) => e.stopPropagation()}>
            <div className="jm-reader-stage">
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#B8483E', marginBottom: 14 }}>
                  阶段三住院小结
                </div>
                <img
                  src="/assets/icu_main.jpg"
                  alt="ICU 暖光病房"
                  style={{ width: '100%', borderRadius: 16, marginBottom: 14, outline: '1px solid oklch(0 0 0 / 0.1)', outlineOffset: -1 }}
                />
                <img
                  src="/assets/grandson_kite_drawing.jpg"
                  alt="外孙小宝蜡笔画"
                  style={{ width: '100%', borderRadius: 14, outline: '1px solid oklch(0 0 0 / 0.1)', outlineOffset: -1 }}
                />
              </div>
            </div>
            <div className="jm-reader-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <h3 style={{ margin: 0, fontSize: 20, color: '#222' }}>住院七日责任护士小结</h3>
                <button type="button" className="sk-link-btn" onClick={() => setShowStage3SummaryModal(false)}>
                  <X size={18} />
                </button>
              </div>
              <div className="sk-drawer-section">
                <div className="sk-drawer-label">病程关键节点</div>
                <p style={{ margin: 0, fontSize: 14.5, color: '#334155', lineHeight: 1.8 }}>
                  从急诊转运入重症监护、无创呼吸机与插管呼吸支持，到 10月15日 写字板表达心声、10月16日 顺利拔管恢复说话、10月17日 听戏练缩唇呼吸，10月18日 平稳转回普通病房。
                </p>
              </div>
              <div className="sk-drawer-section">
                <div className="sk-drawer-label">责任护士寄语</div>
                <p style={{ margin: 0, fontSize: 14.5, color: '#166a54', lineHeight: 1.8 }}>
                  “老陈这七天一步一步闯过来了，写字板上的每一句话我们都记在心里。回家后按时吸药、坚持低流量吸氧，慢慢练，春天去公园陪小宝放风筝！”
                </p>
              </div>
              <div className="sk-drawer-section">
                <div className="sk-drawer-label">亲属祝福精选</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#a94f17' }}>
                  <Heart size={15} />
                  外孙小宝画的放风筝蜡笔画一直贴在床头柜旁，陪着外公度过最难熬的几天。
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* C10 居家康复贴士与缩唇呼吸/吸入器互动弹窗 */}
      {showRehabTool && (
        <div className="sk-modal-backdrop no-print" onClick={() => setShowRehabTool(false)}>
          <div className="sk-modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <strong style={{ fontSize: 19, color: '#1E68C9', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Wind size={19} />
                居家康复指导与适老贴士
              </strong>
              <button type="button" className="sk-link-btn" onClick={() => setShowRehabTool(false)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '150px minmax(0, 1fr)', gap: 24, alignItems: 'center', paddingBottom: 20, borderBottom: '1px dashed #dce3ec' }}>
              <div style={{ display: 'grid', placeItems: 'center' }}>
                <div className={`breath-ring ${breathPhase}`}>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 15 }}>{breathPhase === 'inhale' ? '鼻吸气' : '缩唇吹'}</div>
                    <div className="num-tabular" style={{ fontSize: 22 }}>{breathSec} 秒</div>
                  </div>
                </div>
              </div>
              <div>
                <h4 style={{ margin: '0 0 6px', fontSize: 16, color: '#222' }}>缩唇呼吸节拍（吸 2 秒，吹 4 秒）</h4>
                <p style={{ margin: 0, fontSize: 14, color: '#556575', lineHeight: 1.75 }}>
                  闭嘴用鼻慢慢吸气 2 秒，然后像吹蜡烛一样把嘴唇缩成小圆，均匀缓慢吐气 4 秒，每天早晚各练 5 分钟。
                </p>
              </div>
            </div>

            <div className="sk-drawer-section">
              <div className="sk-drawer-label">吸入器 1-2-3 规范步骤</div>
              <ol style={{ margin: 0, paddingLeft: 18, fontSize: 14, color: '#334155', lineHeight: 1.85 }}>
                <li><strong>一呼空：</strong>远离药口，先轻轻把肺里的气呼干净；</li>
                <li><strong>二深吸屏气：</strong>含紧吸嘴平稳深吸到底，屏住呼吸 5 到 10 秒再慢慢呼出；</li>
                <li><strong>三深漱口：</strong>含激素类吸入药吸完务必立即清水深漱口并吐掉，预防咽喉鹅口疮。</li>
              </ol>
            </div>

            <div className="sk-drawer-section">
              <div className="sk-drawer-label">家庭氧疗与饮食防受凉</div>
              <p style={{ margin: 0, fontSize: 14, color: '#455565', lineHeight: 1.8 }}>
                保持 1–2 升/分低流量吸氧（严禁自行盲目调大氧流量）；饮食温软少食多餐、多吃优质蛋白；降温大风天气戴围巾护住口鼻。
              </p>
            </div>
          </div>
        </div>
      )}
      {/* 标准 A3 满幅患者旅程地图实时预览与打印弹窗 */}
      {showA3Preview && (
        <A3PreviewModal
          patient={patient}
          role={role}
          onClose={() => setShowA3Preview(false)}
        />
      )}
    </section>
  );
};
