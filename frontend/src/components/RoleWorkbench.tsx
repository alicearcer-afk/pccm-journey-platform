import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  FileImage,
  FilePlus2,
  Heart,
  Lock,
  MessageSquareHeart,
  Mic,
  PencilLine,
  ScanText,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Star,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import {
  BUILTIN_STICKERS,
  LOCAL_QUICK_KEYWORDS,
  ONLINE_QUICK_KEYWORDS,
  STICKER_CATEGORIES,
  STICKER_SOURCES,
  StickerAsset,
  StickerCategoryId,
  searchFreeOnlineStickers,
} from '../data/stickerLibrary';
import {
  AppState,
  ClinicalAlert,
  DailyBrief,
  HandoverLog,
  JourneyNode,
  ManagementFeedback,
  PatientRecord,
  PortalRole,
  PostDischargeLog,
  apiRequest,
  speakChinese,
} from '../api';
import { AnimatedList } from './motion/MotionPrimitives';

interface RoleWorkbenchProps {
  role: PortalRole;
  mode: 'workbench' | 'briefs';
  appState: AppState;
  patient: PatientRecord;
  activeNurseId: string;
  activeFamilyId: string;
  geminiKey: string;
  requestedSubpage?: { target: 'followup'; seq: number } | null;
  onChangeNurse: (id: string) => void;
  onChangeFamily: (id: string) => void;
  onStateUpdated: (next: AppState, toastMsg?: string) => void;
  onSwitchPatient: (patientId: string) => void;
  onJumpMap: () => void;
  onTriggerRedAlertModal: (payload: { title: string; guidance: string; signals: string[] }) => void;
}

type DetailDrawerPayload =
  | { kind: 'brief'; brief: DailyBrief & { _patientId: string } }
  | { kind: 'alert'; alert: ClinicalAlert & { _pid: string } }
  | { kind: 'handover'; log: HandoverLog }
  | { kind: 'safety' }
  | { kind: 'followup_log'; log: PostDischargeLog };

const URGENCY_RANK: Record<string, number> = { red: 0, yellow: 1, green: 2 };

interface MoodEmotionOption {
  label: string;
  score: number;
}

const MOOD_EMOTION_GROUPS: Array<{
  id: 'warm' | 'calm' | 'longing' | 'distress';
  title: string;
  items: MoodEmotionOption[];
}> = [
  {
    id: 'warm',
    title: '积极温暖',
    items: [
      { label: '开心轻快', score: 5 },
      { label: '心里踏实', score: 4 },
      { label: '松快解闷', score: 4 },
      { label: '感激暖心', score: 5 },
      { label: '信心满满', score: 5 },
      { label: '盼着回家', score: 4 },
    ],
  },
  {
    id: 'calm',
    title: '平静休养',
    items: [
      { label: '平稳安稳', score: 3 },
      { label: '平静放松', score: 4 },
      { label: '困倦想睡', score: 3 },
      { label: '安静放空', score: 3 },
    ],
  },
  {
    id: 'longing',
    title: '思念牵挂',
    items: [
      { label: '想家念亲人', score: 3 },
      { label: '孤单想聊天', score: 2 },
      { label: '怕拖累家人', score: 2 },
      { label: '惦记家里事', score: 3 },
    ],
  },
  {
    id: 'distress',
    title: '不适波动',
    items: [
      { label: '有点憋闷', score: 2 },
      { label: '疲惫无力', score: 2 },
      { label: '紧张发慌', score: 1 },
      { label: '委屈难过', score: 2 },
      { label: '烦躁睡不着', score: 1 },
      { label: '担心病情', score: 2 },
    ],
  },
];

const MOOD_SCORE_LOOKUP: Record<string, number> = Object.fromEntries(
  MOOD_EMOTION_GROUPS.flatMap((g) => g.items.map((it) => [it.label, it.score]))
);

const FEEDBACK_CATEGORIES = [
  '病房环境',
  '医患沟通',
  '护理照护',
  '诊疗流程',
  '人文关怀',
  '后勤设施',
  '其他建议',
];

const FEEDBACK_SATISFACTION_OPTIONS = [
  { score: 5, label: '非常满意' },
  { score: 4, label: '比较满意' },
  { score: 3, label: '一般' },
  { score: 2, label: '有待改进' },
  { score: 1, label: '亟需改进' },
];

const FEEDBACK_STATUS_META: Record<'pending' | 'in_progress' | 'resolved', { label: string; cls: string }> = {
  pending: { label: '待科室审阅', cls: 'is-pending' },
  in_progress: { label: '改进落实中', cls: 'is-in_progress' },
  resolved: { label: '已采纳改进', cls: 'is-resolved' },
};

