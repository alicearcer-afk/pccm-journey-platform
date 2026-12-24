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

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  senderName?: string;
  text: string;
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

export function speakChinese(text: string): void {
  if (typeof window === 'undefined') return;
  const clean = (text || '').trim();
  if (!clean) return;

  stopChineseSpeech();
  const seq = speechSeq;
  notifySpeech(true);

  const fallbackBrowserTts = () => {
    if (seq !== speechSeq) return;
    if (!('speechSynthesis' in window)) {
      notifySpeech(false);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'zh-CN';
      utter.rate = 0.92;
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

  fetch('/api/tts/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ text: clean, rate: 175 }),
  })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then((blob) => {
      if (seq !== speechSeq) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = 1.0;
      currentAudio = audio;
      currentAudioUrl = url;
      audio.onended = () => {
        if (seq === speechSeq) stopChineseSpeech();
      };
      audio.onerror = () => {
        if (seq === speechSeq) {
          stopChineseSpeech();
          fallbackBrowserTts();
        }
      };
      audio.play().catch(() => {
        if (seq === speechSeq) {
          stopChineseSpeech();
          fallbackBrowserTts();
        }
      });
    })
    .catch(() => {
      fallbackBrowserTts();
    });
}
