import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  ArrowUp,
  CheckCircle2,
  ChevronRight,
  Clock,
  HeartPulse,
  ImagePlus,
  Info,
  Mic,
  PanelRight,
  Plus,
  ShieldAlert,
  Sparkles,
  Square,
  Stethoscope,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  AgentActionResult,
  AppState,
  PatientRecord,
  PortalRole,
  apiRequest,
  speakChinese,
} from '../api';
import { GuardianMark3D } from './GuardianMark3D';

interface MedicalAgentDrawerProps {
  open: boolean;
  role: PortalRole;
  patient: PatientRecord;
  senderName: string;
  geminiKey: string;
  onOpen: () => void;
  onClose: () => void;
  onStateUpdated: (next: AppState, toastMsg?: string) => void;
  onExecuteAction: (action: AgentActionResult) => void;
  onTriggerAlertModal: (payload: { title: string; guidance: string; signals: string[] }) => void;
}

const PROMPT_DECKS = [
  {
    id: 'home-care',
    title: '居家照护',
    icon: 'care' as const,
    questions: [
      '今天觉得有点憋气，能把制氧机流量调到 4 升吗？',
      '含激素吸入药用完嘴里发苦，需要漱口吗？',
      '缩唇呼吸和居家慢走每天应该怎么练？',
    ],
  },
  {
    id: 'warning-guide',
    title: '异常指引',
    icon: 'alert' as const,
    questions: [
      '下午一直嗜睡叫不太醒，指氧 85% 怎么办？',
      '出院后咳嗽咳痰加重、痰色变黄要复诊吗？',
      '夜间平躺气短、需要垫高枕头要注意什么？',
    ],
  },
  {
    id: 'quick-actions',
    title: '快捷代办',
    icon: 'action' as const,
    questions: [
      '帮我打开第 3 天的旅程卡片',
      '帮我记一下今天心情不错，指氧 95%，上午慢走了 15 分钟',
      '帮我查一下当前规律用药和审核进度',
    ],
  },
];

// 明确要求立即切换/弹窗/开关模式的工具类型（数据代记类只给回执按钮，不强行跳走打断阅读）
const AUTO_DISPATCH_ACTION_TYPES = new Set<AgentActionResult['type']>([
  'open_journey_day',
  'navigate_view',
  'open_emergency_card',
  'open_patient_profile',
  'toggle_elder_mode',
]);

