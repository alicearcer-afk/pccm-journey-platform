export type PortalRole = 'department' | 'nurse' | 'patient' | 'family';

export type NavSection = 'workbench' | 'map' | 'swimlane' | 'briefs' | 'b6' | 'accounts';

export interface AuthUser {
  id: string;
  username: string;
  phone: string;
  role: PortalRole;
  displayName: string;
  titleOrRelation: string;
  linkedEntityId: string;
  linkedPatientId: string;
  status: 'active' | 'disabled';
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string;
}

export interface DemoAccountItem {
  role: PortalRole;
  roleLabel: string;
  displayName: string;
  subtitle: string;
  channel: 'clinician' | 'patient_family';
  username: string;
  phone?: string;
  password?: string;
  quickCode?: string;
  inviteCodeSample?: string;
}

export interface FamilyInviteItem {
  code: string;
  patientId: string;
  patientName: string;
  relationHint: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  status: 'active' | 'revoked';
  createdBy: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  target: string;
  detail: string;
  createdAt: string;
}

export interface NurseAccount {
  id: string;
  name: string;
  title: string;
  ward: string;
  status: string;
}

export interface FamilyAccount {
  id: string;
  name: string;
  relation: string;
  age: number;
  cohabiting: boolean;
  portrait: string;
}

export interface JourneyNode {
  id: string;
  stage: number;
  stageName: string;
  dayNum?: number;
  badge: string;
  title: string;
  date: string;
  image: string;
  artMode: 'original' | 'watercolor';
  summaryLines: string[];
  chenQuote?: string;
  familyNote?: { role: string; text: string; sticker?: string };
  physicalDetails: string;
  psychologicalDetails: string;
  nursingNotes: string;
  sourceType: 'clinician' | 'patient' | 'family';
  sourceLabel: string;
  moodScore: number;
  moodLabel: string;
  spo2?: number;
  reviewStatus?: 'draft' | 'nurse_reviewed' | 'published';
  nurseReviewedBy?: string;
  nurseReviewedAt?: string;
  deptApprovedBy?: string;
  deptApprovedAt?: string;
  rejectReason?: string;
  illustrationPrompt?: string;
}

export interface SwimlaneSubStage {
  id: string;
  title: string;
  time: string;
  linkedNodeId: string;
  moodScore: number;
  moodLabel: string;
  moodNote: string;
}

export interface SwimlaneMacroStage {
  id: string;
  title: string;
  color: string;
  duration: string;
  subStages: SwimlaneSubStage[];
  clinicalTasks: string[];
  patientNeeds: string[];
  difficulties: string[];
  opportunities: string;
}

export interface DailyBrief {
  id: string;
  patientId: string;
  patientName: string;
  bedNo: string;
  date: string;
  urgency: 'red' | 'yellow' | 'green';
  urgencyLabel: string;
  headline: string;
  patientOwnItems: string[];
  familyProxyItems: string[];
  blessingsCount: number;
  aiSuggestedAction: string;
  status: 'pending' | 'handled' | 'adopted_nursing' | 'adopted_map';
  handledNote: string;
}

export interface ClinicalAlert {
  id: string;
  patientId: string;
  patientName: string;
  bedNo: string;
  severity: 'red' | 'yellow';
  title: string;
  source: string;
  detectedSignals: string[];
  rawInput: string;
  patientGuidance: string;
  createdAt: string;
  status: 'open' | 'resolved';
  resolutionNote: string;
}

export interface BlessingItem {
  id: string;
  authorName: string;
  authorType: 'patient' | 'family';
  kind: 'text' | 'audio' | 'image' | 'sticker';
  content: string;
  audioDuration?: string | null;
  audioUrl?: string | null;
  imageUrl?: string | null;
  sticker?: string;
  createdAt: string;
  pinnedToMap: boolean;
}

export interface PostDischargeWeek {
  week: number;
  range: string;
  mood: string;
  spo2Avg: number;
  summary: string;
  status: 'red' | 'yellow' | 'green';
}

export interface PostDischargeLog {
  id: string;
  date: string;
  week: number;
  spo2: number;
  oxygenFlow: number;
  inhalerDone: boolean;
  sputum: string;
  note: string;
  submittedByType: 'patient' | 'family';
  submittedByName: string;
  urgency: 'red' | 'yellow' | 'green';
  aiVerdict: string;
}

