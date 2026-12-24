import React, { useEffect, useRef, useState } from 'react';
import { AlertOctagon, Bot, Send, ShieldCheck, Volume2, X } from 'lucide-react';
import { AppState, PatientRecord, PortalRole, apiRequest, speakChinese } from '../api';

interface MedicalAgentDrawerProps {
  open: boolean;
  role: PortalRole;
  patient: PatientRecord;
  senderName: string;
  geminiKey: string;
  onClose: () => void;
  onStateUpdated: (next: AppState, toastMsg?: string) => void;
  onTriggerAlertModal: (payload: { title: string; guidance: string; signals: string[] }) => void;
}

export const MedicalAgentDrawer: React.FC<MedicalAgentDrawerProps> = ({
  open,
  role,
  patient,
  senderName,
  geminiKey,
  onClose,
  onStateUpdated,
  onTriggerAlertModal,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, patient.agentMessages.length]);

  if (!open) return null;

  const quickQuestions = [
    '今天觉得有点憋气，能把制氧机流量调到 4 升吗？',
    '含激素吸入药用完嘴里发苦，需要漱口吗？',
    '缩唇呼吸和居家慢走应该怎么练？',
    '老陈下午一直嗜睡叫不太醒，指氧 85% 怎么办？',
  ];

  const sendMessage = async (msgText?: string) => {
    const text = (msgText ?? input).trim();
    if (!text || loading) return;
    setLoading(true);
    setInput('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        urgency: 'red' | 'yellow' | 'green';
        reply: { text: string; signals?: string[] };
        triggeredAlert?: { title: string; patientGuidance: string; detectedSignals: string[] } | null;
        state: AppState;
      }>('/api/agent/chat', {
        method: 'POST',
        body: {
          patientId: patient.id,
          senderRole: role === 'family' ? 'family' : 'patient',
          senderName,
          message: text,
        },
        geminiKey,
      });
      onStateUpdated(
        res.state,
        res.urgency === 'red'
          ? 'AI 问诊识别到高危信号！已同步触发医院后台红线警报'
          : undefined
      );
      if (res.triggeredAlert && res.urgency === 'red') {
        onTriggerAlertModal({
          title: res.triggeredAlert.title,
          guidance: res.triggeredAlert.patientGuidance,
          signals: res.triggeredAlert.detectedSignals,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sk-drawer-backdrop no-print" onClick={onClose}>
      <div className="sk-drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            padding: '16px 20px',
            background: '#0278C7',
            color: '#fff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(255,255,255,0.18)', display: 'grid', placeItems: 'center' }}>
              <Bot size={20} />
            </div>
            <div>
              <strong style={{ fontSize: 16 }}>呼吸守护医疗 AI 智能体</strong>
              <div style={{ fontSize: 12, opacity: 0.9 }}>
                直连 {patient.name} 个人健康档案库（实时异常监测与答疑）
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭智能体抽屉"
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              border: 'none',
              background: 'rgba(255,255,255,0.2)',
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* 患者个人数据库上下文摘要条 */}
        <div style={{ padding: '10px 16px', background: '#f6f2ea', borderBottom: '1px solid #dfdbd5', fontSize: 12, color: '#455565' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
            <ShieldCheck size={14} color="#1E876C" />
            <strong>已调用个人档案：</strong>
            {patient.diagnoses[0]} ／ 过敏史：{patient.allergies}
          </div>
          <div>
            安全护栏：对话中若识别到指氧低于 88%、嗜睡叫不醒、口唇发紫等红线症状，将自动双端报警并通知医院后台。
          </div>
        </div>

        {/* 聊天消息流 */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12, background: '#fdfbf7' }}>
          {patient.agentMessages.map((m) => (
            <div
              key={m.id}
              style={{
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '88%',
                background:
                  m.role === 'user'
                    ? '#0278C7'
                    : m.urgency === 'red'
                      ? '#fff2ee'
                      : m.urgency === 'yellow'
                        ? '#fff9eb'
                        : '#ffffff',
                color: m.role === 'user' ? '#ffffff' : '#222222',
                border:
                  m.role === 'user'
                    ? 'none'
                    : `1.5px solid ${m.urgency === 'red' ? '#de4e31' : m.urgency === 'yellow' ? '#e8b85a' : '#e4ddd0'}`,
                borderRadius: 16,
                padding: '10px 14px',
                fontSize: 13.5,
                lineHeight: 1.6,
              }}
            >
              {m.role === 'assistant' && m.urgency === 'red' && (
                <div style={{ color: '#DE4E31', fontWeight: 700, fontSize: 12.5, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <AlertOctagon size={14} />
                  触发红线紧急警报（已同步医院后台）
                </div>
              )}
              <div style={{ whiteSpace: 'pre-line' }}>{m.text}</div>
              {m.role === 'assistant' && (
                <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 11, color: '#6b7b8c' }}>
                  <span>{m.disclaimer ?? 'AI 照护参考，不替代医生面诊与处方调整'}</span>
                  <button
                    type="button"
                    onClick={() => speakChinese(m.text)}
                    style={{
                      border: '1px solid #d5e2ec',
                      background: '#f5fbff',
                      color: '#0278C7',
                      borderRadius: 999,
                      padding: '2px 8px',
                      fontSize: 11,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                    }}
                  >
                    <Volume2 size={12} />
                    朗读
                  </button>
                </div>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* 适老快捷问题 + 输入框 */}
        <div style={{ padding: '12px 16px 16px', background: '#ffffff', borderTop: '1px solid #dfdbd5' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {quickQuestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => sendMessage(q)}
                style={{
                  border: '1px solid #d7e3ec',
                  background: '#f5fbff',
                  color: '#0263a6',
                  borderRadius: 999,
                  padding: '5px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  textAlign: 'left',
                }}
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            style={{ display: 'flex', gap: 8 }}
          >
            <input
              className="sk-input"
              placeholder="输入想问的问题或今日不适症状..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="sk-btn-primary" style={{ padding: '0 18px', flexShrink: 0 }} disabled={loading || !input.trim()}>
              <Send size={16} />
              {loading ? '分析中' : '发送'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