export const RoleWorkbench: React.FC<RoleWorkbenchProps> = ({
  role,
  mode,
  appState,
  patient,
  activeNurseId,
  activeFamilyId,
  geminiKey,
  requestedSubpage,
  onChangeNurse,
  onChangeFamily,
  onStateUpdated,
  onSwitchPatient,
  onJumpMap,
  onTriggerRedAlertModal,
}) => {
  const [busy, setBusy] = useState(false);
  const [briefFilter, setBriefFilter] = useState<'all' | 'red' | 'yellow' | 'green'>('all');
  const [briefsExpanded, setBriefsExpanded] = useState(false);
  const [detailDrawer, setDetailDrawer] = useState<DetailDrawerPayload | null>(null);

  useEffect(() => {
    if (!detailDrawer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailDrawer(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailDrawer]);

  // 科室端：自由粘贴病历 / 图片 OCR 一键建档
  const DEFAULT_SAMPLE_MEDICAL_RECORD =
    '患者：赵建军（化名），男，66岁，15床，主管医生：李明远。过敏史：无药物过敏史。主诉：受凉发热咳嗽 5 天，活动后胸闷气短 1 天。诊断：社区获得性肺炎伴轻度低氧血症。检查：胸部 CT 示右下肺斑片影，静息指氧 92%。';
  const [rawMedicalRecord, setRawMedicalRecord] = useState('');
  const [intakeOcrBusy, setIntakeOcrBusy] = useState(false);
  const [intakeOcrHint, setIntakeOcrHint] = useState('');
  const [intakeOcrImages, setIntakeOcrImages] = useState<Array<{ key: string; name: string; dataUrl: string }>>([]);
  const [assignedNewNurse, setAssignedNewNurse] = useState(appState.nurses[0]?.id ?? 'nurse_zhang');

  // 护士端：权限移交（附世田谷纪念病院式复选二次确认门控）
  const [handoverTo, setHandoverTo] = useState(
    appState.nurses.find((n) => n.id !== patient.assignedNurseId)?.id ?? appState.nurses[0]?.id ?? ''
  );
  const [handoverReason, setHandoverReason] = useState('晚班轮休换班交接');
  const [confirmHandoverChecked, setConfirmHandoverChecked] = useState(false);

  // 逐日单元独立审核状态（按 nodeId 隔离退回意见与确认勾选，互不串台）
  const [unitReviewFilter, setUnitReviewFilter] = useState<'pending' | 'all'>('pending');
  const [unitRejectNotes, setUnitRejectNotes] = useState<Record<string, string>>({});
  const [unitPublishConfirmed, setUnitPublishConfirmed] = useState<Record<string, boolean>>({});
  const [lastCreatedNode, setLastCreatedNode] = useState<JourneyNode | null>(null);

  // 逐日审核队列内直接就地编辑本单元（无需跳回旅程地图）
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editUnitBadge, setEditUnitBadge] = useState('');
  const [editUnitTitle, setEditUnitTitle] = useState('');
  const [editUnitSummary, setEditUnitSummary] = useState('');
  const [editUnitQuote, setEditUnitQuote] = useState('');
  const [editUnitImage, setEditUnitImage] = useState('');
  const [editUnitAiCmd, setEditUnitAiCmd] = useState('');
  const [editUnitBusy, setEditUnitBusy] = useState(false);

  const toggleUnitInlineEditor = (node: JourneyNode) => {
    if (editingUnitId === node.id) {
      setEditingUnitId(null);
      return;
    }
    setEditingUnitId(node.id);
    setEditUnitBadge(node.badge);
    setEditUnitTitle(node.title);
    setEditUnitSummary(node.summaryLines.join('\n'));
    setEditUnitQuote(node.chenQuote ?? '');
    setEditUnitImage('');
    setEditUnitAiCmd('');
  };

  const saveUnitInlineEdits = async (node: JourneyNode) => {
    setEditUnitBusy(true);
    try {
      const body: Record<string, unknown> = {
        patientId: patient.id,
        nodeId: node.id,
        badge: editUnitBadge.trim() || node.badge,
        title: editUnitTitle.trim() || node.title,
        summaryLines: editUnitSummary
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      if (node.stage === 3) {
        body.chenQuote = editUnitQuote.trim();
      }
      if (editUnitImage) {
        body.image = editUnitImage;
      }
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/nodes/update', {
        method: 'POST',
        body,
      });
      setEditingUnitId(null);
      setEditUnitImage('');
      onStateUpdated(res.state, `已就地保存「${node.date} ${editUnitBadge.trim() || node.badge}」的修改`);
    } finally {
      setEditUnitBusy(false);
    }
  };

  const runUnitInlineAiRewrite = async (node: JourneyNode) => {
    if (!editUnitAiCmd.trim()) return;
    setEditUnitBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; node?: JourneyNode; state: AppState }>('/api/nodes/ai-rewrite', {
        method: 'POST',
        body: { patientId: patient.id, nodeId: node.id, instruction: editUnitAiCmd.trim() },
        geminiKey,
      });
      if (res.node?.summaryLines) {
        setEditUnitSummary(res.node.summaryLines.join('\n'));
      }
      setEditUnitAiCmd('');
      onStateUpdated(res.state, `AI 已按规则手册 V2.0 润色「${node.date} ${node.badge}」`);
    } finally {
      setEditUnitBusy(false);
    }
  };

  const deleteUnitInline = async (node: JourneyNode) => {
    if (!window.confirm(`确认删除「${node.date} ${node.badge}」这个旅程地图单元吗？`)) return;
    setEditUnitBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/nodes/update', {
        method: 'POST',
        body: { patientId: patient.id, nodeId: node.id, deleteNode: true },
      });
      setEditingUnitId(null);
      onStateUpdated(res.state, `已删除「${node.date} ${node.badge}」`);
    } finally {
      setEditUnitBusy(false);
    }
  };

  const renderUnitInlineEditor = (node: JourneyNode) => {
    if (editingUnitId !== node.id) return null;
    return (
      <div
        style={{
          marginTop: 12,
          padding: '14px 16px',
          background: '#f6f2ea',
          border: '1px solid #dfd8cc',
          borderRadius: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <strong style={{ fontSize: 13.5, color: '#0278C7' }}>
            就地编辑本单元（{node.date}）
          </strong>
          <button
            type="button"
            className="sk-link-btn"
            onClick={() => setEditingUnitId(null)}
          >
            收起编辑
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 10, marginBottom: 10 }}>
          <div>
            <label className="rea-wb-label" style={{ fontSize: 12.5, marginBottom: 4 }}>
              牌匾短标签（建议 4–6 字）
            </label>
            <input
              className="rea-wb-input"
              style={{ minHeight: 36, fontSize: 13 }}
              value={editUnitBadge}
              onChange={(e) => setEditUnitBadge(e.target.value)}
            />
          </div>
          <div>
            <label className="rea-wb-label" style={{ fontSize: 12.5, marginBottom: 4 }}>
              单元标题
            </label>
            <input
              className="rea-wb-input"
              style={{ minHeight: 36, fontSize: 13 }}
              value={editUnitTitle}
              onChange={(e) => setEditUnitTitle(e.target.value)}
            />
          </div>
        </div>

        <div style={{ marginBottom: 10 }}>
          <label className="rea-wb-label" style={{ fontSize: 12.5, marginBottom: 4 }}>
            主图事实短句（每行一句，建议 10–14 字，自动按规则手册 V2.0 净化）
          </label>
          <textarea
            className="rea-wb-textarea"
            rows={3}
            style={{ fontSize: 13 }}
            value={editUnitSummary}
            onChange={(e) => setEditUnitSummary(e.target.value)}
          />
        </div>

        {node.stage === 3 && (
          <div style={{ marginBottom: 10 }}>
            <label className="rea-wb-label" style={{ fontSize: 12.5, marginBottom: 4 }}>
              住院患者心声（仅阶段三展示）
            </label>
            <input
              className="rea-wb-input"
              style={{ minHeight: 36, fontSize: 13 }}
              value={editUnitQuote}
              onChange={(e) => setEditUnitQuote(e.target.value)}
            />
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
          <label className="rea-wb-btn-outline" style={{ minHeight: 34, padding: '4px 12px', fontSize: 12.5, cursor: 'pointer' }}>
            <FileImage size={13} />
            {editUnitImage ? '已选新图片（点保存生效）' : '更换单元图片'}
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => handleImageFile(e.target.files?.[0], setEditUnitImage)}
            />
          </label>
          {editUnitImage && (
            <button type="button" className="sk-link-btn" onClick={() => setEditUnitImage('')}>
              取消换图
            </button>
          )}
          <div style={{ display: 'flex', gap: 6, flex: '1 1 260px' }}>
            <input
              className="rea-wb-input"
              style={{ minHeight: 34, fontSize: 12.5, flex: 1 }}
              placeholder="输入 AI 润色指令，例如：改得更温暖通俗、精简字数"
              value={editUnitAiCmd}
              onChange={(e) => setEditUnitAiCmd(e.target.value)}
            />
            <button
              type="button"
              className="rea-wb-btn-sand"
              style={{ minHeight: 34, padding: '4px 12px', fontSize: 12.5, flexShrink: 0 }}
              disabled={editUnitBusy || !editUnitAiCmd.trim()}
              onClick={() => void runUnitInlineAiRewrite(node)}
            >
              AI 润色
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="rea-wb-btn-primary"
              style={{ minHeight: 36, padding: '5px 16px', fontSize: 13 }}
              disabled={editUnitBusy}
              onClick={() => void saveUnitInlineEdits(node)}
            >
              <CheckCircle2 size={14} />
              {editUnitBusy ? '保存中...' : '保存本单元修改'}
            </button>
            <button
              type="button"
              className="rea-wb-btn-outline"
              style={{ minHeight: 36, padding: '5px 14px', fontSize: 13 }}
              onClick={() => setEditingUnitId(null)}
            >
              取消
            </button>
          </div>
          <button
            type="button"
            className="sk-link-btn"
            style={{ color: '#DE4E31', fontSize: 12.5 }}
            disabled={editUnitBusy}
            onClick={() => void deleteUnitInline(node)}
          >
            <Trash2 size={13} />
            删除此单元
          </button>
        </div>
      </div>
    );
  };

  const draftUnits = useMemo(
    () => patient.journeyNodes.filter((n) => (n.reviewStatus ?? 'published') === 'draft'),
    [patient.journeyNodes]
  );
  const nurseReviewedUnits = useMemo(
    () => patient.journeyNodes.filter((n) => (n.reviewStatus ?? 'published') === 'nurse_reviewed'),
    [patient.journeyNodes]
  );
  const publishedUnitsCount = useMemo(
    () => patient.journeyNodes.filter((n) => (n.reviewStatus ?? 'published') === 'published').length,
    [patient.journeyNodes]
  );

  // 济生会左侧目录当前显示页（每次仅展示一页）
  const [activePageId, setActivePageId] = useState(() =>
    role === 'department' ? 'dept-intake' : role === 'nurse' ? 'nurse-upload' : ''
  );

  const allDeptFeedbacks = useMemo(() => {
    if (role !== 'department') return [] as ManagementFeedback[];
    return appState.patients.flatMap((p) => p.managementFeedbacks ?? []);
  }, [appState.patients, role]);

  const pendingDeptFeedbacksCount = useMemo(
    () => allDeptFeedbacks.filter((f) => f.status !== 'resolved').length,
    [allDeptFeedbacks]
  );

  const myOwnFeedbacks = useMemo(
    () => (role === 'patient' || role === 'family' ? patient.managementFeedbacks ?? [] : []),
    [patient.managementFeedbacks, role]
  );

  const isDischarged = Boolean(patient.isDischarged);

  const tocItems = useMemo(() => {
    if (role === 'nurse') {
      return [
        { id: 'nurse-review', label: '每日单元初审', count: draftUnits.length },
        {
          id: 'nurse-followup',
          label: isDischarged ? '出院居家随访监测' : '出院居家随访（待出院解锁）',
          count: isDischarged ? patient.postDischargeLogs.length : undefined,
        },
        { id: 'nurse-safety', label: '高危护理与过敏注意', danger: true, count: patient.highRiskAlerts.length },
        { id: 'nurse-handover', label: '责任护士权限移交' },
        { id: 'nurse-logs', label: '责任交接记录', count: patient.handoverLogs.length },
      ];
    }
    if (role === 'department') {
      return [
        {
          id: 'dept-alerts',
          label: '医院后台实时警报',
          danger: true,
          count: appState.patients.flatMap((p) => p.alerts).filter((a) => a.status === 'open').length,
        },
        {
          id: 'dept-review',
          label: '每日单元二级终审',
          count: nurseReviewedUnits.length + draftUnits.length,
        },
        {
          id: 'dept-feedback',
          label: '患者与亲属改进反馈',
          count: pendingDeptFeedbacksCount,
        },
        {
          id: 'dept-followup',
          label: isDischarged ? '居家随访监测' : '居家随访（待出院解锁）',
          count: isDischarged ? patient.postDischargeLogs.length : undefined,
        },
      ];
    }
    if (role === 'patient') {
      return [
        { id: 'patient-mood', label: '第一步：点选今天心情' },
        { id: 'patient-say', label: '第二步：需求与感受' },
        { id: 'patient-message', label: '第三步：给医护与家人留言', count: patient.blessings.length },
        {
          id: 'patient-followup',
          label: isDischarged ? '第四步：出院居家随访' : '第四步：出院居家（未解锁）',
          count: isDischarged ? patient.postDischargeLogs.length : undefined,
        },
        { id: 'patient-feedback', label: '给医院提建议（仅科室可见）', count: myOwnFeedbacks.length },
      ];
    }
    return [
      { id: 'family-proxy', label: '实名代填与祝福发送' },
      { id: 'family-wall', label: '家人与患者留言墙', count: patient.blessings.length },
      {
        id: 'family-followup',
        label: isDischarged ? '居家随访协同打卡' : '居家随访（出院后解锁）',
        count: isDischarged ? patient.postDischargeLogs.length : undefined,
      },
      { id: 'family-feedback', label: '医院改进反馈（仅科室可见）', count: myOwnFeedbacks.length },
    ];
  }, [
    role,
    isDischarged,
    patient.highRiskAlerts.length,
    patient.handoverLogs.length,
    patient.postDischargeLogs.length,
    patient.blessings.length,
    draftUnits.length,
    nurseReviewedUnits.length,
    pendingDeptFeedbacksCount,
    myOwnFeedbacks.length,
    appState.patients,
  ]);

  useEffect(() => {
    if (role === 'department') {
      setActivePageId('dept-intake');
    } else if (role === 'nurse') {
      setActivePageId('nurse-upload');
    } else {
      setActivePageId(tocItems[0]?.id ?? '');
    }
  }, [mode, role]);

  useEffect(() => {
    if (mode !== 'workbench' || !requestedSubpage) return;
    if (requestedSubpage.target === 'followup') {
      const targetId =
        role === 'department'
          ? 'dept-followup'
          : role === 'nurse'
            ? 'nurse-followup'
            : role === 'patient'
              ? 'patient-followup'
              : 'family-followup';
      setActivePageId(targetId);
    }
  }, [requestedSubpage, mode, role]);

  const currentPageId =
    (role === 'department' && activePageId === 'dept-intake') ||
    (role === 'nurse' && activePageId === 'nurse-upload') ||
    tocItems.some((t) => t.id === activePageId)
      ? activePageId
      : tocItems[0]?.id ?? '';

  const selectPage = (id: string) => {
    setActivePageId(id);
  };

  // 护士端：极简自由文字 + 图片上传
  const DEFAULT_SAMPLE_NURSE_LOG =
    '10月19日 查房复测体温 36.5℃，指氧 SpO2 96%，双肺呼吸音较前清晰；气道分泌物略多，指导缩唇呼吸与有效咳嗽排痰。中午老陈高兴吃了半个软烂肉夹馍配小米汤，老伴来探视送来热毛巾，下午精神很踏实。';
  const [nurseRawText, setNurseRawText] = useState('');
  const [nurseImageDataUrl, setNurseImageDataUrl] = useState('');
  const [nurseVoiceActive, setNurseVoiceActive] = useState(false);
  const [nurseVoiceSeconds, setNurseVoiceSeconds] = useState(0);
  const [nurseVoiceBusy, setNurseVoiceBusy] = useState(false);
  const [nurseInputHint, setNurseInputHint] = useState('');
  const [nurseOcrBusy, setNurseOcrBusy] = useState(false);
  const nurseVoiceTimerRef = useRef<number | null>(null);
  const nurseFallbackRecRef = useRef<MediaRecorder | null>(null);
  const nurseFallbackStreamRef = useRef<MediaStream | null>(null);
  const nurseFallbackChunksRef = useRef<Blob[]>([]);
  const [lastExtracted, setLastExtracted] = useState<{
    dateLabel: string;
    badge: string;
    spo2: number;
    temp: string;
    moodScore: number;
    moodLabel: string;
    physicalModel: string;
    psychologicalModel: string;
  } | null>(null);
  const [showExtractDetail, setShowExtractDetail] = useState(false);

  // 患者端 / 家属端（支持多维复合心情标签多选 + 自定义情绪词 + 1–5 整体分联动）
  const [moodScore, setMoodScore] = useState(4);
  const [selectedMoodTags, setSelectedMoodTags] = useState<string[]>(['心里踏实']);
  const [customMoodInput, setCustomMoodInput] = useState('');
  const [moodText, setMoodText] = useState('');
  const [needText, setNeedText] = useState('');
  const [difficultyText, setDifficultyText] = useState('');
  const [conditionText, setConditionText] = useState('');

  const toggleMoodTag = (label: string) => {
    setSelectedMoodTags((prev) => {
      const exists = prev.includes(label);
      const next = exists ? prev.filter((item) => item !== label) : [...prev, label];
      const scored = next
        .map((tag) => MOOD_SCORE_LOOKUP[tag])
        .filter((v): v is number => typeof v === 'number');
      if (scored.length > 0) {
        const avg = Math.round(scored.reduce((acc, v) => acc + v, 0) / scored.length);
        setMoodScore(Math.max(1, Math.min(5, avg)));
      }
      return next;
    });
  };

  const addCustomMoodTag = () => {
    const clean = customMoodInput.trim();
    if (!clean) return;
    setSelectedMoodTags((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setCustomMoodInput('');
  };

  // 家属祝福 & 患者本人给医护/家人留言（支持文字 / 真实录音与音频上传 / 照片画作 / 免费开源贴纸库）
  const [blessingKind, setBlessingKind] = useState<'text' | 'audio' | 'image' | 'sticker'>('text');
  const [blessingText, setBlessingText] = useState('');
  const [blessingSticker, setBlessingSticker] = useState('/assets/sticker_kite.jpg');
  const [blessingStickerName, setBlessingStickerName] = useState('小宝风筝');
  const [attachedStickers, setAttachedStickers] = useState<Array<{ key: string; src: string; name: string }>>([]);
  const [blessingImage, setBlessingImage] = useState('');
  const [patientMsgRecipient, setPatientMsgRecipient] = useState('全体医护与家人');

  const addStickerToComposer = (st: { src: string; name: string }) => {
    setBlessingSticker(st.src);
    setBlessingStickerName(st.name);
    setAttachedStickers((prev) => {
      const nextItem = { key: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, src: st.src, name: st.name };
      return prev.length >= 6 ? [...prev.slice(1), nextItem] : [...prev, nextItem];
    });
  };

  const removeStickerFromComposer = (key: string) => {
    setAttachedStickers((prev) => {
      const next = prev.filter((item) => item.key !== key);
      if (next.length > 0) {
        setBlessingSticker(next[0].src);
        setBlessingStickerName(next[0].name);
      }
      return next;
    });
  };

  const patientRecipientOptions = useMemo(() => {
    const opts: Array<{ id: string; label: string; kind: 'all' | 'doctor' | 'nurse' | 'family' | 'grandson' }> = [
      { id: '全体医护与家人', label: '全体医护与家人', kind: 'all' },
      { id: `${patient.doctor}医生`, label: `${patient.doctor}医生（主管医生）`, kind: 'doctor' },
      { id: `责任护士（${patient.assignedNurseName}）`, label: `责任护士（${patient.assignedNurseName}）`, kind: 'nurse' },
    ];
    patient.familyAccounts.forEach((f) => {
      opts.push({
        id: `${f.relation}（${f.name}）`,
        label: `${f.relation}（${f.name}）`,
        kind: 'family',
      });
    });
    if (patient.genogram.g4.some((g) => g.label.includes('小宝') || g.label.includes('外孙'))) {
      opts.push({ id: '外孙小宝', label: '外孙小宝（8岁）', kind: 'grandson' });
    }
    return opts;
  }, [patient.assignedNurseName, patient.doctor, patient.familyAccounts, patient.genogram.g4]);

  const patientQuickMessages = useMemo(() => {
    if (patientMsgRecipient.includes('医生')) {
      return [
        '谢谢大夫耐心画图讲清楚，我心里踏实多了！',
        '今天喘气比前两天松快，我一定好好配合治疗。',
        '出院回家后我一定按时吸药、不再受凉。',
      ];
    }
    if (patientMsgRecipient.includes('护士')) {
      return [
        '姑娘辛苦了，天天在床旁守着照顾我真暖心！',
        '写字板和吸药大字步骤签太实用了，谢谢你们。',
        '麻烦帮我给家人报个平安，今天精神头不错！',
      ];
    }
    if (patientMsgRecipient.includes('小宝')) {
      return [
        '小宝画的风筝太神气啦，外公天天睁眼就看着呢！',
        '等外公养好身子出院，就带你去公园放风筝！',
        '在学校要听妈妈的话，外公很快就回家啦。',
      ];
    }
    if (patientMsgRecipient.includes('老伴')) {
      return [
        '别太累着自己，回家我想喝你小火慢熬的小米粥！',
        '阳台那几盆花替我多照看着，我这边一天比一天稳当。',
        '听见你的声音我就踏实了，安心等我回家！',
      ];
    }
    if (patientMsgRecipient.includes('女儿') || patientMsgRecipient.includes('女婿')) {
      return [
        '你们别操心家里和花销，我听大夫话好好养病！',
        '谢谢你们跑前跑后还洗净滤网、拷好我爱听的戏！',
        '我今天状态很好，你们工作注意休息别熬夜。',
      ];
    }
    return [
      '谢谢大夫、护士和全家人的陪伴，我心里特别暖和！',
      '今天喘气轻快多了，大家别挂念，我一定快快好起来！',
      '家里人的画和语音我都收到啦，满满都是盼头！',
    ];
  }, [patientMsgRecipient]);

  const parseBlessingDisplay = (raw: string) => {
    let working = raw;
    let extraStickers: string[] = [];
    const stMatch = working.match(/\s*\[\[stickers:([^\]]+)\]\]\s*$/);
    if (stMatch) {
      extraStickers = stMatch[1]
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      working = working.slice(0, stMatch.index).trim();
    }
    const match = working.match(/^【致\s*([^】]+)】\s*(.*)$/);
    if (match) {
      return { recipient: match[1].trim(), body: match[2].trim(), extraStickers };
    }
    return { recipient: '', body: working, extraStickers };
  };

  // 真语音录音与上传状态
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [blessingAudioUrl, setBlessingAudioUrl] = useState('');
  const [blessingAudioDuration, setBlessingAudioDuration] = useState('');
  const [audioStatusHint, setAudioStatusHint] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recStartRef = useRef<number>(0);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  // 免费贴纸库分类、本地秒搜、来源筛选、分页与在线搜索状态（349 枚本地 + 万级在线）
  const [stickerCategory, setStickerCategory] = useState<StickerCategoryId>('mood');
  const [localStickerQuery, setLocalStickerQuery] = useState('');
  const [stickerSourceFilter, setStickerSourceFilter] = useState('all');
  const [stickerPage, setStickerPage] = useState(1);
  const [onlineStickerQuery, setOnlineStickerQuery] = useState('花');
  const [onlineStickers, setOnlineStickers] = useState<StickerAsset[]>([]);
  const [onlineStickerLoading, setOnlineStickerLoading] = useState(false);
  const [onlineStickerError, setOnlineStickerError] = useState('');

  useEffect(() => {
    return () => {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (nurseVoiceTimerRef.current) window.clearInterval(nurseVoiceTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (nurseFallbackStreamRef.current) {
        nurseFallbackStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      try {
        speechRecRef.current?.stop();
      } catch {
        // 忽略语音转写停止异常
      }
    };
  }, []);

  const stopNurseVoiceInput = () => {
    if (nurseVoiceTimerRef.current) {
      window.clearInterval(nurseVoiceTimerRef.current);
      nurseVoiceTimerRef.current = null;
    }
    if (nurseFallbackRecRef.current && nurseFallbackRecRef.current.state !== 'inactive') {
      nurseFallbackRecRef.current.stop();
    }
    setNurseVoiceActive(false);
  };

  const startNurseVoiceInput = async () => {
    setNurseInputHint('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setNurseInputHint('当前环境不支持麦克风录音，请直接输入文字或点击右侧「OCR 识别图片」。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      nurseFallbackStreamRef.current = stream;
      nurseFallbackChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      nurseFallbackRecRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) nurseFallbackChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(nurseFallbackChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        nurseFallbackStreamRef.current = null;
        if (blob.size < 200) {
          setNurseInputHint('录音时间过短，请重试并贴近麦克风清晰口述。');
          return;
        }
        const reader = new FileReader();
        reader.onload = async () => {
          if (typeof reader.result !== 'string') return;
          setNurseVoiceBusy(true);
          setNurseInputHint('正在调用本机离线中文语音引擎转写，请稍候...');
          try {
            const res = await apiRequest<{ ok: boolean; text: string; engine?: string; detail?: string }>(
              '/api/asr/transcribe',
              { method: 'POST', body: { audioDataUrl: reader.result }, geminiKey }
            );
            if (res.ok && res.text.trim()) {
              setNurseRawText((prev) => {
                const base = prev.trim();
                const sep = base && !/[。！？；.!?;]$/.test(base) ? '。' : '';
                return base ? `${base}${sep}\n${res.text.trim()}` : res.text.trim();
              });
              setNurseInputHint(`已通过 ${res.engine ?? '本机离线中文语音引擎'} 转写 ${res.text.trim().length} 字并填入记录框。`);
            } else {
              setNurseInputHint(res.detail || '未识别到清晰人声，请贴近麦克风重新口述。');
            }
          } catch (err) {
            setNurseInputHint(err instanceof Error ? `语音转写失败：${err.message}` : '语音转写失败，请重试。');
          } finally {
            setNurseVoiceBusy(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      setNurseVoiceSeconds(0);
      setNurseVoiceActive(true);
      setNurseInputHint('正在录音，说完后点击「停止并转文字」即可离线精准转写...');
      nurseVoiceTimerRef.current = window.setInterval(() => {
        setNurseVoiceSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setNurseInputHint('未能获取麦克风权限，请在浏览器允许麦克风访问后重试。');
    }
  };

  const runNurseOcrOnDataUrl = async (dataUrl: string) => {
    if (!dataUrl) return;
    setNurseOcrBusy(true);
    setNurseInputHint('正在执行高精度中文 OCR 识别，请稍候...');
    try {
      const res = await apiRequest<{ ok: boolean; text: string; engine: string }>(
        '/api/ocr/extract',
        { method: 'POST', body: { imageDataUrl: dataUrl }, geminiKey }
      );
      if (res.text && res.text.trim()) {
        setNurseRawText((prev) => {
          const base = prev.trim();
          const ocrChunk = `【OCR识别】${res.text.trim()}`;
          return base ? `${base}\n${ocrChunk}` : ocrChunk;
        });
        setNurseInputHint(`已通过 ${res.engine} 识别 ${res.text.trim().length} 字并自动追加到记录框。`);
      } else {
        setNurseInputHint(`已完成 ${res.engine} 扫描，图片中未检出可读文字（图片已保留为附带附件）。`);
      }
    } catch (err) {
      setNurseInputHint(err instanceof Error ? `OCR 识别失败：${err.message}` : 'OCR 识别失败，请更换清晰图片重试。');
    } finally {
      setNurseOcrBusy(false);
    }
  };

  const handleNurseOcrFileSelect = (file: File | undefined) => {
    if (!file) return;
    handleImageFile(file, (dataUrl) => {
      setNurseImageDataUrl(dataUrl);
      void runNurseOcrOnDataUrl(dataUrl);
    });
  };

  const runIntakeOcrFiles = async (files: File[]) => {
    if (!files.length) return;
    setIntakeOcrBusy(true);
    setIntakeOcrHint(`正在识别 ${files.length} 张病历图片，请稍候...`);
    try {
      const readAsDataUrl = (file: File) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('读取图片失败')));
          reader.onerror = () => reject(new Error('读取图片失败'));
          reader.readAsDataURL(file);
        });

      const chunks: string[] = [];
      let lastEngine = '';
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setIntakeOcrHint(`正在执行病历 OCR 识别（第 ${i + 1} / ${files.length} 张）...`);
        const dataUrl = await readAsDataUrl(file);
        setIntakeOcrImages((prev) => [
          ...prev,
          { key: `${Date.now()}_${i}`, name: file.name || `病历截图_${i + 1}.png`, dataUrl },
        ]);
        const res = await apiRequest<{ ok: boolean; text: string; engine: string }>(
          '/api/ocr/extract',
          { method: 'POST', body: { imageDataUrl: dataUrl }, geminiKey }
        );
        lastEngine = res.engine || lastEngine;
        if (res.text && res.text.trim()) {
          chunks.push(res.text.trim());
        }
      }

      if (chunks.length > 0) {
        const merged = chunks.join('\n');
        setRawMedicalRecord((prev) => {
          const trimmed = prev.trim();
          // 若当前仍为默认演示示例，首次 OCR 自动替换避免与示例患者混杂
          if (!trimmed || trimmed === DEFAULT_SAMPLE_MEDICAL_RECORD) {
            return merged;
          }
          return `${trimmed}\n${merged}`;
        });
        setIntakeOcrHint(
          `已通过 ${lastEngine || '高精度中文 OCR'} 完成 ${files.length} 张病历图片识别（共提取 ${merged.length} 字），核对无误后可直接点击下方建档。`
        );
      } else {
        setIntakeOcrHint(
          `已完成 ${lastEngine || 'OCR'} 扫描，但未从图片中检出可读文字，请更换清晰正面病历照片重试。`
        );
      }
    } catch (err) {
      setIntakeOcrHint(err instanceof Error ? `病历图片 OCR 失败：${err.message}` : '病历图片 OCR 失败，请重试。');
    } finally {
      setIntakeOcrBusy(false);
    }
  };

  const handleIntakePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imgFiles = items
      .filter((it) => it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imgFiles.length > 0) {
      e.preventDefault();
      void runIntakeOcrFiles(imgFiles);
    }
  };

  const startVoiceRecording = async () => {
    setAudioStatusHint('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setAudioStatusHint('当前浏览器不支持麦克风录音，可直接点击右侧「上传音频文件」发送真实语音。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const mimeType =
        typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4')
              ? 'audio/mp4'
              : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const elapsed = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setBlessingAudioUrl(reader.result);
            setBlessingAudioDuration(`${elapsed}秒`);
            setAudioStatusHint(`已完成录音（${elapsed}秒），可先试听再发送。`);
          }
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      };

      // 可选尝试同步中文语音转写作为大字字幕，不支持则静默忽略
      try {
        const SpeechRec =
          (window as unknown as { SpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null; start: () => void; stop: () => void }; webkitSpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null; start: () => void; stop: () => void } }).SpeechRecognition ||
          (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null; start: () => void; stop: () => void } }).webkitSpeechRecognition;
        if (SpeechRec) {
          const sr = new SpeechRec();
          sr.lang = 'zh-CN';
          sr.continuous = true;
          sr.interimResults = false;
          sr.onresult = (ev) => {
            const parts: string[] = [];
            for (let i = 0; i < ev.results.length; i += 1) {
              parts.push(ev.results[i][0].transcript);
            }
            if (parts.join('').trim()) {
              setBlessingText(parts.join('').trim());
            }
          };
          sr.start();
          speechRecRef.current = sr;
        }
      } catch {
        // 静默降级，不影响真实音频录制
      }

      recStartRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start();
      recTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setAudioStatusHint('未能获取麦克风权限，请在浏览器允许麦克风访问，或直接点击右侧「上传音频文件」。');
    }
  };

  const stopVoiceRecording = () => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    try {
      speechRecRef.current?.stop();
      speechRecRef.current = null;
    } catch {
      // 忽略停止异常
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleAudioFileUpload = (file: File | undefined) => {
    if (!file) return;
    setAudioStatusHint('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      setBlessingAudioUrl(dataUrl);
      const probe = new Audio(dataUrl);
      probe.onloadedmetadata = () => {
        const sec = Number.isFinite(probe.duration) ? Math.max(1, Math.round(probe.duration)) : 10;
        setBlessingAudioDuration(`${sec}秒`);
        setAudioStatusHint(`已载入音频「${file.name}」（${sec}秒），点击下方按钮即可发送。`);
      };
      probe.onerror = () => {
        setBlessingAudioDuration('音频文件');
        setAudioStatusHint(`已载入音频「${file.name}」，点击下方按钮即可发送。`);
      };
    };
    reader.readAsDataURL(file);
  };

  const runOnlineStickerSearch = async (kw?: string) => {
    const q = (kw ?? onlineStickerQuery).trim();
    if (!q) return;
    setOnlineStickerQuery(q);
    setOnlineStickerLoading(true);
    setOnlineStickerError('');
    try {
      const items = await searchFreeOnlineStickers(q);
      setOnlineStickers(items);
      if (items.length === 0) {
        setOnlineStickerError(`未搜到与「${q}」相关的免费贴纸，可试试“花、太阳、爱心、茶、猫、音乐”。`);
      }
    } catch (err) {
      setOnlineStickerError(err instanceof Error ? err.message : '免费贴纸库搜索失败，请稍后重试。');
    } finally {
      setOnlineStickerLoading(false);
    }
  };

  useEffect(() => {
    if (stickerCategory === 'online' && onlineStickers.length === 0 && !onlineStickerLoading) {
      void runOnlineStickerSearch(onlineStickerQuery || '花');
    }
  }, [stickerCategory]);

  const filteredStickers = useMemo(() => {
    if (stickerCategory === 'online') return onlineStickers;
    const kw = localStickerQuery.trim().toLowerCase();
    // 输入关键词时跨全库 349 枚秒搜；无关键词时按当前分类 + 来源筛选
    let list = kw
      ? BUILTIN_STICKERS.filter((s) => {
          const hay = `${s.name} ${s.sourceLabel} ${(s.tags ?? []).join(' ')}`.toLowerCase();
          return hay.includes(kw);
        })
      : BUILTIN_STICKERS.filter((s) => s.category === stickerCategory);
    if (stickerSourceFilter !== 'all') {
      list = list.filter((s) => s.sourceSite === stickerSourceFilter);
    }
    return list;
  }, [stickerCategory, localStickerQuery, stickerSourceFilter, onlineStickers]);

  const STICKERS_PER_PAGE = 24;
  const stickerTotalPages = Math.max(1, Math.ceil(filteredStickers.length / STICKERS_PER_PAGE));
  const safeStickerPage = Math.min(stickerPage, stickerTotalPages);
  const visibleStickers = useMemo(() => {
    if (stickerCategory === 'online') return filteredStickers;
    const start = (safeStickerPage - 1) * STICKERS_PER_PAGE;
    return filteredStickers.slice(start, start + STICKERS_PER_PAGE);
  }, [stickerCategory, filteredStickers, safeStickerPage]);

  // 出院后 3 周居家打卡
  const [followupWeek, setFollowupWeek] = useState(2);
  const [followupSpo2, setFollowupSpo2] = useState(94);
  const [followupFlow, setFollowupFlow] = useState(1.5);
  const [followupInhaler, setFollowupInhaler] = useState(true);
  const [followupSputum, setFollowupSputum] = useState('少量白痰');
  const [followupNote, setFollowupNote] = useState('');

  // 直通科室管理层的医院改进反馈（仅患者/亲属提交与科室管理层可见，责任护士全程屏蔽）
  const [fbCategory, setFbCategory] = useState('病房环境');
  const [fbSatisfaction, setFbSatisfaction] = useState(4);
  const [fbContent, setFbContent] = useState('');
  const [fbExpectation, setFbExpectation] = useState('');
  const [fbAnonymous, setFbAnonymous] = useState(false);
  const [deptFbFilter, setDeptFbFilter] = useState<'all' | 'pending' | 'in_progress' | 'resolved'>('all');
  const [deptFbReplyDrafts, setDeptFbReplyDrafts] = useState<Record<string, string>>({});
  const [deptFbStatusDrafts, setDeptFbStatusDrafts] = useState<Record<string, 'pending' | 'in_progress' | 'resolved'>>({});
  const [rejectNote, setRejectNote] = useState('');
  const [familyQuickCode, setFamilyQuickCode] = useState('');
  const [generatingQuickCode, setGeneratingQuickCode] = useState(false);
  const [lastIntakeResult, setLastIntakeResult] = useState<{
    patientName: string;
    patientId: string;
    quickCode?: string;
    extractedFieldsCount: number;
    bedNo: string;
    admissionDate: string;
    allergies: string;
    smokingHistory: string;
    diagnoses: string[];
    medications: string[];
    familyCluesCount: number;
    analyzerEngine: string;
    usedGemini: boolean;
    highRiskAlerts: string[];
    initialNodesCount: number;
  } | null>(null);

  const activeNurse = appState.nurses.find((n) => n.id === activeNurseId) ?? appState.nurses[0];
  const activeFamily =
    patient.familyAccounts.find((f) => f.id === activeFamilyId) ?? patient.familyAccounts[0];

  const handleGenerateElderQuickCode = async () => {
    setGeneratingQuickCode(true);
    try {
      const res = await apiRequest<{ ok: boolean; quickCode: string }>('/api/auth/patient-quick-code', {
        method: 'POST',
        body: { patientId: patient.id },
      });
      setFamilyQuickCode(res.quickCode);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : '生成患者快捷口令失败');
    } finally {
      setGeneratingQuickCode(false);
    }
  };

  const sortedBriefs = useMemo(() => {
    const list: Array<DailyBrief & { _patientId: string }> =
      role === 'department'
        ? appState.patients.flatMap((pt) =>
            pt.dailyBriefs.map((b) => ({ ...b, _patientId: pt.id }))
          )
        : patient.dailyBriefs.map((b) => ({ ...b, _patientId: patient.id }));
    return list.sort((a, b) => (URGENCY_RANK[a.urgency] ?? 9) - (URGENCY_RANK[b.urgency] ?? 9));
  }, [appState.patients, patient, role]);

  const filteredBriefs = useMemo(
    () => (briefFilter === 'all' ? sortedBriefs : sortedBriefs.filter((b) => b.urgency === briefFilter)),
    [sortedBriefs, briefFilter]
  );

  const allAlerts = useMemo(
    () =>
      appState.patients
        .flatMap((pt) => pt.alerts.map((a) => ({ ...a, _pid: pt.id })))
        .sort((a, b) => (a.status === 'open' ? -1 : 1)),
    [appState.patients]
  );

  const handleImageFile = (file: File | undefined, onLoaded: (dataUrl: string) => void) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onLoaded(reader.result);
    };
    reader.readAsDataURL(file);
  };

  // === 业务提交函数 ===
  const submitNewPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawMedicalRecord.trim()) return;
    setBusy(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        patient: PatientRecord;
        extracted?: {
          extractedFieldsCount: number;
          bedNo: string;
          admissionDate: string;
          allergies: string;
          smokingHistory: string;
          diagnoses: string[];
          medications: string[];
          familyClues: Array<{ relation: string }>;
        };
        analysis?: {
          analyzerEngine: string;
          usedGemini: boolean;
          highRiskAlerts: string[];
          initialNodes: Array<{ title: string }>;
        };
        patientAuth?: { quickCode?: string };
        state: AppState;
      }>('/api/patients', {
        method: 'POST',
        body: { rawMedicalRecord, assignedNurseId: assignedNewNurse },
        geminiKey,
      });
      if (res.extracted && res.analysis) {
        setLastIntakeResult({
          patientName: res.patient.name,
          patientId: res.patient.id,
          quickCode: res.patientAuth?.quickCode,
          extractedFieldsCount: res.extracted.extractedFieldsCount,
          bedNo: res.extracted.bedNo,
          admissionDate: res.extracted.admissionDate,
          allergies: res.extracted.allergies,
          smokingHistory: res.extracted.smokingHistory,
          diagnoses: res.extracted.diagnoses,
          medications: res.extracted.medications,
          familyCluesCount: res.extracted.familyClues?.length ?? 0,
          analyzerEngine: res.analysis.analyzerEngine,
          usedGemini: res.analysis.usedGemini,
          highRiskAlerts: res.analysis.highRiskAlerts,
          initialNodesCount: res.analysis.initialNodes?.length ?? 0,
        });
      }
      onStateUpdated(
        res.state,
        `建档完成：脚本锁定 ${res.extracted?.extractedFieldsCount ?? 10} 项硬事实，${
          res.analysis?.usedGemini ? 'Gemini 2.5 Flash' : '本地临床分析器'
        } 已完成高危推理与初始阶段拆解`
      );
      onSwitchPatient(res.patient.id);
    } finally {
      setBusy(false);
    }
  };

  const submitHandover = async () => {
    if (!handoverTo || !confirmHandoverChecked) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/nurses/handover', {
        method: 'POST',
        body: { patientId: patient.id, toNurseId: handoverTo, reason: handoverReason },
      });
      setConfirmHandoverChecked(false);
      onStateUpdated(res.state, '已完成权限移交，并生成一页智能交班卡');
    } finally {
      setBusy(false);
    }
  };

  const submitNurseDaily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nurseRawText.trim() && !nurseImageDataUrl) return;
    setBusy(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        node?: JourneyNode;
        extracted?: {
          dateLabel: string;
          badge: string;
          spo2: number;
          temp: string;
          moodScore: number;
          moodLabel: string;
          physicalModel: string;
          psychologicalModel: string;
        };
        state: AppState;
      }>('/api/nurse/daily-entry', {
        method: 'POST',
        body: {
          patientId: patient.id,
          nurseName: activeNurse?.name ?? '责任护士',
          rawText: nurseRawText,
          imageDataUrl: nurseImageDataUrl || null,
          artMode: 'watercolor',
        },
        geminiKey,
      });
      if (res.extracted) {
        setLastExtracted(res.extracted);
        setShowExtractDetail(false);
      }
      if (res.node) {
        setLastCreatedNode(res.node);
      }
      onStateUpdated(
        res.state,
        `已单独生成「${res.node?.date ?? '当日'} ${res.node?.badge ?? ''}」旅程地图单元（待护士逐日初审，不影响已投放单元）`
      );
    } finally {
      setBusy(false);
    }
  };

  const submitUnitReview = async (
    actorRole: 'nurse' | 'department',
    decision: 'approve' | 'reject',
    node: JourneyNode
  ) => {
    setBusy(true);
    try {
      const note = (unitRejectNotes[node.id] ?? '').trim();
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/review/transition', {
        method: 'POST',
        body: {
          patientId: patient.id,
          nodeId: node.id,
          actorRole,
          actorName: actorRole === 'nurse' ? activeNurse?.name ?? '责任护士' : '呼吸科管理员',
          decision,
          note,
        },
      });
      setUnitRejectNotes((prev) => {
        const next = { ...prev };
        delete next[node.id];
        return next;
      });
      if (actorRole === 'department') {
        setUnitPublishConfirmed((prev) => {
          const next = { ...prev };
          delete next[node.id];
          return next;
        });
      }
      if (lastCreatedNode?.id === node.id && decision === 'approve') {
        setLastCreatedNode((prev) => (prev ? { ...prev, reviewStatus: actorRole === 'nurse' ? 'nurse_reviewed' : 'published' } : null));
      }
      onStateUpdated(
        res.state,
        decision === 'approve'
          ? actorRole === 'nurse'
            ? `已单独通过「${node.date} ${node.badge}」一级初审，提交科室终审`
            : `已单独终审投放「${node.date} ${node.badge}」至患者端与家属端`
          : `已退回「${node.date} ${node.badge}」至待初审草稿`
      );
    } finally {
      setBusy(false);
    }
  };

  const submitPatientOrFamily = async (
    isPostDischarge: boolean,
    override?: {
      spo2?: number;
      flow?: number;
      note?: string;
      sputum?: string;
      condition?: string;
      asPatientMessage?: boolean;
    }
  ) => {
    if (isPostDischarge && !isDischarged) return;
    setBusy(true);
    try {
      const isFam = role === 'family';
      const isPatientMsg = Boolean(!isPostDischarge && !isFam && override?.asPatientMessage);
      const effectiveStickers =
        attachedStickers.length > 0
          ? attachedStickers
          : blessingKind === 'sticker'
            ? [{ key: 'cur', src: blessingSticker, name: blessingStickerName }]
            : [];
      const effectiveKind =
        blessingKind === 'text' && blessingImage
          ? 'image'
          : blessingKind === 'text' && effectiveStickers.length > 0
            ? 'sticker'
            : blessingKind;
      const hasBlessingPayload =
        !isPostDischarge &&
        (isFam || isPatientMsg) &&
        (Boolean(blessingText.trim()) ||
          Boolean(blessingImage) ||
          Boolean(blessingAudioUrl) ||
          effectiveStickers.length > 0 ||
          blessingKind === 'sticker');
      const stickerNamesJoined = effectiveStickers.map((s) => s.name).join('、') || blessingStickerName;
      const stickerMetaSuffix =
        effectiveStickers.length > 1
          ? ` [[stickers:${effectiveStickers.map((s) => s.src).join('|')}]]`
          : '';
      const basePatientCopy =
        blessingText.trim() ||
        (effectiveKind === 'sticker'
          ? `送上一枚暖心贴纸（${stickerNamesJoined}）`
          : effectiveKind === 'image'
            ? '分享了一张照片'
            : effectiveKind === 'audio'
              ? '录制了一段想对大家说的心里话语音'
              : '向大家报一声平安！');
      const formattedPatientMessage = isPatientMsg
        ? `【致 ${patientMsgRecipient}】${basePatientCopy}${stickerMetaSuffix}`
        : effectiveKind === 'sticker'
          ? `${blessingText.trim() || `送上一枚暖心祝福贴纸（${stickerNamesJoined}）`}${stickerMetaSuffix}`
          : `${blessingText}${stickerMetaSuffix}`;
      const allMoodLabels = [
        ...selectedMoodTags,
        ...(customMoodInput.trim() && !selectedMoodTags.includes(customMoodInput.trim())
          ? [customMoodInput.trim()]
          : []),
      ];
      const composedMoodText = [
        allMoodLabels.length > 0 ? `细腻心情：${allMoodLabels.join('、')}` : '',
        moodText.trim(),
      ]
        .filter(Boolean)
        .join('；');
      const payload = {
        patientId: patient.id,
        submittedByType: isFam ? 'family' : 'patient',
        submittedByName: isFam ? activeFamily?.name ?? '家属' : patient.nickname,
        relation: isFam ? activeFamily?.relation ?? '家属' : '本人',
        isPostDischarge,
        week: followupWeek,
        moodScore,
        moodText: isPatientMsg ? `【致 ${patientMsgRecipient}】${basePatientCopy}` : composedMoodText,
        needText: isPatientMsg ? '' : needText,
        difficultyText,
        conditionText: override?.condition ?? (isPostDischarge ? override?.note ?? followupNote : isPatientMsg ? '' : conditionText),
        spo2: isPostDischarge ? override?.spo2 ?? followupSpo2 : undefined,
        oxygenFlow: isPostDischarge ? override?.flow ?? followupFlow : undefined,
        inhalerDone: followupInhaler,
        sputum: override?.sputum ?? followupSputum,
        blessingKind: hasBlessingPayload ? effectiveKind : undefined,
        blessingText: formattedPatientMessage,
        blessingSticker: effectiveStickers[0]?.src ?? blessingSticker,
        blessingImageUrl: blessingImage || undefined,
        blessingAudioUrl: blessingAudioUrl || undefined,
        blessingAudioDuration: blessingAudioDuration || undefined,
      };
      const res = await apiRequest<{
        ok: boolean;
        urgency: 'red' | 'yellow' | 'green';
        signals: string[];
        guidance: string;
        state: AppState;
      }>('/api/patient-family/submit', { method: 'POST', body: payload });

      onStateUpdated(
        res.state,
        res.urgency === 'red'
          ? '监测到送医红线，已立即弹窗警示并同步医院后台'
          : res.urgency === 'yellow'
            ? '提交成功，已生成黄灯关注简报通知医护'
            : isPatientMsg
              ? `已将您的暖心留言发给「${patientMsgRecipient}」，家人与医护端已实时同步`
              : '提交成功，已整理同步给医护团队'
      );

      if (res.urgency === 'red' || res.urgency === 'yellow') {
        onTriggerRedAlertModal({
          title: res.urgency === 'red' ? '送医红线紧急警报（已同步医院后台）' : '指标轻度波动提醒（已通知责任护士）',
          guidance: res.guidance,
          signals: res.signals,
        });
      }

      setMoodText('');
      setCustomMoodInput('');
      setNeedText('');
      setDifficultyText('');
      setConditionText('');
      setBlessingText('');
      setAttachedStickers([]);
      setBlessingImage('');
      setBlessingAudioUrl('');
      setBlessingAudioDuration('');
      setAudioStatusHint('');
      setFollowupNote('');
    } finally {
      setBusy(false);
    }
  };

  const handleBriefAction = async (
    briefId: string,
    targetPatientId: string,
    action: 'handled' | 'adopted_nursing' | 'adopted_map'
  ) => {
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>(
        `/api/daily-briefs/${briefId}/action`,
        { method: 'POST', body: { patientId: targetPatientId, action } }
      );
      onStateUpdated(res.state, '每日简报处理状态已更新');
      setDetailDrawer(null);
    } finally {
      setBusy(false);
    }
  };

  const handleResolveAlert = async (alertId: string, targetPatientId: string) => {
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>(
        `/api/alerts/${alertId}/resolve`,
        {
          method: 'POST',
          body: {
            patientId: targetPatientId,
            actorName: role === 'department' ? '科室值班管理员' : activeNurse?.name ?? '责任护士',
            resolutionNote: '已电话核实指氧与呼吸状况，完成应急/随访指导闭环',
          },
        }
      );
      onStateUpdated(res.state, '警报已登记处置闭环');
      setDetailDrawer(null);
    } finally {
      setBusy(false);
    }
  };

  const submitManagementFeedback = async () => {
    if (!fbContent.trim()) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>('/api/management-feedback', {
        method: 'POST',
        body: {
          patientId: patient.id,
          category: fbCategory,
          satisfaction: fbSatisfaction,
          content: fbContent.trim(),
          expectation: fbExpectation.trim(),
          isAnonymous: fbAnonymous,
        },
      });
      setFbContent('');
      setFbExpectation('');
      onStateUpdated(
        res.state,
        '意见反馈已直达科室管理层（责任护士不可见），感谢您帮助医院持续改进'
      );
    } finally {
      setBusy(false);
    }
  };

  const submitDepartmentFeedbackReply = async (fb: ManagementFeedback) => {
    const nextStatus = deptFbStatusDrafts[fb.id] ?? (fb.status === 'pending' ? 'resolved' : fb.status);
    const nextReply = (deptFbReplyDrafts[fb.id] ?? fb.departmentReply ?? '').trim();
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; state: AppState }>(
        `/api/management-feedback/${fb.id}/reply`,
        {
          method: 'POST',
          body: {
            patientId: fb.patientId,
            status: nextStatus,
            departmentReply: nextReply,
          },
        }
      );
      onStateUpdated(res.state, '科室改进措施与处理状态已同步回复给反馈人');
    } finally {
      setBusy(false);
    }
  };

  const toggleDischargeStatus = async (nextDischarged: boolean) => {
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; isDischarged: boolean; dischargeDate: string; state: AppState }>(
        `/api/patients/${patient.id}/discharge-status`,
        {
          method: 'POST',
          body: { isDischarged: nextDischarged },
        }
      );
      onStateUpdated(
        res.state,
        res.isDischarged
          ? `已确认「${patient.name}」办理出院（${res.dischargeDate}），患者与亲属端出院居家随访已解锁`
          : `已将「${patient.name}」恢复为在院治疗状态，出院居家随访已锁定为仅展示预览`
      );
    } finally {
      setBusy(false);
    }
  };

  const renderDetailDrawer = () => {
    if (!detailDrawer) return null;

    return (
      <div className="sk-drawer-backdrop no-print" onClick={() => setDetailDrawer(null)}>
        <div className="sk-drawer-panel" onClick={(e) => e.stopPropagation()}>
          <div
            style={{
              padding: '18px 24px',
              borderBottom: '1px solid #dfdbd5',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <strong style={{ fontSize: 16.5, color: '#222' }}>
              {detailDrawer.kind === 'brief' && '每日简报详情'}
              {detailDrawer.kind === 'alert' && '异常警报详情与处置'}
              {detailDrawer.kind === 'handover' && '一页智能交班卡'}
              {detailDrawer.kind === 'safety' && '护理安全高危注意事项'}
              {detailDrawer.kind === 'followup_log' && '居家随访打卡详情'}
            </strong>
            <button
              type="button"
              className="sk-link-btn"
              aria-label="关闭详情抽屉"
              onClick={() => setDetailDrawer(null)}
            >
              <X size={18} />
            </button>
          </div>

          <div style={{ padding: '8px 24px 28px', overflowY: 'auto', flex: 1 }}>
            {detailDrawer.kind === 'brief' && (() => {
              const b = detailDrawer.brief;
              return (
                <>
                  <div className="sk-drawer-section">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                      <span className={`urg-badge ${b.urgency}`}>
                        {b.urgency === 'red' ? <AlertOctagon size={12} /> : <AlertTriangle size={12} />}
                        {b.urgencyLabel}
                      </span>
                      <span className="num-tabular" style={{ fontSize: 13, color: '#676767' }}>
                        {b.date}
                      </span>
                      <span style={{ fontSize: 13, color: '#676767' }}>
                        {b.patientName}  {b.bedNo}
                      </span>
                    </div>
                    <h3 style={{ margin: 0, fontSize: 18, color: '#222', lineHeight: 1.5 }}>{b.headline}</h3>
                  </div>

                  <div className="sk-drawer-section">
                    <div className="sk-drawer-label">分来源上报原文</div>
                    <div className="sk-brief-quote-list">
                      {b.patientOwnItems.map((it, idx) => (
                        <div key={`p-${idx}`} className="sk-brief-quote-row">
                          <span className="sk-brief-source-tag patient">患者本人</span>
                          <span>{it.replace(/^\[患者本人\]\s*/, '')}</span>
                        </div>
                      ))}
                      {b.familyProxyItems.map((it, idx) => {
                        const match = it.match(/^\[([^\]]+)\]\s*(.*)$/);
                        return (
                          <div key={`f-${idx}`} className="sk-brief-quote-row">
                            <span className="sk-brief-source-tag family">{match ? match[1] : '家属代填'}</span>
                            <span>{match ? match[2] : it}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="sk-drawer-section">
                    <div className="sk-drawer-label">建议医护动作</div>
                    <p style={{ margin: 0, fontSize: 14.5, color: '#222', lineHeight: 1.7 }}>
                      {b.aiSuggestedAction}
                    </p>
                    {b.handledNote && (
                      <p style={{ margin: '10px 0 0', fontSize: 13, color: '#166a54' }}>
                        处理记录：{b.handledNote}
                      </p>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 18 }}>
                    <button
                      type="button"
                      className="sk-btn-primary"
                      disabled={busy}
                      onClick={() => handleBriefAction(b.id, b._patientId, 'adopted_map')}
                    >
                      采纳入旅程地图草稿
                    </button>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <button
                        type="button"
                        className="sk-btn-ghost"
                        disabled={busy}
                        onClick={() => handleBriefAction(b.id, b._patientId, 'adopted_nursing')}
                      >
                        引用入护理记录
                      </button>
                      <button
                        type="button"
                        className="sk-btn-ghost"
                        disabled={busy}
                        onClick={() => handleBriefAction(b.id, b._patientId, 'handled')}
                      >
                        <CheckCircle2 size={14} />
                        标记已读跟进
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}

            {detailDrawer.kind === 'alert' && (() => {
              const al = detailDrawer.alert;
              return (
                <>
                  <div className="sk-drawer-section">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                      <span className={`urg-badge ${al.status === 'resolved' ? 'green' : al.severity}`}>
                        {al.status === 'resolved' ? '已闭环处置' : al.severity === 'red' ? '红线紧急' : '黄灯关注'}
                      </span>
                      <span className="num-tabular" style={{ fontSize: 13, color: '#676767' }}>
                        {al.createdAt}
                      </span>
                    </div>
                    <h3 style={{ margin: 0, fontSize: 18, color: '#222', lineHeight: 1.45 }}>
                      {al.patientName}（{al.bedNo}）— {al.title}
                    </h3>
                    <div style={{ fontSize: 13, color: '#676767', marginTop: 6 }}>来源：{al.source}</div>
                  </div>

                  <div className="sk-drawer-section">
                    <div className="sk-drawer-label">原始上报内容</div>
                    <p style={{ margin: 0, fontSize: 14.5, color: '#222', lineHeight: 1.75 }}>
                      “{al.rawInput}”
                    </p>
                  </div>

                  <div className="sk-drawer-section">
                    <div className="sk-drawer-label">监测识别依据</div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, color: '#9c2d17', lineHeight: 1.75 }}>
                      {al.detectedSignals.map((sig, i) => (
                        <li key={i}>{sig}</li>
                      ))}
                    </ul>
                  </div>

                  <div style={{ paddingTop: 18 }}>
                    {al.status === 'open' ? (
                      <button
                        type="button"
                        className="sk-btn-primary"
                        style={{ width: '100%' }}
                        disabled={busy}
                        onClick={() => handleResolveAlert(al.id, al._pid)}
                      >
                        <CheckCircle2 size={15} />
                        登记已电话联系与处置闭环
                      </button>
                    ) : (
                      <div style={{ fontSize: 14, color: '#166a54', fontWeight: 600 }}>
                        处置记录：{al.resolutionNote}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {detailDrawer.kind === 'handover' && (
              <>
                <div className="sk-drawer-section">
                  <div className="sk-drawer-label">交接双方与时间</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#0278C7' }}>
                    {detailDrawer.log.fromNurse} → {detailDrawer.log.toNurse}
                  </div>
                  <div className="num-tabular" style={{ fontSize: 13, color: '#676767', marginTop: 4 }}>
                    {detailDrawer.log.time} ／ 原因：{detailDrawer.log.reason}
                  </div>
                </div>
                <div className="sk-drawer-section">
                  <div className="sk-drawer-label">自动汇总交班要点</div>
                  <p style={{ margin: 0, fontSize: 14.5, color: '#222', lineHeight: 1.8 }}>
                    {detailDrawer.log.summaryCard}
                  </p>
                </div>
              </>
            )}

            {detailDrawer.kind === 'safety' && (
              <>
                <div className="sk-drawer-section">
                  <div className="sk-drawer-label">患者与过敏史</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#222', marginBottom: 6 }}>
                    {patient.name}（{patient.bedNo}）
                  </div>
                  <span className="urg-badge red">过敏史：{patient.allergies}</span>
                </div>
                <div className="sk-drawer-section">
                  <div className="sk-drawer-label">高危护理注意事项</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14.5, color: '#333', lineHeight: 1.85 }}>
                    {patient.highRiskAlerts.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </>
            )}

            {detailDrawer.kind === 'followup_log' && (() => {
              const lg = detailDrawer.log;
              return (
                <>
                  <div className="sk-drawer-section">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <strong className="num-tabular" style={{ fontSize: 16 }}>{lg.date}</strong>
                      <span className={`src-badge ${lg.submittedByType}`}>
                        {lg.submittedByType === 'patient' ? '患者本人' : `代填：${lg.submittedByName}`}
                      </span>
                    </div>
                    <div className="num-tabular" style={{ fontSize: 14, color: '#455565' }}>
                      静息指氧 {lg.spo2}% ／ 吸氧流量 {lg.oxygenFlow} 升/分 ／ {lg.sputum}
                    </div>
                  </div>
                  <div className="sk-drawer-section">
                    <div className="sk-drawer-label">当日描述</div>
                    <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.75 }}>{lg.note || '无补充说明'}</p>
                  </div>
                  <div className="sk-drawer-section">
                    <div className="sk-drawer-label">监测研判</div>
                    <p style={{ margin: 0, fontSize: 14.5, color: '#0278C7', lineHeight: 1.75 }}>{lg.aiVerdict}</p>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      </div>
    );
  };

  // ============================================================================
  // 模式 1：真·济生会 お知らせ 风格每日简报
  // ============================================================================
  if (mode === 'briefs') {
    const counts = {
      all: sortedBriefs.length,
      red: sortedBriefs.filter((b) => b.urgency === 'red').length,
      yellow: sortedBriefs.filter((b) => b.urgency === 'yellow').length,
      green: sortedBriefs.filter((b) => b.urgency === 'green').length,
    };

    return (
      <section className="sk-band-white no-print" style={{ borderTop: '1px solid #ece7df' }}>
        <div className="sk-container" style={{ maxWidth: 1040 }}>
          <div className="sk-section-header" style={{ marginBottom: 20 }}>
            <div>
              <h2 className="sk-section-title">患者与家属每日简报</h2>
              <p className="sk-section-sub">点击任意一行查看患者自述、家属代填原文与采纳操作</p>
            </div>
          </div>

          <div className="sk-folder-tabs" role="tablist" aria-label="按紧急度筛选简报">
            {(
              [
                { id: 'all', label: '全部', count: counts.all },
                { id: 'red', label: '紧急红灯', count: counts.red },
                { id: 'yellow', label: '关注黄灯', count: counts.yellow },
                { id: 'green', label: '平稳绿灯', count: counts.green },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={briefFilter === tab.id}
                className={`sk-folder-tab ${briefFilter === tab.id ? 'active' : ''}`}
                onClick={() => {
                  setBriefFilter(tab.id);
                  setBriefsExpanded(false);
                }}
              >
                <span>{tab.label}</span>
                <span className="sk-folder-tab-count num-tabular">{tab.count}</span>
              </button>
            ))}
          </div>

          {filteredBriefs.length === 0 ? (
            <p style={{ color: '#676767', textAlign: 'center', padding: '36px 0', margin: 0 }}>
              当前分类下暂无简报记录。
            </p>
          ) : (() => {
            // 仅折叠已读简报，且默认始终不折叠最新一条（按日期降序定位最新）
            const newestId = [...filteredBriefs].sort((a, b) => b.date.localeCompare(a.date))[0]?.id;
            const alwaysShown = filteredBriefs.filter((b) => b.status === 'pending' || b.id === newestId);
            const readCollapsible = filteredBriefs.filter((b) => b.status !== 'pending' && b.id !== newestId);
            const shownBriefs = briefsExpanded ? [...alwaysShown, ...readCollapsible] : alwaysShown;
            const hiddenReadCount = readCollapsible.length;
            return (
              <>
                <AnimatedList
                  items={shownBriefs}
                  keyExtractor={(b) => b.id}
                  ariaLabel="患者与家属每日简报列表"
                  onSelect={(b) => setDetailDrawer({ kind: 'brief', brief: b })}
                  renderItem={(b) => (
                    <button
                      type="button"
                      className="sk-news-row"
                      style={b.status !== 'pending' ? { opacity: 0.84 } : undefined}
                      onClick={() => setDetailDrawer({ kind: 'brief', brief: b })}
                    >
                      <div className="sk-date-tile">
                        <strong className="num-tabular">{b.date.slice(5, 10).replace('-', '.')}</strong>
                        <span className="num-tabular">{b.date.slice(11, 16) || '当日'}</span>
                      </div>

                      <div>
                        <span className={`urg-badge ${b.urgency}`}>
                          {b.urgency === 'red' ? '红灯' : b.urgency === 'yellow' ? '关注' : '平稳'}
                        </span>
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div className="sk-row-headline">{b.headline}</div>
                        <div className="sk-row-meta">
                          {b.patientName}  {b.bedNo}
                          {b.status === 'pending' ? ' ／ 未读待跟进' : ` ／ 已读${b.handledNote ? `：${b.handledNote}` : ''}`}
                        </div>
                      </div>

                      <span className="sk-row-chevron">
                        查看详情
                        <ChevronRight size={15} />
                      </span>
                    </button>
                  )}
                />

                {hiddenReadCount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
                    <button
                      type="button"
                      className="rea-wb-btn-sand"
                      style={{ minHeight: 38, padding: '6px 22px', fontSize: 13.5 }}
                      aria-expanded={briefsExpanded}
                      onClick={() => setBriefsExpanded((v) => !v)}
                    >
                      {briefsExpanded ? (
                        <>
                          收起已读简报（{hiddenReadCount} 条）
                          <ChevronUp size={15} />
                        </>
                      ) : (
                        <>
                          展开其余 {hiddenReadCount} 条已读简报
                          <ChevronDown size={15} />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </>
            );
          })()}
        </div>
        {renderDetailDrawer()}
      </section>
    );
  }

  // ============================================================================
  // 可复用内置模块：出院后 3 周居家随访（已收归四端各自工作台） + 管理层专属改进反馈
  // ============================================================================
  const renderRoleFollowupView = (canCheckin: boolean) => {
    const isFollowupLocked = !isDischarged;
    return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {!canCheckin && (
        isFollowupLocked ? (
          <div className="rea-followup-lock-banner" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 240 }}>
              <Lock size={18} style={{ flexShrink: 0, marginTop: 2, color: '#9a6108' }} />
              <div>
                <strong>患者当前处于在院治疗阶段（{patient.dischargeDate}）</strong>
                <div>
                  出院居家随访目前对患者与亲属端<strong>仅作功能预览展示，不可填写提交</strong>。待患者办理出院后，点击右侧按钮即可立即解锁 3 周居家打卡与异常监测。
                </div>
              </div>
            </div>
            <button
              type="button"
              className="rea-wb-btn-primary"
              disabled={busy}
              onClick={() => toggleDischargeStatus(true)}
            >
              <CheckCircle2 size={15} />
              确认办理出院并解锁居家随访
            </button>
          </div>
        ) : (
          <div className="rea-followup-unlocked-banner" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <CheckCircle2 size={17} style={{ flexShrink: 0, color: '#1E876C' }} />
              <span>
                <strong>已办理出院（出院日期：{patient.dischargeDate}）</strong>：患者端与亲属端出院居家随访已解锁，正在接收 3 周打卡与预警监测。
              </span>
            </div>
            <button
              type="button"
              className="rea-wb-btn-sand"
              style={{ minHeight: 34, padding: '4px 12px', fontSize: 12.5 }}
              disabled={busy}
              onClick={() => toggleDischargeStatus(false)}
            >
              <Lock size={13} />
              恢复在院锁定态
            </button>
          </div>
        )
      )}

      {canCheckin && (
        <div id="followup-checkin" className="rea-wb-block">
          <div className="rea-wb-block-head">
            <div>
              <h2 className="rea-wb-block-title">
                {role === 'family' ? '代填今日居家随访打卡' : '今日居家打卡'}
              </h2>
              <p className="rea-wb-block-desc">
                {isFollowupLocked
                  ? '以下为出院后 3 周居家打卡功能预览，办理出院后自动开放填写'
                  : '记录每日静息指氧、吸药与呼吸感受，发现异常将即时触发双端提醒'}
              </p>
            </div>
            {isFollowupLocked ? (
              <span className="rea-followup-preview-pill">
                <Lock size={12} />
                在院中（仅展示，出院后解锁）
              </span>
            ) : (
              <span className={`src-badge ${role === 'family' ? 'family' : 'patient'}`}>
                {role === 'family'
                  ? `家属代填：${activeFamily?.relation} ${activeFamily?.name}`
                  : `${patient.nickname}本人`}
              </span>
            )}
          </div>

          {isFollowupLocked ? (
            <div className="rea-followup-lock-banner">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <Lock size={18} style={{ flexShrink: 0, marginTop: 2, color: '#9a6108' }} />
                <div>
                  <strong>当前处于在院治疗阶段，出院居家随访暂未解锁</strong>
                  <div>
                    您现在可以提前了解出院后需要记录的指氧、氧流量、咳痰与吸药项（下方表单当前仅作展示、不可填写）。待主管医生或责任护士确认办理出院后，此页面将自动解锁并开启每日打卡守护。
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rea-followup-unlocked-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={16} color="#1E876C" />
                <span>已于 {patient.dischargeDate} 办理出院，出院后 3 周居家随访已解锁，可每日打卡记录。</span>
              </div>
            </div>
          )}

          <div className={`rea-wb-form ${isFollowupLocked ? 'rea-followup-form--locked' : ''}`}>
            <div className="rea-wb-legend">
              <span>
                <span className="rea-wb-dot-req" />
                核心监测项
              </span>
              <span>
                <span className="rea-wb-dot-opt" />
                补充描述
              </span>
            </div>

            <div className="rea-wb-row">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
                <div>
                  <label className="rea-wb-label">
                    <span className="rea-wb-dot-req" />
                    出院周次
                  </label>
                  <select
                    className="rea-wb-select"
                    disabled={isFollowupLocked}
                    value={followupWeek}
                    onChange={(e) => setFollowupWeek(Number(e.target.value))}
                  >
                    <option value={1}>第 1 周</option>
                    <option value={2}>第 2 周</option>
                    <option value={3}>第 3 周</option>
                  </select>
                </div>
                <div>
                  <label className="rea-wb-label">
                    <span className="rea-wb-dot-req" />
                    静息指氧（%）
                  </label>
                  <input
                    className="rea-wb-input num-tabular"
                    type="number"
                    min={60}
                    max={100}
                    disabled={isFollowupLocked}
                    value={followupSpo2}
                    onChange={(e) => setFollowupSpo2(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="rea-wb-label">
                    <span className="rea-wb-dot-req" />
                    吸氧流量（升/分）
                  </label>
                  <input
                    className="rea-wb-input num-tabular"
                    type="number"
                    step={0.5}
                    min={0}
                    max={6}
                    disabled={isFollowupLocked}
                    value={followupFlow}
                    onChange={(e) => setFollowupFlow(Number(e.target.value))}
                  />
                </div>
              </div>
            </div>

            <div className="rea-wb-row">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div>
                  <label className="rea-wb-label">
                    <span className="rea-wb-dot-req" />
                    咳痰情况
                  </label>
                  <select
                    className="rea-wb-select"
                    disabled={isFollowupLocked}
                    value={followupSputum}
                    onChange={(e) => setFollowupSputum(e.target.value)}
                  >
                    <option value="基本无痰">基本无痰</option>
                    <option value="少量白痰">少量白痰</option>
                    <option value="略增白痰">略增白痰</option>
                    <option value="黄绿脓痰骤增">黄绿脓痰骤增</option>
                  </select>
                </div>
                <div>
                  <label className="rea-wb-label">
                    <span className="rea-wb-dot-req" />
                    早晚吸入药
                  </label>
                  <select
                    className="rea-wb-select"
                    disabled={isFollowupLocked}
                    value={followupInhaler ? 'yes' : 'no'}
                    onChange={(e) => setFollowupInhaler(e.target.value === 'yes')}
                  >
                    <option value="yes">已按时吸药并漱口</option>
                    <option value="no">今日漏吸或不确定</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="rea-wb-row">
              <label className="rea-wb-label">
                <span className="rea-wb-dot-opt" />
                今日呼吸与睡眠感受
              </label>
              <textarea
                className="rea-wb-textarea"
                rows={3}
                style={{ minHeight: 92 }}
                disabled={isFollowupLocked}
                placeholder={
                  isFollowupLocked
                    ? '待办理出院解锁后，可在此填写每日呼吸与睡眠感受...'
                    : '简单写几句今天的感受或变化...'
                }
                value={followupNote}
                onChange={(e) => setFollowupNote(e.target.value)}
              />
            </div>

            <div className="rea-wb-actions">
              <button
                type="button"
                className="rea-wb-btn-primary"
                disabled={busy || isFollowupLocked}
                onClick={() => submitPatientOrFamily(true)}
              >
                {isFollowupLocked ? <Lock size={15} /> : <Send size={15} />}
                {isFollowupLocked ? '待办理出院后解锁填写' : '提交今日随访记录'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div id="followup-trend" className="rea-wb-block">
        <div className="rea-wb-block-head">
          <div>
            <h2 className="rea-wb-block-title">
              出院 3 周随访趋势{isFollowupLocked ? '（展示预览）' : ''}
            </h2>
            <p className="rea-wb-block-desc">
              {isFollowupLocked
                ? '展示出院后 3 周居家连续监测的看板样式，出院解锁后将随每日打卡实时更新'
                : canCheckin
                  ? '按周汇总静息指氧均值与呼吸状态变化'
                  : '实时同步患者本人与实名家属上报的居家指氧、痰液与依从性，异常自动触发预警'}
            </p>
          </div>
          {isFollowupLocked ? (
            <span className="rea-followup-preview-pill">
              <Lock size={12} />
              预览展示态
            </span>
          ) : (
            !canCheckin && (
              <span className="src-badge clinician">
                当前随访对象：{patient.name}（{patient.bedNo}）
              </span>
            )
          )}
        </div>

        <div className="rea-wb-pillar-box">
          <div className="rea-wb-pillar-left">
            <strong>居家连续监测</strong>
            <span>出院第 1–3 周关键呼吸指标与情绪追踪</span>
          </div>
          <div className="rea-wb-pillar-right" style={{ padding: 0 }}>
            <div className="rea-wb-kv-list" style={{ borderTop: 'none' }}>
              {patient.postDischargeWeeks.map((w) => (
                <div key={w.week} className="rea-wb-kv-row rea-wb-kv-row--static">
                  <div className="rea-wb-kv-key">
                    <span>第 {w.week} 周</span>
                    <span className="num-tabular" style={{ fontSize: 11.5, fontWeight: 500, color: '#67727c' }}>
                      {w.range}
                    </span>
                  </div>
                  <div className="rea-wb-kv-val">
                    <div style={{ fontSize: 13.5, color: '#222222', lineHeight: 1.55 }}>{w.summary}</div>
                  </div>
                  <div className="rea-wb-kv-tail">
                    <span className={`urg-badge ${w.status}`}>
                      <span className="num-tabular">{w.spo2Avg}%</span> {w.mood}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div id="followup-logs" className="rea-wb-block">
        <div className="rea-wb-block-head">
          <div>
            <h2 className="rea-wb-block-title">
              最近打卡记录{isFollowupLocked ? '（展示预览）' : ''}
            </h2>
            <p className="rea-wb-block-desc">
              {isFollowupLocked
                ? '出院解锁后，您和家人每日提交的随访记录与系统研判将汇集于此'
                : '点击任意一条查阅监测研判与上报来源'}
            </p>
          </div>
        </div>

        <div className="rea-wb-sand-band">
          {patient.postDischargeLogs.length === 0 ? (
            <p style={{ fontSize: 13.5, color: '#67727c', margin: 0 }}>暂无打卡记录。</p>
          ) : (
            <div className="rea-wb-kv-list">
              {patient.postDischargeLogs.slice(0, 8).map((lg) => (
                <button
                  key={lg.id}
                  type="button"
                  className="rea-wb-kv-row"
                  onClick={() => setDetailDrawer({ kind: 'followup_log', log: lg })}
                >
                  <div className="rea-wb-kv-key num-tabular">
                    <span>{lg.date.slice(5)}</span>
                    <span style={{ fontSize: 11.5, color: '#435259' }}>SpO2 {lg.spo2}%</span>
                  </div>
                  <div className="rea-wb-kv-val">
                    <div className="rea-wb-kv-title">{lg.note || lg.aiVerdict}</div>
                    <div className="rea-wb-kv-meta">
                      {lg.submittedByType === 'patient' ? '患者本人提交' : `家属代填：${lg.submittedByName}`}
                    </div>
                  </div>
                  <span className="rea-wb-kv-tail">
                    详情 <ChevronRight size={14} />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
    );
  };

  const renderPatientOrFamilyFeedbackView = () => (
    <div className="rea-wb-block">
      <div className="rea-wb-block-head">
        <div>
          <h2 className="rea-wb-block-title">
            {role === 'patient' ? '给医院与科室提建议' : '向科室管理层提交改进反馈'}
          </h2>
          <p className="rea-wb-block-desc">
            您的真实意见将直达科室管理层用于优化就医体验与服务质量，责任护士全程不可见
          </p>
        </div>
        <span className="src-badge clinician" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Lock size={12} />
          直达科室管理层
        </span>
      </div>

      <div className="rea-fb-privacy-banner">
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2, color: '#0278C7' }} />
        <div>
          <strong>隐私保护说明：</strong>
          此处提交的反馈由服务端独立权限隔离，<strong>仅科室管理层与您本人可见，责任护士端完全不可见</strong>，且不会进入护士每日简报。您也可以开启下方「匿名提交」，放心提出任何改进建议。
        </div>
      </div>

      <div className="rea-wb-form">
        <div className="rea-wb-row">
          <label className="rea-wb-label">
            <span className="rea-wb-dot-req" />
            选择反馈主题
          </label>
          <div className="rea-fb-cats">
            {FEEDBACK_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`rea-fb-cat-chip ${fbCategory === cat ? 'is-active' : ''}`}
                onClick={() => setFbCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="rea-wb-row">
          <label className="rea-wb-label">
            <span className="rea-wb-dot-req" />
            该方面整体体验感受
          </label>
          <div className="rea-fb-stars">
            {FEEDBACK_SATISFACTION_OPTIONS.map((opt) => (
              <button
                key={opt.score}
                type="button"
                className={`rea-fb-star-btn ${fbSatisfaction === opt.score ? 'is-active' : ''}`}
                onClick={() => setFbSatisfaction(opt.score)}
              >
                <Star
                  size={14}
                  fill={fbSatisfaction === opt.score ? '#e3a233' : 'none'}
                  color={fbSatisfaction === opt.score ? '#d98a12' : '#7b8a97'}
                />
                <span>
                  {opt.score} 分 {opt.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rea-wb-row">
          <label className="rea-wb-label">
            <span className="rea-wb-dot-req" />
            具体情况或意见建议
          </label>
          <textarea
            className="rea-wb-textarea"
            rows={4}
            style={{ minHeight: 108, fontSize: role === 'patient' ? 15.5 : 14 }}
            placeholder="请写下您在住院或陪护中遇到的问题、不便之处或任何改进建议..."
            value={fbContent}
            onChange={(e) => setFbContent(e.target.value)}
          />
        </div>

        <div className="rea-wb-row">
          <label className="rea-wb-label">
            <span className="rea-wb-dot-opt" />
            您希望医院或科室如何改进（选填）
          </label>
          <input
            className="rea-wb-input"
            type="text"
            placeholder="例如：希望夜间降低推车噪音、优化出院结算指引等..."
            value={fbExpectation}
            onChange={(e) => setFbExpectation(e.target.value)}
          />
        </div>

        <div className="rea-wb-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <label className="rea-fb-anon-toggle">
            <input
              type="checkbox"
              checked={fbAnonymous}
              onChange={(e) => setFbAnonymous(e.target.checked)}
            />
            <span>匿名向科室管理层提交（科室仅显示「{role === 'patient' ? '匿名患者' : '匿名亲属'}」，不展示姓名）</span>
          </label>

          <button
            type="button"
            className="rea-wb-btn-primary"
            disabled={busy || !fbContent.trim()}
            onClick={submitManagementFeedback}
          >
            <Send size={15} />
            提交给科室管理层
          </button>
        </div>
      </div>

      <div className="rea-wb-dual-panel" style={{ marginTop: 22 }}>
        <div className="rea-wb-dual-head rea-wb-dual-head--blue">
          <h3 className="rea-wb-dual-head-title">
            <ShieldCheck size={16} />
            我提交的改进反馈与科室回复
          </h3>
          <span className="rea-wb-dual-head-meta num-tabular">共 {myOwnFeedbacks.length} 条</span>
        </div>
        <div className="rea-wb-dual-body" style={{ padding: '16px 18px' }}>
          {myOwnFeedbacks.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: '#67727c' }}>
              您尚未向科室管理层提交过改进反馈。填写上方表单后，这里将实时显示科室处理进度与改进回复。
            </p>
          ) : (
            <div className="rea-fb-list">
              {myOwnFeedbacks.map((fb) => {
                const st = FEEDBACK_STATUS_META[fb.status] ?? FEEDBACK_STATUS_META.pending;
                return (
                  <div key={fb.id} className="rea-fb-card">
                    <div className="rea-fb-card-head">
                      <div className="rea-fb-card-meta">
                        <span className="rea-fb-cat-tag">{fb.category}</span>
                        <span className="num-tabular" style={{ color: '#8f5600', fontWeight: 600 }}>
                          体验 {fb.satisfaction}/5 分
                        </span>
                        {fb.isAnonymous && (
                          <span className="src-badge patient">已匿名提交</span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className={`rea-fb-status-pill ${st.cls}`}>{st.label}</span>
                        <span className="num-tabular" style={{ fontSize: 12, color: '#67727c' }}>{fb.createdAt}</span>
                      </div>
                    </div>
                    <p className="rea-fb-content">{fb.content}</p>
                    {fb.expectation && (
                      <div className="rea-fb-expect">
                        <strong>改进期望：</strong>
                        {fb.expectation}
                      </div>
                    )}
                    {fb.departmentReply ? (
                      <div className="rea-fb-reply-box">
                        <div style={{ fontWeight: 700, marginBottom: 4 }}>
                          科室管理层回复（{fb.repliedBy || '科室管理员'} {fb.repliedAt}）
                        </div>
                        <div>{fb.departmentReply}</div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: '#67727c' }}>
                        已直达科室管理层后台，待科室审阅后将在此处为您回复改进措施。
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderDepartmentFeedbackView = () => {
    const filteredFeedbacks = allDeptFeedbacks.filter((fb) =>
      deptFbFilter === 'all' ? true : fb.status === deptFbFilter
    );
    return (
      <div id="dept-feedback" className="rea-wb-block">
        <div className="rea-wb-block-head">
          <div>
            <h2 className="rea-wb-block-title">患者与亲属改进反馈</h2>
            <p className="rea-wb-block-desc">
              收集患者本人与实名亲属对医疗服务、沟通、环境与流程的真实建议，形成医院质量改进闭环
            </p>
          </div>
          <span className="src-badge clinician" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Lock size={12} />
            仅科室管理层可见（责任护士不可见）
          </span>
        </div>

        <div className="rea-fb-privacy-banner">
          <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2, color: '#0278C7' }} />
          <div>
            <strong>权限隔离机制：</strong>
            所有反馈均经后端角色过滤，<strong>责任护士账号无法查看任何内容</strong>，确保患者及亲属无心理顾虑地反馈真实问题。您的回复与处理进度会实时回传给反馈人本人。
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {(
            [
              { id: 'all', label: `全部反馈（${allDeptFeedbacks.length}）` },
              { id: 'pending', label: `待审阅（${allDeptFeedbacks.filter((f) => f.status === 'pending').length}）` },
              { id: 'in_progress', label: `改进落实中（${allDeptFeedbacks.filter((f) => f.status === 'in_progress').length}）` },
              { id: 'resolved', label: `已采纳改进（${allDeptFeedbacks.filter((f) => f.status === 'resolved').length}）` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={deptFbFilter === tab.id ? 'rea-wb-btn-outline' : 'rea-wb-btn-sand'}
              style={{ minHeight: 36, padding: '5px 14px', fontSize: 13 }}
              onClick={() => setDeptFbFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filteredFeedbacks.length === 0 ? (
          <div className="rea-wb-sand-band">
            <p style={{ margin: 0, fontSize: 13.5, color: '#67727c' }}>当前筛选状态下暂无改进反馈记录。</p>
          </div>
        ) : (
          <div className="rea-fb-list">
            {filteredFeedbacks.map((fb) => {
              const st = FEEDBACK_STATUS_META[fb.status] ?? FEEDBACK_STATUS_META.pending;
              const draftStatus = deptFbStatusDrafts[fb.id] ?? fb.status;
              const draftReply = deptFbReplyDrafts[fb.id] ?? fb.departmentReply ?? '';
              return (
                <div key={fb.id} className="rea-fb-card">
                  <div className="rea-fb-card-head">
                    <div className="rea-fb-card-meta">
                      <strong style={{ color: '#1f2933', fontSize: 14 }}>
                        {fb.authorName}
                      </strong>
                      <span className={`src-badge ${fb.authorType === 'patient' ? 'patient' : 'family'}`}>
                        {fb.isAnonymous
                          ? '匿名渠道'
                          : fb.authorType === 'patient'
                            ? '患者本人'
                            : '患者亲属'}
                      </span>
                      <span className="rea-fb-cat-tag">{fb.category}</span>
                      <span style={{ color: '#5b6c7d', fontSize: 12.5 }}>
                        关联病区：{fb.isAnonymous ? '隐私脱敏' : `${fb.patientName} ${fb.bedNo}`}
                      </span>
                      <span className="num-tabular" style={{ color: '#8f5600', fontWeight: 600 }}>
                        体验 {fb.satisfaction}/5 分
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={`rea-fb-status-pill ${st.cls}`}>{st.label}</span>
                      <span className="num-tabular" style={{ fontSize: 12, color: '#67727c' }}>{fb.createdAt}</span>
                    </div>
                  </div>

                  <p className="rea-fb-content">{fb.content}</p>

                  {fb.expectation && (
                    <div className="rea-fb-expect">
                      <strong>反馈人改进期望：</strong>
                      {fb.expectation}
                    </div>
                  )}

                  {fb.departmentReply && (
                    <div className="rea-fb-reply-box">
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>
                        已回复改进措施（{fb.repliedBy || '科室管理层'} {fb.repliedAt}）
                      </div>
                      <div>{fb.departmentReply}</div>
                    </div>
                  )}

                  <div className="rea-fb-dept-editor">
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                      <label style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>处理进度：</label>
                      <select
                        className="rea-wb-select"
                        style={{ width: 170, minHeight: 36, padding: '4px 10px' }}
                        value={draftStatus}
                        onChange={(e) =>
                          setDeptFbStatusDrafts((prev) => ({
                            ...prev,
                            [fb.id]: e.target.value as 'pending' | 'in_progress' | 'resolved',
                          }))
                        }
                      >
                        <option value="pending">待科室审阅</option>
                        <option value="in_progress">改进落实中</option>
                        <option value="resolved">已采纳改进</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'stretch' }}>
                      <textarea
                        className="rea-wb-textarea"
                        rows={2}
                        style={{ minHeight: 68, flex: 1 }}
                        placeholder="填写科室整改举措或回复意见，保存后将实时反馈给提交人..."
                        value={draftReply}
                        onChange={(e) =>
                          setDeptFbReplyDrafts((prev) => ({ ...prev, [fb.id]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="rea-wb-btn-primary"
                        style={{ alignSelf: 'flex-end', minHeight: 42, whiteSpace: 'nowrap' }}
                        disabled={busy}
                        onClick={() => submitDepartmentFeedbackReply(fb)}
                      >
                        <Send size={14} />
                        保存并回复
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // ============================================================================
  // 模式 3：四方工作台（济生会左侧粘性目录 .sbs + .side + 方法 2 模块表面交替）
  // ============================================================================
  return (
    <section className="rea-wb-section no-print">
      <div className="sk-container">
        {role === 'department' && (
          <div className="rea-sbs-layout">
            <aside className="rea-sbs-side" aria-label="科室工作台目录">
              {/* 独立突出的核心主入口：粘贴病历一键建档 */}
              <button
                type="button"
                role="tab"
                aria-selected={currentPageId === 'dept-intake'}
                className={`rea-dept-intake-cta ${currentPageId === 'dept-intake' ? 'is-active' : ''}`}
                onClick={() => selectPage('dept-intake')}
              >
                <span className="rea-dept-intake-cta-icon" aria-hidden="true">
                  <FilePlus2 size={20} />
                </span>
                <span className="rea-dept-intake-cta-text">
                  <strong>病历一键建档</strong>
                  <span>支持粘贴文本或图片 OCR 建档</span>
                </span>
                <ChevronRight size={16} className="rea-dept-intake-cta-arrow" />
              </button>

              <div>
                <h2 className="rea-side-heading">科室管理与终审</h2>
                <ul className="rea-side-nav" role="tablist" aria-label="科室工作台模块切换">
                  {tocItems.map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={currentPageId === it.id}
                        className={`rea-side-link ${currentPageId === it.id ? 'is-current' : ''} ${it.danger ? 'is-danger' : ''}`}
                        onClick={() => selectPage(it.id)}
                      >
                        <span className="rea-side-link-inner">{it.label}</span>
                        {typeof it.count === 'number' && it.count > 0 && (
                          <span className={`rea-side-badge num-tabular ${it.danger ? 'rea-side-badge--red' : ''}`}>
                            {it.count}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rea-side-box">
                <div className="rea-side-box-head">当前审核与患者概览</div>
                <div className="rea-side-box-body">
                  <div>
                    <strong style={{ color: '#222222', fontSize: 14 }}>{patient.name}</strong>
                    <div style={{ color: '#67727c', fontSize: 12.5 }}>{patient.bedNo} ／ 责任护士 {patient.assignedNurseName}</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span className={`urg-badge ${draftUnits.length === 0 && nurseReviewedUnits.length === 0 ? 'green' : 'yellow'}`}>
                      {draftUnits.length === 0 && nurseReviewedUnits.length === 0
                        ? `全部 ${publishedUnitsCount} 单元已终审`
                        : `待终审 ${nurseReviewedUnits.length} ／ 待初审 ${draftUnits.length}`}
                    </span>
                    <span className="num-tabular" style={{ fontSize: 12, color: '#67727c' }}>
                      已终审投放 {publishedUnitsCount} / {patient.journeyNodes.length} 个每日单元
                    </span>
                  </div>
                  <button type="button" className="rea-wb-btn-outline" style={{ width: '100%', minHeight: 38 }} onClick={onJumpMap}>
                    查看旅程地图
                  </button>
                </div>
              </div>
            </aside>

            <div className="rea-sbs-main">
              {currentPageId === 'dept-alerts' && (
              <div id="dept-alerts" className="rea-wb-block">
                <div className="rea-wb-block-head rea-wb-block-head--danger">
                  <div>
                    <h2 className="rea-wb-block-title">医院后台实时警报</h2>
                    <p className="rea-wb-block-desc">自动识别红线与黄灯异常上报，点击任意行查看处置闭环</p>
                  </div>
                </div>

                {allAlerts.length === 0 ? (
                  <div className="rea-wb-sand-band">全科监测平稳，暂无待处置警报。</div>
                ) : (
                  <div className="rea-wb-pillar-box">
                    <div className="rea-wb-pillar-left rea-wb-pillar-left--danger">
                      <strong>急危监测队列</strong>
                      <span>红线信号绕过审核直发医院后台与患者端</span>
                    </div>
                    <div className="rea-wb-pillar-right" style={{ padding: 0 }}>
                      <div className="rea-wb-kv-list" style={{ borderTop: 'none' }}>
                        <AnimatedList
                          items={allAlerts}
                          keyExtractor={(al) => al.id}
                          ariaLabel="医院后台实时警报列表"
                          onSelect={(al) => setDetailDrawer({ kind: 'alert', alert: al })}
                          renderItem={(al) => (
                            <button
                              type="button"
                              className="rea-wb-kv-row"
                              onClick={() => setDetailDrawer({ kind: 'alert', alert: al })}
                            >
                              <div className="rea-wb-kv-key">
                                <span className={`urg-badge ${al.status === 'resolved' ? 'green' : al.severity}`}>
                                  {al.status === 'resolved' ? '已闭环' : al.severity === 'red' ? '红线紧急' : '黄灯关注'}
                                </span>
                                <span className="num-tabular" style={{ fontSize: 11.5, color: '#67727c', fontWeight: 500 }}>
                                  {al.bedNo}
                                </span>
                              </div>
                              <div className="rea-wb-kv-val">
                                <div className="rea-wb-kv-title">
                                  {al.patientName} — {al.title}
                                </div>
                                <div className="rea-wb-kv-meta num-tabular">{al.createdAt}</div>
                              </div>
                              <span className="rea-wb-kv-tail">
                                详情 <ChevronRight size={14} />
                              </span>
                            </button>
                          )}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
              )}

              {currentPageId === 'dept-review' && (() => {
                const orderedUnits = [...patient.journeyNodes].reverse().sort((a, b) => {
                  const rank = (n: JourneyNode) => {
                    const s = n.reviewStatus ?? 'published';
                    return s === 'nurse_reviewed' ? 0 : s === 'draft' ? 1 : 2;
                  };
                  return rank(a) - rank(b);
                });
                const visibleUnits =
                  unitReviewFilter === 'pending'
                    ? orderedUnits.filter((n) => (n.reviewStatus ?? 'published') !== 'published')
                    : orderedUnits;
                const pendingTotal = nurseReviewedUnits.length + draftUnits.length;

                return (
                <div id="dept-review" className="rea-wb-block">
                  <div className="rea-wb-block-head">
                    <div>
                      <h2 className="rea-wb-block-title">每日单元二级终审（{patient.name}）</h2>
                      <p className="rea-wb-block-desc">按一天一天每个旅程地图单元单独复核并投放，互不影响其余历史单元</p>
                    </div>
                    <div className="a3-scope-switch">
                      <button
                        type="button"
                        className={unitReviewFilter === 'pending' ? 'active' : ''}
                        onClick={() => setUnitReviewFilter('pending')}
                      >
                        待终审单元（{pendingTotal}）
                      </button>
                      <button
                        type="button"
                        className={unitReviewFilter === 'all' ? 'active' : ''}
                        onClick={() => setUnitReviewFilter('all')}
                      >
                        全部单元（{patient.journeyNodes.length}）
                      </button>
                    </div>
                  </div>

                  {visibleUnits.length === 0 ? (
                    <div className="rea-wb-sand-band">
                      当前患者所有 {publishedUnitsCount} 个每日旅程地图单元均已完成科室二级终审并投放。可点击上方「全部单元」回溯核查，或在旅程地图中点击「预览并打印」实时生成标准 A3 大图。
                    </div>
                  ) : (
                    <div className="rea-unit-review-list">
                      {visibleUnits.map((node) => {
                        const st = node.reviewStatus ?? 'published';
                        const checked = Boolean(unitPublishConfirmed[node.id]);
                        return (
                          <div
                            key={node.id}
                            className={`rea-unit-review-card ${st === 'nurse_reviewed' ? 'is-ready' : st === 'draft' ? 'is-draft' : 'is-published'}`}
                          >
                            <div className="rea-unit-review-top">
                              <img src={node.image} alt={node.title} className="rea-unit-review-thumb" />
                              <div className="rea-unit-review-meta">
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                                  <span className="rea-unit-date-tag num-tabular">{node.date}</span>
                                  <span
                                    className={`urg-badge ${
                                      st === 'published' ? 'green' : st === 'nurse_reviewed' ? 'yellow' : 'red'
                                    }`}
                                  >
                                    {st === 'published'
                                      ? '已终审投放'
                                      : st === 'nurse_reviewed'
                                        ? '待科室二级终审'
                                        : '待护士一级初审'}
                                  </span>
                                  {node.spo2 && (
                                    <span className="num-tabular" style={{ fontSize: 12.5, color: '#1E876C', fontWeight: 700 }}>
                                      SpO2 {node.spo2}%
                                    </span>
                                  )}
                                  <span style={{ fontSize: 12, color: '#67727c' }}>{node.stageName}</span>
                                </div>
                                <h3 style={{ margin: '0 0 6px', fontSize: 16, color: '#222' }}>
                                  {node.badge} — {node.title}
                                </h3>
                                <p style={{ margin: '0 0 6px', fontSize: 13.5, color: '#334155', lineHeight: 1.65 }}>
                                  {node.summaryLines.join('；')}
                                </p>
                                <div style={{ fontSize: 12.5, color: '#5b6c7d', lineHeight: 1.6 }}>
                                  <strong>身体与诊疗：</strong>{node.physicalDetails}
                                  <br />
                                  <strong>生活与情绪：</strong>{node.psychologicalDetails}
                                </div>
                                {node.nurseReviewedBy && (
                                  <div style={{ marginTop: 6, fontSize: 12, color: '#0278C7' }}>
                                    护士初审：{node.nurseReviewedBy}（{node.nurseReviewedAt}）
                                    {node.deptApprovedBy ? `  ／  科室终审：${node.deptApprovedBy}（${node.deptApprovedAt}）` : ''}
                                  </div>
                                )}
                                {node.rejectReason && (
                                  <div style={{ marginTop: 6, fontSize: 12.5, color: '#b53118' }}>
                                    最近退回意见：{node.rejectReason}
                                  </div>
                                )}
                              </div>
                            </div>

                            {st !== 'published' && (
                              <div className="rea-unit-review-actions">
                                <input
                                  className="rea-wb-input"
                                  style={{ minHeight: 38, fontSize: 13 }}
                                  placeholder="填写该日单元退回修改意见（仅退回时填写）"
                                  value={unitRejectNotes[node.id] ?? ''}
                                  onChange={(e) =>
                                    setUnitRejectNotes((prev) => ({ ...prev, [node.id]: e.target.value }))
                                  }
                                />
                                <label className="rea-wb-gate" style={{ margin: '8px 0 10px' }}>
                                  <input
                                    type="checkbox"
                                    className="rea-wb-gate-input"
                                    checked={checked}
                                    onChange={(e) =>
                                      setUnitPublishConfirmed((prev) => ({
                                        ...prev,
                                        [node.id]: e.target.checked,
                                      }))
                                    }
                                  />
                                  <span className="rea-wb-gate-box" aria-hidden="true" />
                                  <span className="rea-wb-gate-text">
                                    我已复核「{node.date} {node.badge}」图文与诊疗情绪内容，确认单独投放该日单元至患者端与家属端
                                  </span>
                                </label>
                                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="rea-wb-btn-primary"
                                    style={{ minHeight: 38, padding: '6px 16px' }}
                                    disabled={busy || !checked}
                                    onClick={() => void submitUnitReview('department', 'approve', node)}
                                  >
                                    <CheckCircle2 size={14} />
                                    本单元终审投放
                                  </button>
                                  <button
                                    type="button"
                                    className="rea-wb-btn-outline"
                                    style={{ minHeight: 38, padding: '6px 14px' }}
                                    onClick={() => toggleUnitInlineEditor(node)}
                                  >
                                    <PencilLine size={14} />
                                    {editingUnitId === node.id ? '收起编辑' : '就地编辑 / AI 润色'}
                                  </button>
                                  <button
                                    type="button"
                                    className="rea-wb-btn-outline rea-wb-btn-outline--danger"
                                    style={{ minHeight: 38, padding: '6px 16px' }}
                                    disabled={busy}
                                    onClick={() => void submitUnitReview('department', 'reject', node)}
                                  >
                                    退回护士修改
                                  </button>
                                </div>
                                {renderUnitInlineEditor(node)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                );
              })()}

              {currentPageId === 'dept-intake' && (
              <div id="dept-intake" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">病历一键建档（支持文本与图片 OCR）</h2>
                    <p className="rea-wb-block-desc">
                      支持上传或直接粘贴病历照片/系统截图自动 OCR 提取文字，再经两层解耦抽取硬事实、高危推理与初始旅程拆解
                    </p>
                  </div>
                </div>

                <form className="rea-wb-dual-panel" onSubmit={submitNewPatient}>
                  <div className="rea-wb-dual-head">
                    <h3 className="rea-wb-dual-head-title">
                      <FilePlus2 size={17} />
                      新患者建档录入区
                    </h3>
                    <span className="rea-wb-dual-head-meta">
                      支持多页病历拍照 OCR 识别 → 脚本抽取硬事实 → 大模型人文解析
                    </span>
                  </div>
                  <div className="rea-wb-dual-body">
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                        <label className="rea-wb-label" style={{ marginBottom: 0 }}>
                          <span className="rea-wb-dot-req" />
                          病历原文（支持直接粘贴文本、截图或上传病历照片 OCR）
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <label
                            className="rea-wb-btn-outline"
                            style={{
                              minHeight: 36,
                              padding: '5px 13px',
                              fontSize: 13,
                              cursor: intakeOcrBusy ? 'wait' : 'pointer',
                              opacity: intakeOcrBusy ? 0.72 : 1,
                            }}
                          >
                            <ScanText size={15} />
                            {intakeOcrBusy ? '正在 OCR 识别...' : '上传病历图片 OCR 录入'}
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={intakeOcrBusy}
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const list = Array.from(e.target.files ?? []);
                                e.target.value = '';
                                void runIntakeOcrFiles(list);
                              }}
                            />
                          </label>
                          {rawMedicalRecord.trim() && (
                            <button
                              type="button"
                              className="rea-wb-btn-sand"
                              style={{ minHeight: 36, padding: '5px 12px', fontSize: 12.5 }}
                              onClick={() => {
                                setRawMedicalRecord('');
                                setIntakeOcrImages([]);
                                setIntakeOcrHint('');
                              }}
                            >
                              清空内容
                            </button>
                          )}
                        </div>
                      </div>

                      {intakeOcrHint && (
                        <div
                          style={{
                            marginBottom: 10,
                            padding: '8px 12px',
                            borderRadius: 8,
                            background: intakeOcrHint.includes('失败') ? '#fff3f1' : '#eef6ff',
                            border: `1px solid ${intakeOcrHint.includes('失败') ? '#f3c2b8' : '#c6dff8'}`,
                            color: intakeOcrHint.includes('失败') ? '#a82c16' : '#124e82',
                            fontSize: 13,
                            lineHeight: 1.55,
                          }}
                        >
                          {intakeOcrHint}
                        </div>
                      )}

                      {intakeOcrImages.length > 0 && (
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                          {intakeOcrImages.map((img) => (
                            <div
                              key={img.key}
                              style={{
                                position: 'relative',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '5px 10px 5px 6px',
                                borderRadius: 10,
                                background: '#ffffff',
                                border: '1px solid #d7e2ec',
                              }}
                            >
                              <img
                                src={img.dataUrl}
                                alt={img.name}
                                style={{ width: 42, height: 42, borderRadius: 6, objectFit: 'cover' }}
                              />
                              <span style={{ fontSize: 12, color: '#334155', maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {img.name}
                              </span>
                              <button
                                type="button"
                                aria-label={`移除图片 ${img.name}`}
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  color: '#7c8b99',
                                  cursor: 'pointer',
                                  padding: 2,
                                  display: 'inline-flex',
                                }}
                                onClick={() => setIntakeOcrImages((prev) => prev.filter((item) => item.key !== img.key))}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <textarea
                        className="rea-wb-textarea"
                        rows={6}
                        required
                        placeholder={`示例：${DEFAULT_SAMPLE_MEDICAL_RECORD}`}
                        value={rawMedicalRecord}
                        onChange={(e) => setRawMedicalRecord(e.target.value)}
                        onPaste={handleIntakePaste}
                      />
                    </div>

                    <div style={{ marginBottom: 18 }}>
                      <label className="rea-wb-label">
                        <span className="rea-wb-dot-req" />
                        指派责任护士
                      </label>
                      <select
                        className="rea-wb-select"
                        value={assignedNewNurse}
                        onChange={(e) => setAssignedNewNurse(e.target.value)}
                      >
                        {appState.nurses.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}（{n.ward}）
                          </option>
                        ))}
                      </select>
                    </div>

                    <button type="submit" className="rea-wb-btn-primary" disabled={busy}>
                      脚本抽取并大模型解析建档
                    </button>

                    {lastIntakeResult && (
                      <div className="rea-wb-extract-bar" style={{ marginTop: 16 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                          <strong style={{ color: '#166a54', fontSize: 14 }}>
                            已为「{lastIntakeResult.patientName}（{lastIntakeResult.patientId}）」完成两层解耦建档
                          </strong>
                          {lastIntakeResult.quickCode && (
                            <span className="rea-unit-date-tag num-tabular">
                              患者 6 位快捷登录口令：{lastIntakeResult.quickCode}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 13, color: '#334155', lineHeight: 1.7 }}>
                          <div style={{ background: '#ffffff', border: '1px solid #d8e0e8', borderRadius: 8, padding: '10px 12px' }}>
                            <div style={{ fontWeight: 700, color: '#0278C7', marginBottom: 4 }}>
                              Step 1：纯代码脚本确定性抽取（已锁定 {lastIntakeResult.extractedFieldsCount} 项硬事实）
                            </div>
                            <div>床号与入院：{lastIntakeResult.bedNo} ／ {lastIntakeResult.admissionDate}</div>
                            <div>药物过敏史：<strong style={{ color: '#b53118' }}>{lastIntakeResult.allergies}</strong></div>
                            <div>临床诊断：{lastIntakeResult.diagnoses.join('；')}</div>
                            <div>危险因素：{lastIntakeResult.smokingHistory}</div>
                            <div>用药与亲属：识别用药 {lastIntakeResult.medications.length} 项、近亲线索 {lastIntakeResult.familyCluesCount} 处</div>
                          </div>
                          <div style={{ background: '#ffffff', border: '1px solid #d8e0e8', borderRadius: 8, padding: '10px 12px' }}>
                            <div style={{ fontWeight: 700, color: '#1E876C', marginBottom: 4 }}>
                              Step 2：语义解析与人文改写（{lastIntakeResult.usedGemini ? 'Gemini 2.5 Flash' : '本地临床分析器兜底'}）
                            </div>
                            <div>自动生成高危护理警示 {lastIntakeResult.highRiskAlerts.length} 条：{lastIntakeResult.highRiskAlerts[0]}</div>
                            <div>自动拆解阶段一/阶段二初始旅程单元：{lastIntakeResult.initialNodesCount} 个（均置为待护士一级初审）</div>
                            <div>已同步生成全图视觉人设锚点卡（Character Bible）与四段式插画 Prompt</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </form>
              </div>
              )}

              {currentPageId === 'dept-feedback' && renderDepartmentFeedbackView()}

              {currentPageId === 'dept-followup' && renderRoleFollowupView(false)}
            </div>
          </div>
        )}

        {role === 'nurse' && (
          <div className="rea-sbs-layout">
            <aside className="rea-sbs-side" aria-label="责任护士工作台目录">
              {/* 独立突出的核心主入口：今日护理日志上传 */}
              <button
                type="button"
                role="tab"
                aria-selected={currentPageId === 'nurse-upload'}
                className={`rea-dept-intake-cta ${currentPageId === 'nurse-upload' ? 'is-active' : ''}`}
                onClick={() => selectPage('nurse-upload')}
              >
                <span className="rea-dept-intake-cta-icon" aria-hidden="true">
                  <Upload size={20} />
                </span>
                <span className="rea-dept-intake-cta-text">
                  <strong>今日护理日志上传</strong>
                  <span>支持文字、语音与图片 OCR 录入</span>
                </span>
                <ChevronRight size={16} className="rea-dept-intake-cta-arrow" />
              </button>

              <div>
                <h2 className="rea-side-heading">责任护士工作台</h2>
                <ul className="rea-side-nav" role="tablist" aria-label="护士工作台模块切换">
                  {tocItems.map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={currentPageId === it.id}
                        className={`rea-side-link ${currentPageId === it.id ? 'is-current' : ''} ${it.danger ? 'is-danger' : ''}`}
                        onClick={() => selectPage(it.id)}
                      >
                        <span className="rea-side-link-inner">{it.label}</span>
                        {typeof it.count === 'number' && it.count > 0 && (
                          <span className={`rea-side-badge num-tabular ${it.danger ? 'rea-side-badge--red' : ''}`}>
                            {it.count}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rea-side-box">
                <div className="rea-side-box-head">当前实名值班账号</div>
                <div className="rea-side-box-body">
                  <div style={{ fontSize: 13.5, color: '#222222', fontWeight: 700 }}>
                    {activeNurse?.name ?? '责任护士'}
                  </div>
                  <div style={{ fontSize: 12, color: '#5b6c7d' }}>
                    {activeNurse?.title ?? '呼吸与危重症医学科护理团队'}
                  </div>
                  <div style={{ fontSize: 12, color: '#1E876C' }}>
                    已由实名登录会话锁定，名下在管患者 {appState.patients.length} 位
                  </div>
                  <div style={{ paddingTop: 6, borderTop: '1px dashed #dfdbd5', fontSize: 12.5, color: '#46535e' }}>
                    当前床位：<strong style={{ color: '#222222' }}>{patient.name}（{patient.bedNo}）</strong>
                    <br />
                    主责护士：<strong style={{ color: '#0278C7' }}>{patient.assignedNurseName}</strong>
                  </div>
                </div>
              </div>
            </aside>

            <div className="rea-sbs-main">
              {currentPageId === 'nurse-safety' && (
              <div id="nurse-safety" className="rea-wb-block">
                <div className="rea-wb-block-head rea-wb-block-head--danger">
                  <div>
                    <h2 className="rea-wb-block-title">高危护理与过敏注意</h2>
                    <p className="rea-wb-block-desc">床旁操作前请逐项核对患者过敏史与氧疗安全红线</p>
                  </div>
                </div>

                <div className="rea-wb-danger-card">
                  <div className="rea-wb-danger-card-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 16, color: '#222222' }}>
                        {patient.name}（{patient.bedNo}）
                      </strong>
                      <span className="rea-wb-danger-pill">
                        <ShieldAlert size={13} />
                        过敏史：{patient.allergies}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="rea-wb-btn-outline rea-wb-btn-outline--danger"
                      style={{ minHeight: 34, padding: '4px 14px', fontSize: 12.5 }}
                      onClick={() => setDetailDrawer({ kind: 'safety' })}
                    >
                      侧栏对照查阅
                    </button>
                  </div>

                  <ul className="rea-wb-danger-list">
                    {patient.highRiskAlerts.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
              )}

              {currentPageId === 'nurse-upload' && (
              <div id="nurse-upload" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">今日护理日志上传</h2>
                    <p className="rea-wb-block-desc">直接输入查房记录与病房日常，后台自动整理诊疗叙事与情绪日常</p>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="rea-wb-btn-sand"
                      style={{ minHeight: 34, padding: '5px 14px', fontSize: 12.5 }}
                      onClick={() =>
                        setNurseRawText(
                          '10月19日 查房复测体温 36.5℃，指氧 SpO2 96%，双肺呼吸音较前清晰；气道分泌物略多，指导缩唇呼吸与有效咳嗽排痰。中午老陈高兴吃了半个软烂肉夹馍配小米汤，老伴来探视送来热毛巾，下午精神很踏实。'
                        )
                      }
                    >
                      示例 1
                    </button>
                    <button
                      type="button"
                      className="rea-wb-btn-sand"
                      style={{ minHeight: 34, padding: '5px 14px', fontSize: 12.5 }}
                      onClick={() =>
                        setNurseRawText(
                          '10月20日 晨间护理复测指氧 97%，体温 36.4℃，指导扶助行器走廊慢走 5 分钟未见明显气短；女儿带了收音机来陪着听戏，老陈满面笑容说浑身轻快，盼着明天就能回家。'
                        )
                      }
                    >
                      示例 2
                    </button>
                  </div>
                </div>

                <form className="rea-wb-form" onSubmit={submitNurseDaily}>
                  <div className="rea-wb-legend">
                    <span>
                      <span className="rea-wb-dot-req" />
                      必填内容
                    </span>
                    <span>
                      <span className="rea-wb-dot-opt" />
                      可选附件
                    </span>
                  </div>

                  <div className="rea-wb-row">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 9 }}>
                      <label className="rea-wb-label" style={{ marginBottom: 0 }}>
                        <span className="rea-wb-dot-req" />
                        今日护理记录与病房日常
                        <span className="rea-wb-label-hint">（支持打字、语音录入与图片 OCR 自动填字）</span>
                      </label>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {!nurseVoiceActive ? (
                          <button
                            type="button"
                            className="rea-wb-btn-outline"
                            style={{ minHeight: 34, padding: '4px 14px', fontSize: 13 }}
                            disabled={nurseVoiceBusy}
                            onClick={() => void startNurseVoiceInput()}
                          >
                            <Mic size={14} />
                            {nurseVoiceBusy ? '语音转写中...' : '语音录入'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="rea-wb-rec-btn is-recording"
                            style={{ minHeight: 34, padding: '4px 14px', fontSize: 13 }}
                            onClick={stopNurseVoiceInput}
                          >
                            <span className="rea-wb-rec-dot" />
                            <Square size={11} fill="#ffffff" />
                            <span className="num-tabular">
                              停止并转文字（00:{String(nurseVoiceSeconds).padStart(2, '0')}）
                            </span>
                          </button>
                        )}

                        <label
                          className="rea-wb-btn-sand"
                          style={{
                            minHeight: 34,
                            padding: '4px 14px',
                            fontSize: 13,
                            cursor: nurseOcrBusy ? 'wait' : 'pointer',
                            opacity: nurseOcrBusy ? 0.7 : 1,
                          }}
                        >
                          <ScanText size={14} />
                          {nurseOcrBusy ? 'OCR 识别中...' : 'OCR 识别图片'}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={nurseOcrBusy}
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              handleNurseOcrFileSelect(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    <textarea
                      className="rea-wb-textarea"
                      rows={5}
                      placeholder={`示例：${DEFAULT_SAMPLE_NURSE_LOG}`}
                      value={nurseRawText}
                      onChange={(e) => setNurseRawText(e.target.value)}
                    />

                    {nurseInputHint && (
                      <div style={{ marginTop: 8, fontSize: 12.5, color: '#0278C7', fontWeight: 600 }}>
                        {nurseInputHint}
                      </div>
                    )}
                  </div>

                  <div className="rea-wb-row">
                    <div>
                      <label className="rea-wb-label">
                        <span className="rea-wb-dot-opt" />
                        附带图片（病房照/手绘图等）
                      </label>
                      <label className="rea-wb-upload">
                        <FileImage size={16} />
                        {nurseImageDataUrl ? '已选图片（点击更换）' : '选择病房照/手绘图等'}
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => handleImageFile(e.target.files?.[0], setNurseImageDataUrl)}
                        />
                      </label>
                    </div>

                    {nurseImageDataUrl && (
                      <div className="rea-wb-thumb-tray">
                        <img src={nurseImageDataUrl} alt="已上传预览" />
                        <button
                          type="button"
                          className="rea-wb-btn-outline"
                          style={{ minHeight: 32, padding: '3px 12px', fontSize: 12.5 }}
                          disabled={nurseOcrBusy}
                          onClick={() => void runNurseOcrOnDataUrl(nurseImageDataUrl)}
                        >
                          <ScanText size={13} />
                          {nurseOcrBusy ? '识别中...' : 'OCR 提取图中文字'}
                        </button>
                        <button type="button" className="sk-link-btn" onClick={() => setNurseImageDataUrl('')}>
                          移除图片
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rea-wb-actions">
                    <button type="submit" className="rea-wb-btn-primary" disabled={busy}>
                      <Upload size={15} />
                      生成当日旅程地图单元
                    </button>
                    <button
                      type="button"
                      className="rea-wb-btn-sand"
                      onClick={() => selectPage('nurse-review')}
                    >
                      <ClipboardCheck size={15} />
                      前往每日单元初审（{draftUnits.length}）
                    </button>
                  </div>

                  {lastExtracted && (
                    <div className="rea-wb-extract-bar">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ color: '#166a54', fontWeight: 700 }}>
                          已单独生成当日单元：{lastCreatedNode?.date ?? lastExtracted.dateLabel} ／ {lastExtracted.badge} ／ SpO2{' '}
                          <span className="num-tabular">{lastExtracted.spo2}%</span> ／ 心情{' '}
                          <span className="num-tabular">{lastExtracted.moodScore}/5</span>
                        </span>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          {lastCreatedNode && (lastCreatedNode.reviewStatus ?? 'draft') === 'draft' && (
                            <button
                              type="button"
                              className="rea-wb-btn-primary"
                              style={{ minHeight: 32, padding: '4px 12px', fontSize: 12.5 }}
                              disabled={busy}
                              onClick={() => void submitUnitReview('nurse', 'approve', lastCreatedNode)}
                            >
                              <ClipboardCheck size={13} />
                              立即初审本单元
                            </button>
                          )}
                          <button
                            type="button"
                            className="sk-link-btn"
                            style={{ color: '#0278C7' }}
                            onClick={() => setShowExtractDetail((v) => !v)}
                          >
                            {showExtractDetail ? '收起自动整理明细' : '查看自动整理明细'}
                          </button>
                        </div>
                      </div>
                      {showExtractDetail && (
                        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed #dfdbd5', fontSize: 13.5, color: '#364554', lineHeight: 1.75 }}>
                          <div><strong>身体与诊疗叙事：</strong>{lastExtracted.physicalModel}</div>
                          <div style={{ marginTop: 4 }}><strong>生活日常与情绪叙事：</strong>{lastExtracted.psychologicalModel}</div>
                        </div>
                      )}
                    </div>
                  )}
                </form>
              </div>
              )}

              {currentPageId === 'nurse-review' && (() => {
                const orderedUnits = [...patient.journeyNodes].reverse().sort((a, b) => {
                  const rank = (n: JourneyNode) => {
                    const s = n.reviewStatus ?? 'published';
                    return s === 'draft' ? 0 : s === 'nurse_reviewed' ? 1 : 2;
                  };
                  return rank(a) - rank(b);
                });
                const visibleUnits =
                  unitReviewFilter === 'pending'
                    ? orderedUnits.filter((n) => (n.reviewStatus ?? 'published') === 'draft')
                    : orderedUnits;

                return (
                <div id="nurse-review" className="rea-wb-block">
                  <div className="rea-wb-block-head">
                    <div>
                      <h2 className="rea-wb-block-title">每日单元一级初审（{patient.name}）</h2>
                      <p className="rea-wb-block-desc">按一天一天每个旅程地图单元单独核验初审，提交科室二级终审；不影响已投放历史单元</p>
                    </div>
                    <div className="a3-scope-switch">
                      <button
                        type="button"
                        className={unitReviewFilter === 'pending' ? 'active' : ''}
                        onClick={() => setUnitReviewFilter('pending')}
                      >
                        待我初审（{draftUnits.length}）
                      </button>
                      <button
                        type="button"
                        className={unitReviewFilter === 'all' ? 'active' : ''}
                        onClick={() => setUnitReviewFilter('all')}
                      >
                        全部单元（{patient.journeyNodes.length}）
                      </button>
                    </div>
                  </div>

                  {visibleUnits.length === 0 ? (
                    <div className="rea-wb-sand-band">
                      暂无待护士初审的每日单元。每日上传查房记录后，系统会单独生成当天的旅程地图单元并列在此处等待逐日初审。
                    </div>
                  ) : (
                    <div className="rea-unit-review-list">
                      {visibleUnits.map((node) => {
                        const st = node.reviewStatus ?? 'published';
                        return (
                          <div
                            key={node.id}
                            className={`rea-unit-review-card ${st === 'draft' ? 'is-draft' : st === 'nurse_reviewed' ? 'is-ready' : 'is-published'}`}
                          >
                            <div className="rea-unit-review-top">
                              <img src={node.image} alt={node.title} className="rea-unit-review-thumb" />
                              <div className="rea-unit-review-meta">
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                                  <span className="rea-unit-date-tag num-tabular">{node.date}</span>
                                  <span
                                    className={`urg-badge ${
                                      st === 'published' ? 'green' : st === 'nurse_reviewed' ? 'yellow' : 'red'
                                    }`}
                                  >
                                    {st === 'published'
                                      ? '已终审投放'
                                      : st === 'nurse_reviewed'
                                        ? '已初审（待科室终审）'
                                        : '待护士一级初审'}
                                  </span>
                                  {node.spo2 && (
                                    <span className="num-tabular" style={{ fontSize: 12.5, color: '#1E876C', fontWeight: 700 }}>
                                      SpO2 {node.spo2}%
                                    </span>
                                  )}
                                </div>
                                <h3 style={{ margin: '0 0 6px', fontSize: 16, color: '#222' }}>
                                  {node.badge} — {node.title}
                                </h3>
                                <p style={{ margin: '0 0 6px', fontSize: 13.5, color: '#334155', lineHeight: 1.65 }}>
                                  {node.summaryLines.join('；')}
                                </p>
                                <div style={{ fontSize: 12.5, color: '#5b6c7d', lineHeight: 1.6 }}>
                                  <strong>身体与诊疗：</strong>{node.physicalDetails}
                                  <br />
                                  <strong>生活与情绪：</strong>{node.psychologicalDetails}
                                </div>
                                {node.rejectReason && (
                                  <div style={{ marginTop: 6, fontSize: 12.5, color: '#b53118', fontWeight: 600 }}>
                                    科室退回意见：{node.rejectReason}
                                  </div>
                                )}
                                {node.nurseReviewedBy && st !== 'draft' && (
                                  <div style={{ marginTop: 6, fontSize: 12, color: '#0278C7' }}>
                                    初审完成：{node.nurseReviewedBy}（{node.nurseReviewedAt}）
                                    {node.deptApprovedBy ? `  ／  终审：${node.deptApprovedBy}` : ''}
                                  </div>
                                )}
                              </div>
                            </div>

                            {st === 'draft' && (
                              <div className="rea-unit-review-actions">
                                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    className="rea-wb-btn-primary"
                                    style={{ minHeight: 38, padding: '6px 16px' }}
                                    disabled={busy}
                                    onClick={() => void submitUnitReview('nurse', 'approve', node)}
                                  >
                                    <ClipboardCheck size={14} />
                                    本单元一级初审通过（提交科室终审）
                                  </button>
                                  <button
                                    type="button"
                                    className="rea-wb-btn-outline"
                                    style={{ minHeight: 38, padding: '6px 14px' }}
                                    onClick={() => toggleUnitInlineEditor(node)}
                                  >
                                    <PencilLine size={14} />
                                    {editingUnitId === node.id ? '收起编辑' : '就地编辑 / AI 润色'}
                                  </button>
                                </div>
                                {renderUnitInlineEditor(node)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                );
              })()}

              {currentPageId === 'nurse-handover' && (
              <div id="nurse-handover" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">责任护士权限移交</h2>
                    <p className="rea-wb-block-desc">请假、换班或转床时移交主责权限，系统同步生成一页智能交班卡</p>
                  </div>
                </div>

                <div className="rea-wb-dual-panel">
                  <div className="rea-wb-dual-head">
                    <h3 className="rea-wb-dual-head-title">
                      <ArrowRightLeft size={16} />
                      主责权限交接单
                    </h3>
                    <span className="rea-wb-dual-head-meta">当前负责：{patient.assignedNurseName}</span>
                  </div>
                  <div className="rea-wb-dual-body">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 6 }}>
                      <div>
                        <label className="rea-wb-label">
                          <span className="rea-wb-dot-req" />
                          接班护士
                        </label>
                        <select className="rea-wb-select" value={handoverTo} onChange={(e) => setHandoverTo(e.target.value)}>
                          {appState.nurses.map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.name}（{n.title}）
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="rea-wb-label">
                          <span className="rea-wb-dot-req" />
                          移交原因
                        </label>
                        <input className="rea-wb-input" value={handoverReason} onChange={(e) => setHandoverReason(e.target.value)} />
                      </div>
                    </div>

                    <label className="rea-wb-gate">
                      <input
                        type="checkbox"
                        className="rea-wb-gate-input"
                        checked={confirmHandoverChecked}
                        onChange={(e) => setConfirmHandoverChecked(e.target.checked)}
                      />
                      <span className="rea-wb-gate-box" aria-hidden="true" />
                      <span className="rea-wb-gate-text">
                        已核对患者过敏史、氧疗安全线与当日护理要点，确认移交负责权限
                      </span>
                    </label>

                    <button
                      type="button"
                      className="rea-wb-btn-primary"
                      disabled={busy || !confirmHandoverChecked}
                      onClick={submitHandover}
                    >
                      <UserCheck size={15} />
                      确认移交权限
                    </button>
                  </div>
                </div>
              </div>
              )}

              {currentPageId === 'nurse-logs' && (
              <div id="nurse-logs" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">责任交接记录</h2>
                    <p className="rea-wb-block-desc">按时间倒序保留每次移交快照，点击任意行查阅完整智能交班卡</p>
                  </div>
                </div>

                {patient.handoverLogs.length === 0 ? (
                  <div className="rea-wb-sand-band">暂无责任护士移交记录。</div>
                ) : (
                  <div className="rea-wb-pillar-box">
                    <div className="rea-wb-pillar-left">
                      <strong>交班档案</strong>
                      <span>共留存 {patient.handoverLogs.length} 条移交记录，点击右侧行查看详情</span>
                    </div>
                    <div className="rea-wb-pillar-right" style={{ padding: 0 }}>
                      <div className="rea-wb-kv-list" style={{ borderTop: 'none' }}>
                        {patient.handoverLogs.slice(0, 6).map((hl) => (
                          <button
                            key={hl.id}
                            type="button"
                            className="rea-wb-kv-row"
                            onClick={() => setDetailDrawer({ kind: 'handover', log: hl })}
                          >
                            <div className="rea-wb-kv-key num-tabular">
                              <span>{hl.time.slice(5, 10)}</span>
                              <span style={{ fontSize: 11.5, fontWeight: 500, color: '#67727c' }}>
                                {hl.time.slice(11, 16) || '交班'}
                              </span>
                            </div>
                            <div className="rea-wb-kv-val">
                              <div className="rea-wb-kv-title">
                                {hl.fromNurse} → {hl.toNurse}
                              </div>
                              <div className="rea-wb-kv-meta">{hl.reason}</div>
                            </div>
                            <span className="rea-wb-kv-tail">
                              交班卡 <ChevronRight size={14} />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              )}

              {currentPageId === 'nurse-followup' && renderRoleFollowupView(false)}
            </div>
          </div>
        )}

        {role === 'patient' && (
          <div className="rea-sbs-layout">
            <aside className="rea-sbs-side" aria-label="患者自述目录">
              <div>
                <h2 className="rea-side-heading">患者自述台</h2>
                <ul className="rea-side-nav" role="tablist" aria-label="患者自述步骤切换">
                  {tocItems.map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={currentPageId === it.id}
                        className={`rea-side-link ${currentPageId === it.id ? 'is-current' : ''}`}
                        onClick={() => selectPage(it.id)}
                      >
                        <span className="rea-side-link-inner">{it.label}</span>
                        {typeof it.count === 'number' && it.count > 0 && (
                          <span className="rea-side-badge num-tabular">{it.count}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rea-side-box">
                <div className="rea-side-box-head">适老语音与地图</div>
                <div className="rea-side-box-body">
                  <span>{patient.nickname}您好，点一点就能告诉医生和护士您的感受。</span>
                  <button
                    type="button"
                    className="rea-wb-btn-sand"
                    style={{ width: '100%', minHeight: 40 }}
                    onClick={() =>
                      speakChinese(`${patient.nickname}您好，请点选今天的心情，有需要随时告诉医生和护士。`)
                    }
                  >
                    <Volume2 size={15} />
                    语音播报提示
                  </button>
                  <button type="button" className="rea-wb-btn-outline" style={{ width: '100%', minHeight: 40 }} onClick={onJumpMap}>
                    查看我的地图
                  </button>
                </div>
              </div>
            </aside>

            <div className="rea-sbs-main">
              {currentPageId === 'patient-mood' && (
              <div id="patient-mood" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">第一步：{patient.nickname}，今天心情怎么样？</h2>
                    <p className="rea-wb-block-desc">点选最贴近今天感受的一项（1 到 5 分）</p>
                  </div>
                </div>

                <div className="rea-wb-sand-band">
                  <div className="rea-wb-mood-grid">
                    {[
                      { score: 1, label: '很不好' },
                      { score: 2, label: '不太好' },
                      { score: 3, label: '还可以' },
                      { score: 4, label: '挺好的' },
                      { score: 5, label: '非常好' },
                    ].map((m) => (
                      <button
                        key={m.score}
                        type="button"
                        className={`rea-wb-mood-tile ${moodScore === m.score ? 'is-active' : ''}`}
                        style={{ background: '#ffffff', borderColor: moodScore === m.score ? '#0278C7' : '#dfdbd5' }}
                        onClick={() => setMoodScore(m.score)}
                      >
                        <span className="num-tabular" style={{ fontSize: 21 }}>{m.score} 分</span>
                        <span>{m.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* 多维细腻心情选择（支持同时勾选复合感受 + 自己写心情） */}
                  <div className="rea-wb-nuance-box">
                    <div className="rea-wb-nuance-head">
                      <strong>还可以再挑几个更贴切的小心情（可多选，也可自己写）</strong>
                      <span className="rea-wb-nuance-picked">
                        已选：{selectedMoodTags.length > 0 ? selectedMoodTags.join('、') : '未选择细项'}
                      </span>
                    </div>
                    <div className="rea-wb-nuance-groups">
                      {MOOD_EMOTION_GROUPS.map((grp) => (
                        <div key={grp.id} className="rea-wb-nuance-group">
                          <span className={`rea-wb-nuance-cat is-${grp.id}`}>{grp.title}</span>
                          <div className="rea-wb-nuance-chips">
                            {grp.items.map((item) => {
                              const active = selectedMoodTags.includes(item.label);
                              return (
                                <button
                                  key={item.label}
                                  type="button"
                                  className={`rea-wb-nuance-chip is-${grp.id} ${active ? 'is-active' : ''}`}
                                  onClick={() => toggleMoodTag(item.label)}
                                >
                                  {item.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rea-wb-nuance-custom">
                      <input
                        type="text"
                        className="rea-wb-input"
                        style={{ background: '#ffffff', minHeight: 38, fontSize: 13.5 }}
                        placeholder="没有想要的词？自己写一个心情（如：听了京剧真解闷、想吃热小米粥）..."
                        value={customMoodInput}
                        onChange={(e) => setCustomMoodInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomMoodTag();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="rea-wb-btn-outline"
                        style={{ minHeight: 38, padding: '4px 14px', fontSize: 13, flexShrink: 0 }}
                        onClick={addCustomMoodTag}
                        disabled={!customMoodInput.trim()}
                      >
                        + 添加心情
                      </button>
                    </div>
                  </div>
                </div>

                <div className="rea-wb-actions">
                  <button
                    type="button"
                    className="rea-wb-btn-primary"
                    style={{ minHeight: 52, fontSize: 16, padding: '10px 32px' }}
                    disabled={busy}
                    onClick={() => submitPatientOrFamily(false)}
                  >
                    <Send size={17} />
                    直接提交今日心情
                  </button>
                  <button
                    type="button"
                    className="rea-wb-btn-outline"
                    onClick={() => selectPage('patient-say')}
                  >
                    下一步：填写需求与感受
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
              )}

              {currentPageId === 'patient-say' && (
              <div id="patient-say" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">第二步：想对医生和护士说的话</h2>
                    <p className="rea-wb-block-desc">可直接点选常用短语，或在下方写几句今天的需要与身体感受</p>
                  </div>
                </div>

                <div className="rea-wb-form">
                  <div className="rea-wb-row">
                    <label className="rea-wb-label" style={{ fontSize: 15 }}>
                      <span className="rea-wb-dot-opt" />
                      常用短语快捷点选
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {[
                        '面罩有点紧想调一调',
                        '想喝点温水润润嗓子',
                        '今天喘气轻快多了',
                        '想请大夫再讲讲吸药步骤',
                      ].map((quick) => (
                        <button
                          key={quick}
                          type="button"
                          className="rea-wb-quick-chip"
                          onClick={() => setNeedText((prev) => (prev ? `${prev}；${quick}` : quick))}
                        >
                          + {quick}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rea-wb-row">
                    <label className="rea-wb-label" style={{ fontSize: 15.5 }}>
                      <span className="rea-wb-dot-opt" />
                      需求、困难或身体感受
                    </label>
                    <textarea
                      className="rea-wb-textarea"
                      rows={3}
                      style={{ fontSize: 16 }}
                      placeholder="例如：昨晚睡得挺香，早起有点白痰..."
                      value={needText || conditionText}
                      onChange={(e) => {
                        setNeedText(e.target.value);
                        setConditionText(e.target.value);
                      }}
                    />
                  </div>

                  <div className="rea-wb-actions">
                    <button
                      type="button"
                      className="rea-wb-btn-primary"
                      style={{ minHeight: 52, fontSize: 16, padding: '10px 36px' }}
                      disabled={busy}
                      onClick={() => submitPatientOrFamily(false)}
                    >
                      <Send size={17} />
                      发给我的医生和护士
                    </button>
                    <button
                      type="button"
                      className="rea-wb-btn-sand"
                      onClick={() => selectPage('patient-mood')}
                    >
                      返回调整心情（当前 {moodScore} 分）
                    </button>
                    <button
                      type="button"
                      className="rea-wb-btn-outline"
                      onClick={() => selectPage('patient-message')}
                    >
                      <MessageSquareHeart size={16} />
                      下一步：给医护与家人留言
                    </button>
                  </div>
                </div>
              </div>
              )}

              {currentPageId === 'patient-message' && (
              <div id="patient-message" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">第三步：给医护与家人留句话</h2>
                    <p className="rea-wb-block-desc">
                      {patient.nickname}本人也可以直接给医生、护士、老伴、子女或小宝留言、录语音或送贴纸，家人与医护端实时可见
                    </p>
                  </div>
                  <span className="src-badge patient">患者本人：{patient.nickname}</span>
                </div>

                <div className="rea-wb-form">
                  <div className="rea-wb-row">
                    <label className="rea-wb-label" style={{ fontSize: 15 }}>
                      <span className="rea-wb-dot-req" />
                      选择想留言的对象
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {patientRecipientOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={patientMsgRecipient === opt.id ? 'rea-wb-btn-primary' : 'rea-wb-btn-sand'}
                          style={{ minHeight: 38, padding: '6px 14px', fontSize: 13.5 }}
                          onClick={() => setPatientMsgRecipient(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rea-wb-row">
                    <label className="rea-wb-label" style={{ fontSize: 15 }}>
                      <span className="rea-wb-dot-opt" />
                      选择留言方式
                    </label>
                    <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                      {[
                        { id: 'text', label: '大字文字留言' },
                        { id: 'audio', label: '说话录语音' },
                        { id: 'image', label: '上传图片' },
                        { id: 'sticker', label: '送暖心贴纸' },
                      ].map((k) => (
                        <button
                          key={k.id}
                          type="button"
                          className={blessingKind === k.id ? 'rea-wb-btn-outline' : 'rea-wb-btn-sand'}
                          style={{ minHeight: 36, padding: '5px 15px', fontSize: 13.5 }}
                          onClick={() => setBlessingKind(k.id as 'text' | 'audio' | 'image' | 'sticker')}
                        >
                          {k.id === 'audio' && <Mic size={14} />}
                          {k.id === 'image' && <FileImage size={14} />}
                          {k.label}
                        </button>
                      ))}
                    </div>

                    {blessingKind === 'text' && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                        {patientQuickMessages.map((quick) => (
                          <button
                            key={quick}
                            type="button"
                            className="rea-wb-quick-chip"
                            onClick={() => setBlessingText(quick)}
                          >
                            + {quick}
                          </button>
                        ))}
                      </div>
                    )}

                    {blessingKind === 'audio' && (
                      <div className="rea-wb-audio-box">
                        <div className="rea-wb-audio-controls">
                          {!isRecording ? (
                            <button
                              type="button"
                              className="rea-wb-rec-btn"
                              onClick={startVoiceRecording}
                            >
                              <Mic size={15} />
                              {blessingAudioUrl ? '重新麦克风录音' : '按这里开始说话录音'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="rea-wb-rec-btn is-recording"
                              onClick={stopVoiceRecording}
                            >
                              <span className="rea-wb-rec-dot" />
                              <Square size={12} fill="#ffffff" />
                              <span className="num-tabular">
                                停止录音（00:{String(recordingSeconds).padStart(2, '0')}）
                              </span>
                            </button>
                          )}

                          <label className="rea-wb-btn-outline" style={{ minHeight: 40, padding: '6px 16px', cursor: 'pointer' }}>
                            <Upload size={14} />
                            上传语音文件
                            <input
                              type="file"
                              accept="audio/*"
                              style={{ display: 'none' }}
                              onChange={(e) => handleAudioFileUpload(e.target.files?.[0])}
                            />
                          </label>
                        </div>

                        {blessingAudioUrl && (
                          <div className="rea-wb-audio-preview">
                            <audio controls src={blessingAudioUrl} />
                            {blessingAudioDuration && (
                              <span className="src-badge clinician num-tabular">{blessingAudioDuration}</span>
                            )}
                            <button
                              type="button"
                              className="sk-link-btn"
                              style={{ color: '#de4e31' }}
                              onClick={() => {
                                setBlessingAudioUrl('');
                                setBlessingAudioDuration('');
                                setAudioStatusHint('');
                              }}
                            >
                              <Trash2 size={14} />
                              清除
                            </button>
                          </div>
                        )}

                        {audioStatusHint && (
                          <div style={{ fontSize: 12.5, color: '#46535e', lineHeight: 1.55 }}>{audioStatusHint}</div>
                        )}
                      </div>
                    )}

                    {blessingKind === 'image' && (
                      <div style={{ marginBottom: 12 }}>
                        <label className="rea-wb-upload" style={{ fontSize: 14, padding: '10px 16px' }}>
                          <FileImage size={16} />
                          {blessingImage ? '已选图片（点击更换照片）' : '选择本地图片或拍照上传'}
                          <input
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              handleImageFile(e.target.files?.[0], setBlessingImage);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {blessingImage && (
                          <div className="rea-wb-thumb-tray">
                            <img src={blessingImage} alt="待发送的图片预览" />
                            <button
                              type="button"
                              className="sk-link-btn"
                              style={{ color: '#de4e31' }}
                              onClick={() => setBlessingImage('')}
                            >
                              <Trash2 size={14} />
                              移除图片
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 统一贴纸+文本框 + 右侧紧邻发送键 */}
                    <div className="rea-wb-composer-row">
                      <div className="rea-wb-composer-box">
                        {attachedStickers.length > 0 && (
                          <div className="rea-wb-composer-stickers">
                            {attachedStickers.map((st) => (
                              <span key={st.key} className="rea-wb-composer-sticker-chip">
                                <img src={st.src} alt={st.name} />
                                <span>{st.name}</span>
                                <button
                                  type="button"
                                  onClick={() => removeStickerFromComposer(st.key)}
                                  title="移出文本框"
                                  aria-label={`移除贴纸 ${st.name}`}
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <textarea
                          className="rea-wb-composer-textarea"
                          rows={2}
                          style={{ fontSize: 15.5 }}
                          placeholder={
                            blessingKind === 'image'
                              ? '可选给这张图片配一句说明（不写也可以直接发送图片）...'
                              : blessingKind === 'sticker'
                                ? '点击下方任意贴纸即可加入到框里，也可以顺手写一句话...'
                                : `写给「${patientMsgRecipient}」的心里话，例如：谢谢大家陪伴，我今天喘气顺快多了...`
                          }
                          value={blessingText}
                          onChange={(e) => setBlessingText(e.target.value)}
                        />
                      </div>

                      <button
                        type="button"
                        className="rea-wb-composer-send"
                        disabled={
                          busy ||
                          (blessingKind === 'text' && !blessingText.trim() && attachedStickers.length === 0 && !blessingImage) ||
                          (blessingKind === 'image' && !blessingImage && !blessingText.trim()) ||
                          (blessingKind === 'audio' && !blessingAudioUrl && !blessingText.trim())
                        }
                        onClick={() => submitPatientOrFamily(false, { asPatientMessage: true })}
                      >
                        <Send size={16} />
                        <span>发送留言</span>
                      </button>
                    </div>

                    {blessingKind === 'sticker' && (
                      <div className="rea-wb-sticker-panel" style={{ marginTop: 12 }}>
                        <div className="rea-wb-sticker-grid">
                          {BUILTIN_STICKERS.slice(0, 12).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              className={`rea-wb-sticker-cell ${attachedStickers.some((a) => a.src === st.src) ? 'is-selected' : ''}`}
                              onClick={() => addStickerToComposer(st)}
                              title={`点击将「${st.name}」加入文本框`}
                            >
                              <img src={st.src} alt={st.name} loading="lazy" />
                              <span>{st.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 患者端同步查看家人发来的祝福与自己留下的每一句话 */}
                <div className="rea-wb-dual-panel" style={{ marginTop: 22 }}>
                  <div className="rea-wb-dual-head rea-wb-dual-head--teal">
                    <h3 className="rea-wb-dual-head-title">
                      <Heart size={16} />
                      医患亲属暖心双向留言墙
                    </h3>
                    <span className="rea-wb-dual-head-meta num-tabular">共 {patient.blessings.length} 条</span>
                  </div>
                  <div className="rea-wb-dual-body" style={{ padding: '16px 18px' }}>
                    <div className="rea-wb-blessing-list">
                      {patient.blessings.map((bl) => {
                        const parsed = parseBlessingDisplay(bl.content);
                        const isMine = bl.authorType === 'patient';
                        return (
                          <div key={bl.id} className="rea-wb-blessing-item">
                            {bl.sticker && (
                              <img
                                src={bl.sticker}
                                alt={bl.authorName}
                                style={{
                                  width: bl.kind === 'sticker' ? 62 : 46,
                                  height: bl.kind === 'sticker' ? 62 : 46,
                                  borderRadius: 8,
                                  objectFit: 'contain',
                                  flexShrink: 0,
                                }}
                              />
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5, marginBottom: 4 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <strong style={{ color: isMine ? '#166a54' : '#a94f17' }}>
                                    {isMine ? `${patient.nickname}（本人留言）` : bl.authorName}
                                  </strong>
                                  <span className={`src-badge ${isMine ? 'patient' : 'family'}`}>
                                    {isMine ? '患者本人' : '家属祝福'}
                                  </span>
                                  {parsed.recipient && (
                                    <span className="b6-wall-recipient-pill">致 {parsed.recipient}</span>
                                  )}
                                </div>
                                <span className="num-tabular" style={{ color: '#67727c' }}>{bl.createdAt}</span>
                              </div>
                              {parsed.body && (
                                <div style={{ fontSize: 14.5, color: '#222222', lineHeight: 1.65 }}>{parsed.body}</div>
                              )}
                              {parsed.extraStickers.length > 1 && (
                                <div className="rea-wb-wall-stickers">
                                  {parsed.extraStickers.map((src, idx) => (
                                    <img key={`${bl.id}-st-${idx}`} src={src} alt="附带贴纸" />
                                  ))}
                                </div>
                              )}
                              {bl.imageUrl && (
                                <img
                                  src={bl.imageUrl}
                                  alt={`${bl.authorName}发送的图片`}
                                  style={{
                                    marginTop: 8,
                                    maxWidth: 220,
                                    maxHeight: 160,
                                    borderRadius: 8,
                                    border: '1px solid #dfdbd5',
                                    display: 'block',
                                    objectFit: 'cover',
                                  }}
                                />
                              )}
                              {bl.kind === 'audio' && (
                                bl.audioUrl ? (
                                  <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                    <audio controls src={bl.audioUrl} style={{ height: 34, maxWidth: '100%' }} />
                                    {bl.audioDuration && (
                                      <span className="src-badge clinician num-tabular">{bl.audioDuration}</span>
                                    )}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    className="sk-link-btn"
                                    style={{ padding: '4px 0', marginTop: 4, color: '#0278C7' }}
                                    onClick={() => speakChinese(parsed.body || bl.content)}
                                  >
                                    <Volume2 size={13} />
                                    播放语音（{bl.audioDuration ?? '30秒'}）
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
              )}

              {currentPageId === 'patient-followup' && renderRoleFollowupView(true)}

              {currentPageId === 'patient-feedback' && renderPatientOrFamilyFeedbackView()}
            </div>
          </div>
        )}

        {role === 'family' && (
          <div className="rea-sbs-layout">
            <aside className="rea-sbs-side" aria-label="亲属陪伴台目录">
              <div>
                <h2 className="rea-side-heading">实名亲属陪伴台</h2>
                <ul className="rea-side-nav" role="tablist" aria-label="亲属陪伴模块切换">
                  {tocItems.map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={currentPageId === it.id}
                        className={`rea-side-link ${currentPageId === it.id ? 'is-current' : ''}`}
                        onClick={() => selectPage(it.id)}
                      >
                        <span className="rea-side-link-inner">{it.label}</span>
                        {typeof it.count === 'number' && it.count > 0 && (
                          <span className="rea-side-badge num-tabular">{it.count}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rea-side-box">
                <div className="rea-side-box-head">当前实名亲属身份</div>
                <div className="rea-side-box-body">
                  <div style={{ fontWeight: 700, fontSize: 14, color: '#222222' }}>
                    {activeFamily?.relation}（{activeFamily?.name}）
                  </div>
                  <span style={{ fontSize: 12.5, color: '#5b6c7d' }}>
                    已由实名登录会话锁定，您提交的所有记录与祝福将自动署名，与患者本人自述严格区分。
                  </span>

                  <div style={{ paddingTop: 8, borderTop: '1px dashed #dfdbd5' }}>
                    <div style={{ fontSize: 12, color: '#67727c', marginBottom: 6 }}>
                      协助老人一键免密登录：
                    </div>
                    <button
                      type="button"
                      className="rea-wb-btn-outline"
                      style={{ width: '100%', minHeight: 36, fontSize: 12.5, padding: '5px 10px' }}
                      disabled={generatingQuickCode}
                      onClick={handleGenerateElderQuickCode}
                    >
                      {generatingQuickCode ? '生成中...' : `为${patient.nickname}生成 6 位快捷口令`}
                    </button>
                    {familyQuickCode && (
                      <div
                        className="num-tabular"
                        style={{
                          marginTop: 8,
                          padding: '8px 10px',
                          background: '#ffffff',
                          border: '1px solid #0278C7',
                          borderRadius: 8,
                          textAlign: 'center',
                        }}
                      >
                        <div style={{ fontSize: 11.5, color: '#5b6c7d' }}>24 小时内有效口令</div>
                        <div style={{ fontSize: 22, fontWeight: 800, color: '#0278C7', letterSpacing: '0.18em' }}>
                          {familyQuickCode}
                        </div>
                      </div>
                    )}
                  </div>

                  {patient.familyAccounts.length > 1 && (
                    <div style={{ paddingTop: 8, borderTop: '1px dashed #dfdbd5', fontSize: 12, color: '#67727c' }}>
                      同户已实名协同亲属：
                      {patient.familyAccounts.map((f) => `${f.relation}（${f.name}）`).join('、')}
                    </div>
                  )}
                </div>
              </div>
            </aside>

            <div className="rea-sbs-main">
              {currentPageId === 'family-proxy' && (
              <div id="family-proxy" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">实名代填与祝福发送</h2>
                    <p className="rea-wb-block-desc">帮助老人补充记录心情、病情与需求，或发送暖心文字/语音/画作祝福</p>
                  </div>
                  <span className="src-badge family">
                    实名：{activeFamily?.relation} {activeFamily?.name}
                  </span>
                </div>

                <div className="rea-wb-form">
                  <div className="rea-wb-row">
                    <div className="rea-wb-nuance-box" style={{ marginTop: 0 }}>
                      <div className="rea-wb-nuance-head">
                        <label className="rea-wb-label" style={{ margin: 0 }}>
                          <span className="rea-wb-dot-req" />
                          代记今日心情（支持多选复合情绪 + 自定义补充）
                        </label>
                        <div className="rea-wb-score-pills" aria-label="整体心情分值">
                          {[1, 2, 3, 4, 5].map((sc) => (
                            <button
                              key={sc}
                              type="button"
                              className={`rea-wb-score-pill num-tabular ${moodScore === sc ? 'is-active' : ''}`}
                              onClick={() => setMoodScore(sc)}
                            >
                              {sc}分
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="rea-wb-nuance-groups">
                        {MOOD_EMOTION_GROUPS.map((grp) => (
                          <div key={grp.id} className="rea-wb-nuance-group">
                            <span className={`rea-wb-nuance-cat is-${grp.id}`}>{grp.title}</span>
                            <div className="rea-wb-nuance-chips">
                              {grp.items.map((item) => {
                                const active = selectedMoodTags.includes(item.label);
                                return (
                                  <button
                                    key={item.label}
                                    type="button"
                                    className={`rea-wb-nuance-chip is-${grp.id} ${active ? 'is-active' : ''}`}
                                    onClick={() => toggleMoodTag(item.label)}
                                  >
                                    {item.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="rea-wb-nuance-custom">
                        <input
                          type="text"
                          className="rea-wb-input"
                          style={{ background: '#ffffff', minHeight: 38, fontSize: 13.5 }}
                          placeholder="自定义心情词（如：看见小宝画很开心、夜里有点想家、听戏解闷）..."
                          value={customMoodInput}
                          onChange={(e) => setCustomMoodInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addCustomMoodTag();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="rea-wb-btn-outline"
                          style={{ minHeight: 38, padding: '4px 14px', fontSize: 13, flexShrink: 0 }}
                          onClick={addCustomMoodTag}
                          disabled={!customMoodInput.trim()}
                        >
                          + 添加心情
                        </button>
                      </div>

                      {selectedMoodTags.length > 0 && (
                        <div className="rea-wb-nuance-summary">
                          <span>已记录心情（整体 {moodScore} 分）：</span>
                          {selectedMoodTags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              className="rea-wb-nuance-selected-pill"
                              onClick={() => toggleMoodTag(tag)}
                              title="点击移除该心情标签"
                            >
                              {tag} ×
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rea-wb-row">
                    <label className="rea-wb-label">
                      <span className="rea-wb-dot-opt" />
                      代填病情或需求
                    </label>
                    <input
                      className="rea-wb-input"
                      placeholder="例如：昨晚没憋醒，担心回家不会调制氧机"
                      value={conditionText}
                      onChange={(e) => setConditionText(e.target.value)}
                    />
                  </div>

                  <div className="rea-wb-row">
                    <label className="rea-wb-label">
                      <span className="rea-wb-dot-opt" />
                      发送亲属祝福
                    </label>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
                      {[
                        { id: 'text', label: '文字' },
                        { id: 'audio', label: '语音录音' },
                        { id: 'image', label: '照片画作' },
                        { id: 'sticker', label: `免费贴纸库 (${BUILTIN_STICKERS.length}+)` },
                      ].map((k) => (
                        <button
                          key={k.id}
                          type="button"
                          className={blessingKind === k.id ? 'rea-wb-btn-outline' : 'rea-wb-btn-sand'}
                          style={{ minHeight: 34, padding: '4px 14px', fontSize: 13 }}
                          onClick={() => setBlessingKind(k.id as 'text' | 'audio' | 'image' | 'sticker')}
                        >
                          {k.id === 'audio' && <Mic size={13} />}
                          {k.label}
                        </button>
                      ))}
                    </div>

                    {blessingKind === 'audio' && (
                      <div className="rea-wb-audio-box">
                        <div className="rea-wb-audio-controls">
                          {!isRecording ? (
                            <button
                              type="button"
                              className="rea-wb-rec-btn"
                              onClick={startVoiceRecording}
                            >
                              <Mic size={15} />
                              {blessingAudioUrl ? '重新麦克风录音' : '开始麦克风录音'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="rea-wb-rec-btn is-recording"
                              onClick={stopVoiceRecording}
                            >
                              <span className="rea-wb-rec-dot" />
                              <Square size={12} fill="#ffffff" />
                              <span className="num-tabular">
                                停止录音（00:{String(recordingSeconds).padStart(2, '0')}）
                              </span>
                            </button>
                          )}

                          <label className="rea-wb-btn-outline" style={{ minHeight: 40, padding: '6px 16px', cursor: 'pointer' }}>
                            <Upload size={14} />
                            上传音频文件（mp3 / m4a / wav）
                            <input
                              type="file"
                              accept="audio/*"
                              style={{ display: 'none' }}
                              onChange={(e) => handleAudioFileUpload(e.target.files?.[0])}
                            />
                          </label>
                        </div>

                        {blessingAudioUrl && (
                          <div className="rea-wb-audio-preview">
                            <audio controls src={blessingAudioUrl} />
                            {blessingAudioDuration && (
                              <span className="src-badge clinician num-tabular">{blessingAudioDuration}</span>
                            )}
                            <button
                              type="button"
                              className="sk-link-btn"
                              style={{ color: '#de4e31' }}
                              onClick={() => {
                                setBlessingAudioUrl('');
                                setBlessingAudioDuration('');
                                setAudioStatusHint('');
                              }}
                            >
                              <Trash2 size={14} />
                              清除
                            </button>
                          </div>
                        )}

                        {audioStatusHint && (
                          <div style={{ fontSize: 12.5, color: '#46535e', lineHeight: 1.55 }}>{audioStatusHint}</div>
                        )}
                      </div>
                    )}

                    {/* 统一贴纸+文本框 + 右侧紧邻发送键（点击贴纸直接进文本框，右侧一键发送无需翻页） */}
                    <div className="rea-wb-composer-row">
                      <div className="rea-wb-composer-box">
                        {attachedStickers.length > 0 && (
                          <div className="rea-wb-composer-stickers">
                            {attachedStickers.map((st) => (
                              <span key={st.key} className="rea-wb-composer-sticker-chip">
                                <img src={st.src} alt={st.name} />
                                <span>{st.name}</span>
                                <button
                                  type="button"
                                  onClick={() => removeStickerFromComposer(st.key)}
                                  title="移出文本框"
                                  aria-label={`移除贴纸 ${st.name}`}
                                >
                                  <X size={12} />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <textarea
                          className="rea-wb-composer-textarea"
                          rows={blessingKind === 'sticker' ? 2 : 3}
                          placeholder={
                            blessingKind === 'audio'
                              ? '可选填写语音大字字幕（录音时也会自动尝试转写，不填可直接发原声）...'
                              : blessingKind === 'image'
                                ? '可选给照片或画作配一句话...'
                                : blessingKind === 'sticker'
                                  ? '点击下方任意贴纸即可加入到框里，也可以顺手写一句暖心话...'
                                  : '写给亲人的暖心鼓励...'
                          }
                          value={blessingText}
                          onChange={(e) => setBlessingText(e.target.value)}
                        />
                      </div>

                      <button
                        type="button"
                        className="rea-wb-composer-send"
                        disabled={busy}
                        onClick={() => submitPatientOrFamily(false)}
                      >
                        <Send size={16} />
                        <span>发送祝福</span>
                      </button>
                    </div>

                    {blessingKind === 'image' && (
                      <div style={{ marginTop: 12 }}>
                        <label className="rea-wb-upload">
                          <FileImage size={15} />
                          {blessingImage ? '已选照片画作（点击更换）' : '上传家庭照片或外孙画作'}
                          <input
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => handleImageFile(e.target.files?.[0], setBlessingImage)}
                          />
                        </label>
                        {blessingImage && (
                          <div className="rea-wb-thumb-tray">
                            <img src={blessingImage} alt="已选照片画作" />
                            <button type="button" className="sk-link-btn" onClick={() => setBlessingImage('')}>
                              移除照片
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {blessingKind === 'sticker' && (
                      <div className="rea-wb-sticker-panel">
                        <div className="rea-wb-sticker-tabs" role="tablist" aria-label="免费贴纸库分类">
                          {STICKER_CATEGORIES.map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              role="tab"
                              aria-selected={stickerCategory === cat.id}
                              className={`rea-wb-sticker-tab ${stickerCategory === cat.id ? 'is-active' : ''}`}
                              onClick={() => {
                                setStickerCategory(cat.id);
                                setLocalStickerQuery('');
                                setStickerPage(1);
                              }}
                            >
                              {cat.label}
                            </button>
                          ))}
                        </div>

                        {stickerCategory !== 'online' ? (
                          <div style={{ marginBottom: 10 }}>
                            <div className="rea-wb-sticker-search" style={{ marginBottom: 8 }}>
                              <input
                                type="text"
                                placeholder={`在 ${BUILTIN_STICKERS.length} 枚治愈贴纸中秒搜（如：猫、狗、蛋糕、笑、花、拥抱、茶...）`}
                                value={localStickerQuery}
                                onChange={(e) => {
                                  setLocalStickerQuery(e.target.value);
                                  setStickerPage(1);
                                }}
                              />
                              {localStickerQuery && (
                                <button
                                  type="button"
                                  className="rea-wb-btn-outline"
                                  style={{ minHeight: 38, padding: '4px 14px', fontSize: 12.5 }}
                                  onClick={() => {
                                    setLocalStickerQuery('');
                                    setStickerPage(1);
                                  }}
                                >
                                  清空
                                </button>
                              )}
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                                {LOCAL_QUICK_KEYWORDS.map((kw) => (
                                  <button
                                    key={kw}
                                    type="button"
                                    className="sk-link-btn"
                                    style={{
                                      background: localStickerQuery === kw ? '#0278C7' : '#ffffff',
                                      color: localStickerQuery === kw ? '#ffffff' : '#435259',
                                      border: '1px solid #dfdbd5',
                                      padding: '2px 9px',
                                      fontSize: 11.5,
                                    }}
                                    onClick={() => {
                                      setLocalStickerQuery((prev) => (prev === kw ? '' : kw));
                                      setStickerPage(1);
                                    }}
                                  >
                                    {kw}
                                  </button>
                                ))}
                              </div>

                              {(stickerCategory === 'mood' ||
                                stickerCategory === 'food' ||
                                stickerCategory === 'animal' ||
                                stickerCategory === 'nature' ||
                                stickerCategory === 'daily') && (
                                <select
                                  className="rea-wb-select"
                                  style={{ width: 'auto', minHeight: 32, padding: '3px 10px', fontSize: 12, background: '#ffffff', borderColor: '#dfdbd5' }}
                                  value={stickerSourceFilter}
                                  onChange={(e) => {
                                    setStickerSourceFilter(e.target.value);
                                    setStickerPage(1);
                                  }}
                                  aria-label="按来源筛选贴纸"
                                >
                                  {STICKER_SOURCES.map((src) => (
                                    <option key={src.id} value={src.id}>
                                      {src.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="rea-wb-sticker-search">
                              <input
                                type="text"
                                placeholder="搜索免费开源贴纸（支持中文如：花、太阳、茶、猫、音乐、礼物...）"
                                value={onlineStickerQuery}
                                onChange={(e) => setOnlineStickerQuery(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void runOnlineStickerSearch();
                                  }
                                }}
                              />
                              <button
                                type="button"
                                className="rea-wb-btn-primary"
                                style={{ minHeight: 38, padding: '6px 18px', fontSize: 13 }}
                                disabled={onlineStickerLoading}
                                onClick={() => void runOnlineStickerSearch()}
                              >
                                <Search size={14} />
                                {onlineStickerLoading ? '搜索中...' : '免费搜图'}
                              </button>
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                              {ONLINE_QUICK_KEYWORDS.map((kw) => (
                                <button
                                  key={kw}
                                  type="button"
                                  className="sk-link-btn"
                                  style={{ background: '#ffffff', border: '1px solid #dfdbd5', padding: '2px 10px', fontSize: 12 }}
                                  onClick={() => void runOnlineStickerSearch(kw)}
                                >
                                  {kw}
                                </button>
                              ))}
                            </div>
                            {onlineStickerError && (
                              <div style={{ fontSize: 12.5, color: '#b43e25', marginBottom: 8 }}>{onlineStickerError}</div>
                            )}
                          </div>
                        )}

                        {visibleStickers.length === 0 ? (
                          <div style={{ padding: '24px 0', textAlign: 'center', fontSize: 13, color: '#67727c' }}>
                            当前筛选条件下暂无贴纸，可清空关键词或切换「在线免费搜图」。
                          </div>
                        ) : (
                          <div className="rea-wb-sticker-grid">
                            {visibleStickers.map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                className={`rea-wb-sticker-cell ${attachedStickers.some((a) => a.src === st.src) ? 'is-selected' : ''}`}
                                onClick={() => addStickerToComposer(st)}
                                title={`点击将「${st.name}」加入文本框（${st.sourceLabel}）`}
                              >
                                <img src={st.src} alt={st.name} loading="lazy" />
                                <span>{st.name}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {stickerCategory !== 'online' && stickerTotalPages > 1 && (
                          <div className="rea-wb-sticker-pager">
                            <span className="num-tabular">
                              共 {filteredStickers.length} 枚，第 {safeStickerPage} / {stickerTotalPages} 页
                            </span>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="rea-wb-btn-outline"
                                style={{ minHeight: 30, padding: '2px 12px', fontSize: 12 }}
                                disabled={safeStickerPage <= 1}
                                onClick={() => setStickerPage((p) => Math.max(1, p - 1))}
                              >
                                上一页
                              </button>
                              <button
                                type="button"
                                className="rea-wb-btn-outline"
                                style={{ minHeight: 30, padding: '2px 12px', fontSize: 12 }}
                                disabled={safeStickerPage >= stickerTotalPages}
                                onClick={() => setStickerPage((p) => Math.min(stickerTotalPages, p + 1))}
                              >
                                下一页
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="rea-wb-sticker-picked">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <img
                              src={attachedStickers[attachedStickers.length - 1]?.src ?? blessingSticker}
                              alt={attachedStickers[attachedStickers.length - 1]?.name ?? blessingStickerName}
                              style={{ width: 34, height: 34, objectFit: 'contain', borderRadius: 6, background: '#ffffff', padding: 2 }}
                            />
                            <span>
                              {attachedStickers.length > 0 ? (
                                <>
                                  已加入文本框 <strong style={{ color: '#0278C7' }}>{attachedStickers.length}</strong> 枚贴纸，直接点上方右侧「发送祝福」即可
                                </>
                              ) : (
                                <>点击任意贴纸即可加入上方文本框（支持多枚叠加）</>
                              )}
                            </span>
                          </div>
                          <span style={{ fontSize: 11.5, color: '#67727c' }}>
                            已集成 VectorShelf / ClipartFree / StickPNG / PurePNG 300 枚治愈贴纸 + 开源免费库
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rea-wb-actions">
                    <button
                      type="button"
                      className="rea-wb-btn-primary"
                      disabled={busy}
                      onClick={() => submitPatientOrFamily(false)}
                    >
                      <Heart size={15} />
                      提交代填与亲属祝福
                    </button>
                  </div>
                </div>
              </div>
              )}

              {currentPageId === 'family-wall' && (
              <div id="family-wall" className="rea-wb-block">
                <div className="rea-wb-block-head">
                  <div>
                    <h2 className="rea-wb-block-title">家人与患者暖心留言墙</h2>
                    <p className="rea-wb-block-desc">汇集老伴、儿女、女婿、外孙的祝福与{patient.nickname}本人发出的暖心留言</p>
                  </div>
                </div>

                <div className="rea-wb-dual-panel">
                  <div className="rea-wb-dual-head rea-wb-dual-head--teal">
                    <h3 className="rea-wb-dual-head-title">
                      <Heart size={16} />
                      双向暖心留言与祝福
                    </h3>
                    <span className="rea-wb-dual-head-meta num-tabular">共 {patient.blessings.length} 条</span>
                  </div>
                  <div className="rea-wb-dual-body" style={{ padding: '16px 18px' }}>
                    <div className="rea-wb-blessing-list">
                      {patient.blessings.map((bl) => {
                        const parsed = parseBlessingDisplay(bl.content);
                        const isPatientAuthor = bl.authorType === 'patient';
                        return (
                        <div key={bl.id} className="rea-wb-blessing-item">
                          {bl.sticker && (
                            <img
                              src={bl.sticker}
                              alt={bl.authorName}
                              style={{
                                width: bl.kind === 'sticker' ? 68 : 48,
                                height: bl.kind === 'sticker' ? 68 : 48,
                                borderRadius: 8,
                                objectFit: 'contain',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5, marginBottom: 4 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <strong style={{ color: isPatientAuthor ? '#166a54' : '#a94f17' }}>
                                  {isPatientAuthor ? `${patient.nickname}（患者本人）` : bl.authorName}
                                </strong>
                                <span className={`src-badge ${isPatientAuthor ? 'patient' : 'family'}`}>
                                  {isPatientAuthor ? '患者本人留言' : '家属祝福'}
                                </span>
                                {parsed.recipient && (
                                  <span className="b6-wall-recipient-pill">致 {parsed.recipient}</span>
                                )}
                              </div>
                              <span className="num-tabular" style={{ color: '#67727c' }}>{bl.createdAt}</span>
                            </div>
                              {parsed.body && (
                                <div style={{ fontSize: 14, color: bl.kind === 'sticker' && parsed.body === '送上一枚暖心祝福贴纸' ? '#5c6b77' : '#222222', lineHeight: 1.65 }}>
                                  {bl.kind === 'sticker' && parsed.body === '送上一枚暖心祝福贴纸'
                                    ? '送上一枚暖心祝福贴纸，传递陪伴与鼓励'
                                    : parsed.body}
                                </div>
                              )}
                              {parsed.extraStickers.length > 1 && (
                                <div className="rea-wb-wall-stickers">
                                  {parsed.extraStickers.map((src, idx) => (
                                    <img key={`${bl.id}-fst-${idx}`} src={src} alt="附带贴纸" />
                                  ))}
                                </div>
                              )}
                            {bl.imageUrl && (
                              <img
                                src={bl.imageUrl}
                                alt={`${bl.authorName}发送的图片`}
                                style={{
                                  marginTop: 8,
                                  maxWidth: 220,
                                  maxHeight: 160,
                                  borderRadius: 8,
                                  border: '1px solid #dfdbd5',
                                  display: 'block',
                                  objectFit: 'cover',
                                }}
                              />
                            )}
                            {bl.kind === 'audio' && (
                              bl.audioUrl ? (
                                <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                  <audio controls src={bl.audioUrl} style={{ height: 34, maxWidth: '100%' }} />
                                  {bl.audioDuration && (
                                    <span className="src-badge clinician num-tabular">{bl.audioDuration}</span>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="sk-link-btn"
                                  style={{ padding: '4px 0', marginTop: 4, color: '#0278C7' }}
                                  onClick={() => speakChinese(parsed.body || bl.content)}
                                >
                                  <Volume2 size={13} />
                                  播放语音（{bl.audioDuration ?? '30秒'}）
                                </button>
                              )
                            )}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
              )}

              {currentPageId === 'family-followup' && renderRoleFollowupView(true)}

              {currentPageId === 'family-feedback' && renderPatientOrFamilyFeedbackView()}
            </div>
          </div>
        )}
      </div>
      {renderDetailDrawer()}
    </section>
  );
};