export interface HandoverLog {
  id: string;
  fromNurse: string;
  toNurse: string;
  reason: string;
  time: string;
  summaryCard: string;
}

export interface NurseDailyLog {
  id: string;
  date: string;
  nurseName: string;
  nursingProblem: string;
  nursingMeasure: string;
  dailyLifeLog: string;
  mediaType: string;
  ocrExtracted: string;
  modelRouting: { physical: string; psychological: string };
}

export interface AgentActionPayload {
  section?: NavSection;
  nodeId?: string;
  elderMode?: boolean;
  openEmergency?: boolean;
  openProfile?: boolean;
  jumpFollowup?: boolean;
}

export interface AgentActionResult {
  type:
    | 'open_journey_day'
    | 'navigate_view'
    | 'record_home_checkin'
    | 'record_patient_mood'
    | 'open_emergency_card'
    | 'open_patient_profile'
    | 'toggle_elder_mode'
    | 'query_patient_schedule';
  status: 'executed' | 'blocked' | 'info';
  title: string;
  detail: string;
  payload?: AgentActionPayload;
  ctaLabel?: string;
}

export interface AgentMessage {
  id: string;
  sessionId?: string;
  role: 'user' | 'assistant';
  senderName?: string;
  text: string;
  imageUrl?: string;
  imageName?: string;
  ocrText?: string;
  ocrEngine?: string;
  actions?: AgentActionResult[];
  memoryTurns?: number;
  urgency?: 'red' | 'yellow' | 'green';
  signals?: string[];
  createdAt: string;
  disclaimer?: string;
  usedGemini?: boolean;
}

export interface ManagementFeedback {
  id: string;
  patientId: string;
  patientName: string;
  bedNo: string;
  authorUserId?: string;
  authorType: 'patient' | 'family';
  authorName: string;
  isAnonymous: boolean;
  category: string;
  satisfaction: number;
  content: string;
  expectation: string;
  status: 'pending' | 'in_progress' | 'resolved';
  departmentReply: string;
  repliedBy: string;
  repliedAt: string;
  createdAt: string;
}

export interface PatientRecord {
  id: string;
  name: string;
  nickname: string;
  gender: string;
  age: number;
  bedNo: string;
  admissionDate: string;
  dischargeDate: string;
  isDischarged?: boolean;
  doctor: string;
  assignedNurseId: string;
  assignedNurseName: string;
  avatar: string;
  hasSeasonalRelapseRoute: boolean;
  characterBible?: Record<string, string>;
  smokingHistory: string;
  allergies: string;
  highRiskAlerts: string[];
  chiefComplaint: string;
  diagnoses: string[];
  pastHistory: string;
  keyExams: string;
  currentMedications: string[];
  familyAccounts: FamilyAccount[];
  genogram: {
    g1: Array<{ id: string; label: string; gender: string; deceased?: boolean }>;
    g2: Array<{ id: string; label: string; age?: string; gender: string; isPatient?: boolean; cohabiting?: boolean; note?: string }>;
    g3: Array<{ id: string; label: string; age?: string; gender: string; cohabiting?: boolean; keyCaregiver?: boolean; note?: string }>;
    g4: Array<{ id: string; label: string; age?: string; gender: string; note?: string }>;
  };
  reviewState: {
    status: 'draft' | 'nurse_reviewed' | 'published';
    version: number;
    lastUpdatedAt: string;
    nurseReviewedBy: string;
    nurseReviewedAt: string;
    deptApprovedBy: string;
    deptApprovedAt: string;
    changedNodeIds: string[];
    rejectReason: string;
    draftCount?: number;
    nurseReviewedCount?: number;
    publishedCount?: number;
    totalCount?: number;
  };
  nurseSummary: string;
  journeyNodes: JourneyNode[];
  swimlane: {
    subtitle: string;
    macroStages: SwimlaneMacroStage[];
    symptomTracks: Array<{ label: string; tone: 'warm' | 'alert' | 'calm'; span: [number, number] }>;
    stakeholders: Array<{ group: string; name: string; color: string; start: number; span: number }>;
  };
  postDischargeWeeks: PostDischargeWeek[];
  postDischargeLogs: PostDischargeLog[];
  blessings: BlessingItem[];
  dailyBriefs: DailyBrief[];
  alerts: ClinicalAlert[];
  handoverLogs: HandoverLog[];
  nurseDailyLogs: NurseDailyLog[];
  agentMessages: AgentMessage[];
  managementFeedbacks?: ManagementFeedback[];
}