async function compressImageFile(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('读取图片失败'));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 260 * 1024) {
    return rawUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxEdge = 1024;
      let w = img.width;
      let h = img.height;
      if (Math.max(w, h) > maxEdge) {
        const scale = maxEdge / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal?: boolean }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const MedicalAgentDrawer: React.FC<MedicalAgentDrawerProps> = ({
  open,
  role,
  patient,
  senderName,
  geminiKey,
  onOpen,
  onClose,
  onStateUpdated,
  onExecuteAction,
  onTriggerAlertModal,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'welcome' | 'chat'>('welcome');
  const [dockedTall, setDockedTall] = useState(false);
  const [deckIdx, setDeckIdx] = useState(0);
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [fabHovered, setFabHovered] = useState(false);
  const [logoHovered, setLogoHovered] = useState(false);
  const [tabIndicator, setTabIndicator] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  // 多轮会话管理（+ 新对话生成独立 sessionId，历史记录可切回最近会话或查看全部）
  const latestHistorySessionId = useMemo(() => {
    const msgs = patient.agentMessages;
    if (!msgs.length) return 'default';
    return msgs[msgs.length - 1].sessionId || 'default';
  }, [patient.agentMessages]);

  const [activeSessionId, setActiveSessionId] = useState<string>(latestHistorySessionId);
  const [showAllHistory, setShowAllHistory] = useState<boolean>(false);

  // 多模态附件：拍照/传图 + 图片放大预览
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; name: string } | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // 语音转文字状态（Web Speech 实时转写 + MediaRecorder/音频文件兜底）
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [mediaNotice, setMediaNotice] = useState<string>('');
  const [showAudioUploadFallback, setShowAudioUploadFallback] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const deckCardRef = useRef<HTMLDivElement | null>(null);

  const speechRecRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<number | null>(null);
  const voiceBaseTextRef = useRef<string>('');

  // 切换患者时重置为该患者最近会话
  useEffect(() => {
    setActiveSessionId(latestHistorySessionId);
    setShowAllHistory(false);
    setPendingImage(null);
    setMediaNotice('');
  }, [patient.id]);

  const displayedMessages = useMemo(() => {
    if (showAllHistory) return patient.agentMessages;
    return patient.agentMessages.filter((m) => (m.sessionId || 'default') === activeSessionId);
  }, [patient.agentMessages, activeSessionId, showAllHistory]);

  const hasHistory = patient.agentMessages.length > 0;
  const activeDeck = PROMPT_DECKS[deckIdx] ?? PROMPT_DECKS[0];

  // 控制浮窗平滑入场与 150ms 退场后再卸载
  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  // 测量分类标签位置，驱动底部蓝条滑移
  useEffect(() => {
    if (!rendered || viewMode !== 'welcome') return;
    const syncIndicator = () => {
      const btn = tabRefs.current[deckIdx];
      if (btn) {
        setTabIndicator({ left: btn.offsetLeft, width: btn.offsetWidth });
      }
    };
    const raf = window.requestAnimationFrame(syncIndicator);
    window.addEventListener('resize', syncIndicator);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', syncIndicator);
    };
  }, [deckIdx, rendered, viewMode]);

  useEffect(() => {
    if (open && viewMode === 'chat') {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, viewMode, displayedMessages.length, loading]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxImage) {
          setLightboxImage(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, lightboxImage, onClose]);

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleCardPointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = deckCardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mouse-x', `${Math.round(e.clientX - rect.left)}px`);
    el.style.setProperty('--mouse-y', `${Math.round(e.clientY - rect.top)}px`);
  };

  const handleCardPointerLeave = () => {
    const el = deckCardRef.current;
    if (!el) return;
    el.style.setProperty('--mouse-x', '-180px');
    el.style.setProperty('--mouse-y', '-180px');
  };

  // --- 图片选择与粘贴 ---
  const attachImageFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMediaNotice('请选择图片文件（支持血氧仪、药盒、化验单照片）。');
      return;
    }
    setMediaNotice('');
    try {
      const dataUrl = await compressImageFile(file);
      setPendingImage({ dataUrl, name: file.name || '问诊照片.jpg' });
      textareaRef.current?.focus();
    } catch {
      setMediaNotice('图片读取失败，请重新选择。');
    }
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imgFile = items
      .filter((it) => it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .find((f): f is File => Boolean(f));
    if (imgFile) {
      e.preventDefault();
      void attachImageFile(imgFile);
    }
  };

  // --- 语音录入与转文字 ---
  const stopVoiceInput = () => {
    if (voiceTimerRef.current) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setVoiceActive(false);
  };

  const transcribeAudioBlob = (blob: Blob) => {
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      setVoiceBusy(true);
      setMediaNotice('正在识别语音内容...');
      try {
        const res = await apiRequest<{ ok: boolean; text: string; detail?: string }>(
          '/api/asr/transcribe',
          { method: 'POST', body: { audioDataUrl: reader.result }, geminiKey }
        );
        if (res.ok && res.text.trim()) {
          setInput((prev) => {
            const base = prev.trim();
            return base ? `${base} ${res.text.trim()}` : res.text.trim();
          });
          setMediaNotice('');
          textareaRef.current?.focus();
        } else {
          setMediaNotice(res.detail || '未识别到清晰语音，请贴近麦克风重试。');
        }
      } catch (err) {
        setMediaNotice(err instanceof Error ? err.message : '语音识别暂不可用，请直接打字提问。');
      } finally {
        setVoiceBusy(false);
      }
    };
    reader.readAsDataURL(blob);
  };

  const handleAudioFileUpload = (file: File | undefined) => {
    if (!file) return;
    setShowAudioUploadFallback(false);
    transcribeAudioBlob(file);
  };

  const toggleVoiceInput = async () => {
    if (voiceActive) {
      stopVoiceInput();
      return;
    }
    if (voiceBusy || loading) return;
    setMediaNotice('');
    setShowAudioUploadFallback(false);

    // 1) 优先尝试浏览器原生中文语音转文字（实时流式上屏，零服务器依赖）
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRecCtor && window.isSecureContext) {
      try {
        const sr = new SpeechRecCtor();
        sr.lang = 'zh-CN';
        sr.continuous = true;
        sr.interimResults = true;
        voiceBaseTextRef.current = input.trim();
        sr.onresult = (ev) => {
          let spoken = '';
          for (let i = 0; i < ev.results.length; i += 1) {
            spoken += ev.results[i][0].transcript;
          }
          const merged = voiceBaseTextRef.current
            ? `${voiceBaseTextRef.current} ${spoken.trim()}`
            : spoken.trim();
          setInput(merged);
        };
        sr.onerror = (ev) => {
          stopVoiceInput();
          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
            setMediaNotice('麦克风权限未开启，请在浏览器允许后重试，或上传语音文件。');
            setShowAudioUploadFallback(true);
          } else {
            setMediaNotice('未能开启实时语音，您可以直接打字或上传语音文件。');
            setShowAudioUploadFallback(true);
          }
        };
        sr.onend = () => {
          if (voiceTimerRef.current) {
            window.clearInterval(voiceTimerRef.current);
            voiceTimerRef.current = null;
          }
          setVoiceActive(false);
        };
        speechRecRef.current = sr;
        sr.start();
        setVoiceSeconds(0);
        setVoiceActive(true);
        voiceTimerRef.current = window.setInterval(() => setVoiceSeconds((s) => s + 1), 1000);
        return;
      } catch {
        // 继续尝试 MediaRecorder 录音转写
      }
    }

    // 2) 回退到 MediaRecorder 录音 + 后端转写
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMediaNotice('当前浏览环境限制直接调用麦克风，请直接打字或上传手机录好的语音文件。');
      setShowAudioUploadFallback(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        if (blob.size >= 200) {
          transcribeAudioBlob(blob);
        } else {
          setMediaNotice('录音时间过短，请重试。');
        }
      };
      rec.start();
      setVoiceSeconds(0);
      setVoiceActive(true);
      voiceTimerRef.current = window.setInterval(() => setVoiceSeconds((s) => s + 1), 1000);
    } catch {
      setMediaNotice('未获得麦克风权限，您可以直接打字或上传语音文件。');
      setShowAudioUploadFallback(true);
    }
  };

  // --- 发送消息（多轮 sessionId + 图片附件 + 自动执行页面联动） ---
  const sendMessage = async (msgText?: string) => {
    if (voiceActive) stopVoiceInput();
    const text = (msgText ?? input).trim();
    const attachedImg = msgText ? null : pendingImage;
    if ((!text && !attachedImg) || loading) return;

    setShowAllHistory(false);
    setViewMode('chat');
    setLoading(true);
    setMediaNotice('');
    if (!msgText) {
      setInput('');
      setPendingImage(null);
    }

    try {
      const res = await apiRequest<{
        ok: boolean;
        urgency: 'red' | 'yellow' | 'green';
        reply: { text: string; signals?: string[]; actions?: AgentActionResult[] };
        actions?: AgentActionResult[];
        triggeredAlert?: { title: string; patientGuidance: string; detectedSignals: string[] } | null;
        state: AppState;
      }>('/api/agent/chat', {
        method: 'POST',
        body: {
          patientId: patient.id,
          senderRole: role,
          senderName,
          message: text,
          sessionId: activeSessionId,
          imageDataUrl: attachedImg?.dataUrl,
          imageName: attachedImg?.name,
        },
        geminiKey,
      });

      const actions = res.actions ?? res.reply.actions ?? [];
      const primaryToast =
        res.urgency === 'red'
          ? '已识别到异常危重信号，并同步提醒值班医护'
          : actions.find((a) => a.status === 'executed')?.title;

      onStateUpdated(res.state, primaryToast);

      // 自动执行显式页面联动工具（如打开某一天旅程卡片、切换大字模式、打开急救卡）
      for (const act of actions) {
        if (act.status === 'executed' && AUTO_DISPATCH_ACTION_TYPES.has(act.type)) {
          onExecuteAction(act);
        }
      }

      if (res.triggeredAlert && res.urgency === 'red') {
        onTriggerAlertModal({
          title: res.triggeredAlert.title,
          guidance: res.triggeredAlert.patientGuidance,
          signals: res.triggeredAlert.detectedSignals,
        });
      }
    } catch (err) {
      setMediaNotice(err instanceof Error ? err.message : '发送失败，请稍后重试。');
    } finally {
      setLoading(false);
    }
  };

  const handleStartNewConversation = () => {
    setActiveSessionId(`sess_${Date.now()}`);
    setShowAllHistory(false);
    setViewMode('welcome');
    setPendingImage(null);
    setMediaNotice('');
    textareaRef.current?.focus();
  };

  const handleToggleHistoryView = () => {
    if (viewMode === 'chat' && !showAllHistory) {
      setShowAllHistory(true);
      return;
    }
    if (viewMode === 'chat' && showAllHistory) {
      setShowAllHistory(false);
      setViewMode('welcome');
      return;
    }
    setShowAllHistory(true);
    setViewMode('chat');
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleFabClick = () => {
    if (open) onClose();
    else onOpen();
  };

  const canSend = Boolean((input.trim() || pendingImage) && !loading && !voiceBusy);

  return (
    <div className="sk-assistant-root no-print">
      {/* 右下角常驻悬浮图标按钮 */}
      <button
        type="button"
        className={`sk-assistant-fab${open ? ' is-open' : ''}`}
        onClick={handleFabClick}
        onMouseEnter={() => setFabHovered(true)}
        onMouseLeave={() => setFabHovered(false)}
        aria-label={open ? '收起呼吸守护助手' : '打开呼吸守护助手'}
        aria-expanded={open}
        title="呼吸守护助手"
      >
        <span className="sk-assistant-fab-pulse" aria-hidden="true" />
        <span className="sk-assistant-fab-icon sk-assistant-fab-icon--mark" aria-hidden="true">
          <GuardianMark3D size={32} variant="inverted" active={!open} boosted={fabHovered} />
        </span>
        <span className="sk-assistant-fab-icon sk-assistant-fab-icon--close" aria-hidden="true">
          <X size={21} strokeWidth={2.2} />
        </span>
        <span className="sk-assistant-fab-tip" aria-hidden="true">
          呼吸守护助手
        </span>
      </button>

      {/* 右下角简洁浮窗卡片 */}
      {rendered && (
        <section
          className={`sk-assistant-popover${dockedTall ? ' is-tall' : ''}${closing ? ' is-closing' : ''}`}
          role="dialog"
          aria-label="呼吸守护助手"
        >
          {/* 顶部极简工具条 */}
          <header className="sk-assistant-head">
            <div className="sk-assistant-head-left">
              <div className="sk-assistant-head-title">呼吸守护助手</div>
              {viewMode === 'chat' && (
                <span className="sk-assistant-session-tag">
                  {showAllHistory ? '全部记录' : '连续对话'}
                </span>
              )}
            </div>
            <div className="sk-assistant-head-actions">
              <button
                type="button"
                className="sk-assistant-icon-btn"
                title="新对话（开启全新话题上下文）"
                aria-label="新对话"
                onClick={handleStartNewConversation}
              >
                <Plus size={16} />
              </button>
              {hasHistory && (
                <button
                  type="button"
                  className={`sk-assistant-icon-btn${viewMode === 'chat' && showAllHistory ? ' is-active' : ''}`}
                  title={showAllHistory ? '返回首页' : '查看全部历史记录'}
                  aria-label="查看对话记录"
                  onClick={handleToggleHistoryView}
                >
                  <Clock size={15} />
                </button>
              )}
              <button
                type="button"
                className={`sk-assistant-icon-btn sk-assistant-dock-btn${dockedTall ? ' is-active' : ''}`}
                title={dockedTall ? '恢复紧凑浮窗' : '展开侧边全高'}
                aria-label="切换窗口高度"
                onClick={() => setDockedTall((v) => !v)}
              >
                <PanelRight size={15} />
              </button>
              <button
                type="button"
                className="sk-assistant-icon-btn"
                title="关闭"
                aria-label="关闭呼吸守护助手"
                onClick={onClose}
              >
                <X size={16} />
              </button>
            </div>
          </header>

          {/* 主体区：欢迎页 OR 对话流 */}
          <div className="sk-assistant-body">
            {viewMode === 'welcome' ? (
              <div className="sk-assistant-welcome">
                <div
                  className="sk-assistant-brand-mark"
                  onMouseEnter={() => setLogoHovered(true)}
                  onMouseLeave={() => setLogoHovered(false)}
                >
                  <GuardianMark3D
                    size={50}
                    variant="brand"
                    active={open && viewMode === 'welcome'}
                    boosted={logoHovered}
                  />
                </div>
                <h3 className="sk-assistant-greeting">
                  你好，我是 <span>呼吸守护助手</span>
                </h3>

                <div
                  ref={deckCardRef}
                  className="sk-assistant-deck-card"
                  onMouseMove={handleCardPointerMove}
                  onMouseLeave={handleCardPointerLeave}
                >
                  <div className="sk-assistant-deck-head">
                    <div className="sk-assistant-deck-tabs" role="tablist" aria-label="常见问题分类">
                      {PROMPT_DECKS.map((deck, idx) => (
                        <button
                          key={deck.id}
                          ref={(el) => {
                            tabRefs.current[idx] = el;
                          }}
                          type="button"
                          role="tab"
                          aria-selected={idx === deckIdx}
                          className={`sk-assistant-deck-tab${idx === deckIdx ? ' is-active' : ''}`}
                          onClick={() => setDeckIdx(idx)}
                        >
                          {deck.title}
                        </button>
                      ))}
                      <span
                        className="sk-assistant-deck-indicator"
                        style={{
                          transform: `translateX(${tabIndicator.left}px)`,
                          width: `${tabIndicator.width}px`,
                        }}
                        aria-hidden="true"
                      />
                    </div>
                    <span className="sk-assistant-deck-icon" key={activeDeck.id}>
                      {activeDeck.icon === 'care' ? (
                        <Stethoscope size={16} color="#0076a9" style={{ flexShrink: 0 }} />
                      ) : activeDeck.icon === 'alert' ? (
                        <HeartPulse size={16} color="#0076a9" style={{ flexShrink: 0 }} />
                      ) : (
                        <Sparkles size={15} color="#0076a9" style={{ flexShrink: 0 }} />
                      )}
                    </span>
                  </div>
                  <ul key={activeDeck.id} className="sk-assistant-deck-list">
                    {activeDeck.questions.map((q) => (
                      <li key={q}>
                        <button
                          type="button"
                          className="sk-assistant-deck-q"
                          disabled={loading}
                          onClick={() => void sendMessage(q)}
                        >
                          <span>{q}</span>
                          <ChevronRight size={14} className="sk-assistant-deck-q-ico" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                {hasHistory && (
                  <div className="sk-assistant-deck-nav">
                    <button
                      type="button"
                      className="sk-assistant-history-link"
                      onClick={() => {
                        setActiveSessionId(latestHistorySessionId);
                        setShowAllHistory(false);
                        setViewMode('chat');
                      }}
                    >
                      继续上次对话（共 {patient.agentMessages.length} 条）
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="sk-assistant-messages">
                {displayedMessages.length === 0 && (
                  <div className="sk-assistant-empty-hint">
                    已开启新对话，可以直接打字、说话或上传血氧仪/药盒照片。
                  </div>
                )}
                {displayedMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`sk-assistant-msg ${
                      m.role === 'user'
                        ? 'is-user'
                        : m.urgency === 'red'
                          ? 'is-assistant is-red'
                          : 'is-assistant'
                    }`}
                  >
                    {m.role === 'assistant' && m.urgency === 'red' && (
                      <div className="sk-assistant-msg-alert">
                        <AlertOctagon size={14} />
                        <span>识别到高危异常信号，已同步提醒值班医护</span>
                      </div>
                    )}

                    {m.imageUrl && (
                      <button
                        type="button"
                        className="sk-assistant-msg-img-btn"
                        onClick={() => setLightboxImage(m.imageUrl || null)}
                        title="点击放大查看图片"
                      >
                        <img src={m.imageUrl} alt={m.imageName || '问诊图片'} />
                      </button>
                    )}

                    <div className="sk-assistant-msg-text">{m.text}</div>

                    {/* 智能体工具执行回执卡 */}
                    {m.role === 'assistant' && m.actions && m.actions.length > 0 && (
                      <div className="sk-assistant-action-list">
                        {m.actions.map((act, aIdx) => (
                          <div
                            key={`${m.id}_act_${aIdx}`}
                            className={`sk-assistant-action-card is-${act.status}`}
                          >
                            <div className="sk-assistant-action-main">
                              <span className="sk-assistant-action-ico" aria-hidden="true">
                                {act.status === 'executed' ? (
                                  <CheckCircle2 size={14} />
                                ) : act.status === 'blocked' ? (
                                  <ShieldAlert size={14} />
                                ) : (
                                  <Info size={14} />
                                )}
                              </span>
                              <div className="sk-assistant-action-copy">
                                <div className="sk-assistant-action-title">{act.title}</div>
                                <div className="sk-assistant-action-detail">{act.detail}</div>
                              </div>
                            </div>
                            {act.payload && act.ctaLabel && (
                              <button
                                type="button"
                                className="sk-assistant-action-cta"
                                onClick={() => onExecuteAction(act)}
                              >
                                {act.ctaLabel}
                                <ChevronRight size={13} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {m.role === 'assistant' && (
                      <div className="sk-assistant-msg-foot">
                        {typeof m.memoryTurns === 'number' && m.memoryTurns > 0 ? (
                          <span className="sk-assistant-memory-note">
                            已衔接前 {m.memoryTurns} 轮对话
                          </span>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          className="sk-assistant-speak-btn"
                          onClick={() => speakChinese(m.text)}
                        >
                          <Volume2 size={12} />
                          朗读
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {loading && (
                  <div className="sk-assistant-msg is-assistant">
                    <div className="sk-assistant-typing" role="status" aria-live="polite">
                      <span className="sk-assistant-typing-dots" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span>正在结合档案为您处理</span>
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {/* 底部输入区：支持拍照/传图、粘贴截图、语音转文字与发送 */}
          <div className="sk-assistant-footer">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                void attachImageFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                handleAudioFileUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {mediaNotice && (
              <div className="sk-assistant-media-notice">
                <span>{mediaNotice}</span>
                {showAudioUploadFallback && (
                  <button
                    type="button"
                    className="sk-assistant-notice-link"
                    onClick={() => audioInputRef.current?.click()}
                  >
                    <Upload size={12} />
                    上传语音文件
                  </button>
                )}
              </div>
            )}

            <form
              className="sk-assistant-input-box"
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
            >
              {pendingImage && (
                <div className="sk-assistant-pending-img">
                  <img src={pendingImage.dataUrl} alt={pendingImage.name} />
                  <div className="sk-assistant-pending-meta">
                    <span className="sk-assistant-pending-name">{pendingImage.name}</span>
                    <span className="sk-assistant-pending-sub">发送后将自动识别图中数值与文字</span>
                  </div>
                  <button
                    type="button"
                    className="sk-assistant-pending-remove"
                    aria-label="移除图片"
                    onClick={() => setPendingImage(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              <textarea
                ref={textareaRef}
                className="sk-assistant-textarea"
                rows={2}
                placeholder={
                  voiceActive
                    ? `正在聆听（${voiceSeconds}s），说完点击停止按钮...`
                    : '输入问题、粘贴血氧仪/药盒截图，或让我帮您打开卡片、记打卡'
                }
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                onPaste={handleTextareaPaste}
              />

              <div className="sk-assistant-input-bar">
                <div className="sk-assistant-input-tools">
                  <button
                    type="button"
                    className={`sk-assistant-tool-btn${pendingImage ? ' is-active' : ''}`}
                    title="上传或拍摄血氧仪、药盒、化验单照片"
                    aria-label="上传图片"
                    disabled={loading}
                    onClick={() => imageInputRef.current?.click()}
                  >
                    <ImagePlus size={15} />
                  </button>
                  <button
                    type="button"
                    className={`sk-assistant-tool-btn${voiceActive ? ' is-recording' : ''}`}
                    title={voiceActive ? '停止语音输入' : '语音转文字输入'}
                    aria-label={voiceActive ? '停止语音输入' : '语音转文字'}
                    disabled={loading || voiceBusy}
                    onClick={() => void toggleVoiceInput()}
                  >
                    {voiceActive ? <Square size={12} fill="currentColor" /> : <Mic size={15} />}
                  </button>
                  <span className="sk-assistant-patient-hint">
                    {voiceActive
                      ? `录音中 ${voiceSeconds}s`
                      : voiceBusy
                        ? '正在转写...'
                        : `档案：${patient.name}`}
                  </span>
                </div>
                <button
                  type="submit"
                  className={`sk-assistant-send-btn${canSend ? ' is-ready' : ''}`}
                  aria-label="发送"
                  disabled={!canSend}
                >
                  <ArrowUp size={16} strokeWidth={2.4} />
                </button>
              </div>
            </form>
            <div className="sk-assistant-disclaimer">
              内容仅供参考，不替代医生面诊与处方调整。
            </div>
          </div>

          {/* 浮窗内轻量原图放大预览 */}
          {lightboxImage && (
            <div
              className="sk-assistant-lightbox"
              onClick={() => setLightboxImage(null)}
              role="dialog"
              aria-label="查看原图"
            >
              <img src={lightboxImage} alt="放大预览" onClick={(e) => e.stopPropagation()} />
              <button
                type="button"
                className="sk-assistant-lightbox-close"
                aria-label="关闭大图"
                onClick={() => setLightboxImage(null)}
              >
                <X size={18} />
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