export interface AppState {
  nurses: NurseAccount[];
  patients: PatientRecord[];
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

export async function apiRequest<T>(
  path: string,
  options?: { method?: string; body?: unknown; geminiKey?: string; skipAuthRedirect?: boolean }
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.geminiKey?.trim()) {
    headers['X-Gemini-Key'] = options.geminiKey.trim();
  }
  const res = await fetch(path, {
    method: options?.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    let msg = `请求失败（HTTP ${res.status}）`;
    try {
      const raw = await res.text();
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as { detail?: string };
          msg = parsed.detail || raw;
        } catch {
          msg = raw;
        }
      }
    } catch {
      // ignore body parse failure
    }
    if (res.status === 401 && !options?.skipAuthRedirect && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(msg, res.status);
  }
  return res.json() as Promise<T>;
}

let currentAudio: HTMLAudioElement | null = null;
let currentAudioUrl: string | null = null;
let speechSeq = 0;
let speechActive = false;
const speechListeners = new Set<(playing: boolean) => void>();

function notifySpeech(playing: boolean): void {
  speechActive = playing;
  speechListeners.forEach((fn) => fn(playing));
}

export function subscribeSpeechState(fn: (playing: boolean) => void): () => void {
  speechListeners.add(fn);
  fn(speechActive);
  return () => {
    speechListeners.delete(fn);
  };
}

export function stopChineseSpeech(): void {
  speechSeq += 1;
  if (currentAudio) {
    try {
      currentAudio.onended = null;
      currentAudio.onerror = null;
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }
  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  notifySpeech(false);
}

const ttsBlobCache = new Map<string, Blob>();
// 44 字节极短静音 WAV，用于在用户点击瞬间同步解锁 Safari / Chrome 的音频播放权限
const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
let unlockedAudioEl: HTMLAudioElement | null = null;

function getOrUnlockAudioElement(): HTMLAudioElement {
  if (!unlockedAudioEl) {
    unlockedAudioEl = new Audio();
    unlockedAudioEl.preload = 'auto';
  }
  // 必须在点击事件同步调用栈内触发一次 play()，否则异步返回音频后会被浏览器静音策略拦截
  try {
    unlockedAudioEl.src = SILENT_UNLOCK_WAV;
    unlockedAudioEl.volume = 0.01;
    const p = unlockedAudioEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  } catch {
    // ignore
  }
  return unlockedAudioEl;
}

function splitIntoSpeechChunks(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= 42) return [normalized];

  // 按中文句号/感叹号/问号/分号拆分为自然短句，首句控制在 ~24-40 字内，实现 1 秒内闪电出声
  const rawParts = normalized
    .split(/(?<=[。！？；\n])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const part of rawParts) {
    if (part.length <= 48) {
      // 合并过短碎片（但保持首句短小以最快出声）
      const limit = chunks.length === 0 ? 36 : 56;
      if (chunks.length > 0 && chunks[chunks.length - 1].length + part.length <= limit) {
        chunks[chunks.length - 1] += part;
      } else {
        chunks.push(part);
      }
    } else {
      // 单个长句再按逗号软拆
      const subParts = part.split(/(?<=[，,])/).map((s) => s.trim()).filter(Boolean);
      let buf = '';
      for (const sp of subParts) {
        const subLimit = chunks.length === 0 && !buf ? 34 : 52;
        if (buf && buf.length + sp.length > subLimit) {
          chunks.push(buf);
          buf = sp;
        } else {
          buf += sp;
        }
      }
      if (buf) chunks.push(buf);
    }
  }
  return chunks.length ? chunks : [normalized];
}

function fetchTtsChunkBlob(chunk: string): Promise<Blob> {
  const cached = ttsBlobCache.get(chunk);
  if (cached) return Promise.resolve(cached);
  return fetch('/api/tts/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ text: chunk, rate: 175 }),
  })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then((blob) => {
      if (ttsBlobCache.size >= 80) {
        const firstKey = ttsBlobCache.keys().next().value;
        if (firstKey) ttsBlobCache.delete(firstKey);
      }
      ttsBlobCache.set(chunk, blob);
      return blob;
    });
}

function pickBestNaturalChineseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const zhVoices = voices.filter((v) => /zh|cmn|chinese/i.test(`${v.lang} ${v.name}`));
  if (!zhVoices.length) return null;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const label = `${v.name} ${v.voiceURI}`.toLowerCase();
    let score = 0;
    if (/xiaoxiao|xiaoyi|yunxi|yunyang/.test(label)) score += 120; // Edge 微软神经自然声线
    if (/natural|online|neural|premium|enhanced|siri/.test(label)) score += 90;
    if (/google\s*普通话/.test(label)) score += 75;
    if (/meijia|mei-jia|yating|lili|shanshan/.test(label)) score += 60;
    if (/zh-cn|zh_cn/.test(v.lang.toLowerCase())) score += 25;
    if (/espeak|compact|robot/.test(label)) score -= 80;
    return score;
  };

  return [...zhVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] ?? null;
}

export function speakChinese(text: string): void {
  if (typeof window === 'undefined') return;
  const clean = (text || '').trim();
  if (!clean) return;

  stopChineseSpeech();
  const seq = speechSeq;
  notifySpeech(true);

  // 关键：在用户点击同步上下文内立刻解锁单例 Audio 元素，根治异步 fetch 返回后被浏览器静音拦截的问题
  const audio = getOrUnlockAudioElement();
  currentAudio = audio;

  const fallbackBrowserTts = (remainingText: string) => {
    if (seq !== speechSeq) return;
    if (!('speechSynthesis' in window)) {
      notifySpeech(false);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(remainingText);
      const bestVoice = pickBestNaturalChineseVoice();
      if (bestVoice) {
        utter.voice = bestVoice;
      }
      utter.lang = bestVoice?.lang || 'zh-CN';
      utter.rate = 0.94;
      utter.pitch = 1.02;
      utter.volume = 1;
      utter.onend = () => {
        if (seq === speechSeq) notifySpeech(false);
      };
      utter.onerror = () => {
        if (seq === speechSeq) notifySpeech(false);
      };
      window.speechSynthesis.speak(utter);
    } catch {
      notifySpeech(false);
    }
  };

  // 分句流式无缝接力播报：首句 ~1 秒内即刻出声，播放当前句的同时后台预取下一句实现零停顿衔接
  const chunks = splitIntoSpeechChunks(clean);
  const prefetchPromises = new Map<number, Promise<Blob>>();
  const ensureChunk = (idx: number) => {
    if (!prefetchPromises.has(idx)) {
      prefetchPromises.set(idx, fetchTtsChunkBlob(chunks[idx]));
    }
    return prefetchPromises.get(idx)!;
  };

  const playChunkAt = (idx: number) => {
    if (seq !== speechSeq) return;
    if (idx >= chunks.length) {
      stopChineseSpeech();
      return;
    }

    // 预取下一句，做到整段长文无缝流畅朗读
    if (idx + 1 < chunks.length) {
      void ensureChunk(idx + 1).catch(() => {});
    }

    ensureChunk(idx)
      .then((blob) => {
        if (seq !== speechSeq) return;
        if (currentAudioUrl) {
          URL.revokeObjectURL(currentAudioUrl);
          currentAudioUrl = null;
        }
        const url = URL.createObjectURL(blob);
        currentAudioUrl = url;
        audio.src = url;
        audio.volume = 1.0;
        audio.onended = () => {
          if (seq === speechSeq) {
            playChunkAt(idx + 1);
          }
        };
        audio.onerror = () => {
          if (seq === speechSeq) {
            const rest = chunks.slice(idx).join('');
            stopChineseSpeech();
            fallbackBrowserTts(rest);
          }
        };
        audio.play().catch(() => {
          if (seq === speechSeq) {
            const rest = chunks.slice(idx).join('');
            stopChineseSpeech();
            fallbackBrowserTts(rest);
          }
        });
      })
      .catch(() => {
        if (seq === speechSeq) {
          const rest = chunks.slice(idx).join('');
          fallbackBrowserTts(rest);
        }
      });
  };

  playChunkAt(0);
}
