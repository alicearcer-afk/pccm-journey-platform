import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Gamepad2, Maximize2, Minimize2, Pause, Play, StepForward } from 'lucide-react';
import { AppState, PatientRecord, apiRequest } from '../api';
import {
  CharacterId,
  HotspotId,
  InteractionChoice,
  ROOM_HOTSPOTS,
} from '../b6/dayScripts';
import { buildDynamicDayScripts } from '../b6/patientDynamicScripts';
import {
  formatNowTime,
  generateNpcReply,
  loadStoredNpcMessages,
  NpcMessage,
  NpcRecipientId,
  saveStoredNpcMessages,
} from '../b6/npcMessages';
import { Stardew2DScene } from '../b6/Stardew2DScene';
import { Sims3DScene } from '../b6/Sims3DScene';

interface B6ReplaySectionProps {
  patient?: PatientRecord;
  onStateUpdated?: (next: AppState, toastMsg?: string) => void;
}

export const B6ReplaySection: React.FC<B6ReplaySectionProps> = ({ patient, onStateUpdated }) => {
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [isStageFullscreen, setIsStageFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dayIndex, setDayIndex] = useState(3);
  const [beatIndex, setBeatIndex] = useState(2);
  const [isAutoPlay, setIsAutoPlay] = useState(false);
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId | null>(null);
  const [customDialogue, setCustomDialogue] = useState<{
    speaker: CharacterId;
    text: string;
    thought: string;
  } | null>(null);
  const [emotePulse, setEmotePulse] = useState<{
    id: number;
    kind: InteractionChoice['emote'];
    target: HotspotId;
  } | null>(null);
  const [npcMessages, setNpcMessages] = useState<NpcMessage[]>(() => loadStoredNpcMessages());

  const { days: dayScripts, characters, isDynamicGenerated, appendedDaysCount } = useMemo(
    () => buildDynamicDayScripts(patient),
    [patient]
  );

  const patientNick = patient?.nickname || '老陈';

  // 切换患者时重置天数索引到合理范围；若给老陈新上传了第 8 天，也支持直接点选进入
  const prevPatientIdRef = React.useRef<string | undefined>(patient?.id);
  useEffect(() => {
    if (prevPatientIdRef.current !== patient?.id) {
      prevPatientIdRef.current = patient?.id;
      const defaultIdx = patient?.id === 'D40826' ? Math.min(3, dayScripts.length - 1) : Math.max(0, dayScripts.length - 1);
      setDayIndex(defaultIdx);
      setBeatIndex(0);
      setSelectedHotspot(null);
      setCustomDialogue(null);
    } else if (dayIndex >= dayScripts.length) {
      setDayIndex(Math.max(0, dayScripts.length - 1));
      setBeatIndex(0);
    }
  }, [patient?.id, dayScripts.length, dayIndex]);

  const safeDayIndex = Math.min(dayIndex, Math.max(0, dayScripts.length - 1));
  const dayScript = dayScripts[safeDayIndex] ?? dayScripts[0];
  const activeBeat = dayScript.beats[beatIndex] ?? dayScript.beats[0];

  const activeDialogue = useMemo(() => {
    if (customDialogue) return customDialogue;
    return {
      speaker: activeBeat.actor,
      text: activeBeat.dialogue,
      thought: activeBeat.patientThought,
    };
  }, [customDialogue, activeBeat]);

  const selectDay = (idx: number) => {
    setDayIndex(idx);
    setBeatIndex(0);
    setSelectedHotspot(null);
    setCustomDialogue(null);
    setIsAutoPlay(false);
  };

  const selectBeat = useCallback((idx: number) => {
    setBeatIndex(idx);
    setCustomDialogue(null);
    const b = dayScripts[safeDayIndex]?.beats[idx];
    if (b) setSelectedHotspot(b.focusTarget);
  }, [dayScripts, safeDayIndex]);

  const handleNextBeat = useCallback(() => {
    if (beatIndex < dayScript.beats.length - 1) {
      selectBeat(beatIndex + 1);
    } else if (safeDayIndex < dayScripts.length - 1) {
      selectDay(safeDayIndex + 1);
    } else {
      setIsAutoPlay(false);
    }
  }, [beatIndex, safeDayIndex, dayScript.beats.length, dayScripts.length, selectBeat]);

  useEffect(() => {
    if (!isAutoPlay || viewMode !== '2d') return;
    const t = window.setInterval(handleNextBeat, 5200);
    return () => window.clearInterval(t);
  }, [isAutoPlay, viewMode, handleNextBeat]);

  useEffect(() => {
    if (!isStageFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsStageFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isStageFullscreen]);

  const toggleStageFullscreen = () => {
    setIsStageFullscreen((prev) => !prev);
  };

  const handleSendNpcMessage = useCallback(
    (targetNpc: NpcRecipientId, content: string, sourceMode: '2d' | '3d'): NpcMessage => {
      const { replyText, emote } = generateNpcReply(targetNpc, content, dayScript.day, patientNick);
      const entry: NpcMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        targetNpc,
        day: dayScript.day,
        dateLabel: dayScript.dateLabel,
        content,
        replyText,
        replyEmote: emote,
        createdAt: formatNowTime(),
        sourceMode,
      };
      setNpcMessages((prev) => {
        const next = [entry, ...prev];
        saveStoredNpcMessages(next);
        return next;
      });
      // 同步写入四方共创平台后端的「医患亲属暖心留言墙」，实现 2D/3D 病房与患者/亲属端互通
      if (patient) {
        const recipientLabel =
          targetNpc === 'nurse'
            ? `责任护士（${patient.assignedNurseName}）`
            : characters[targetNpc].name;
        void apiRequest<{ ok: boolean; state: AppState }>('/api/patient-family/submit', {
          method: 'POST',
          body: {
            patientId: patient.id,
            submittedByType: 'patient',
            submittedByName: patient.nickname,
            relation: '本人',
            isPostDischarge: false,
            moodScore: dayScript.moodScore,
            blessingKind: 'text',
            blessingText: `【致 ${recipientLabel}】${content}`,
            blessingSticker: '/assets/sticker_kite.jpg',
          },
        })
          .then((res) => {
            if (res.state && onStateUpdated) {
              onStateUpdated(res.state);
            }
          })
          .catch(() => {
            // 后端暂不可达时仍保留本地即时回复与本地存储，不阻断体验
          });
      }
      if (sourceMode === '2d') {
        const shortName =
          targetNpc === 'nurse' ? '责任护士' : characters[targetNpc].name.replace(/（.*）/, '');
        setCustomDialogue({
          speaker: targetNpc,
          text: replyText,
          thought: `我给${shortName}留了言：“${content}”`,
        });
        setEmotePulse({
          id: Date.now(),
          kind: emote,
          target: targetNpc,
        });
      }
      return entry;
    },
    [characters, dayScript.dateLabel, dayScript.day, dayScript.moodScore, onStateUpdated, patient, patientNick]
  );

  const handleWakeUp2D = useCallback(() => {
    // 若当前停留在晚间入睡时段，醒来时自动切回白天亮堂时段并给出温暖提示
    if (activeBeat.timeOfDay === 'evening') {
      const daytimeIdx = dayScript.beats.findIndex((b) => b.timeOfDay !== 'evening');
      if (daytimeIdx >= 0) {
        setBeatIndex(daytimeIdx);
      }
    }
    setCustomDialogue({
      speaker: 'chen',
      text: '睡了一小觉精神头足多了！拉开窗光、开亮病房灯，起来活动活动身子，顺便跟大家打声招呼！',
      thought: '醒来以后整间病房都亮亮堂堂的，心里也跟着舒敞起来。',
    });
    setEmotePulse({
      id: Date.now(),
      kind: 'sparkle',
      target: 'bed',
    });
  }, [activeBeat.timeOfDay, dayScript.beats]);

  const handleSelectHotspot = useCallback(
    (id: HotspotId) => {
      setSelectedHotspot(id);
      if (id === 'grandson') {
        setCustomDialogue({
          speaker: 'grandson',
          text:
            dayScript.day === 4
              ? '外公看墙上！我画了大大的燕子风筝贴在你床边，等你好了咱们一起去公园放风筝！'
              : '外公你终于转出监护室啦！我天天乖乖听妈妈的话，就等你回家带我去放风筝！',
          thought: '看着 8 岁小宝挥着小手笑眯眯的样子，心里像晒了太阳一样暖融融的。',
        });
        setEmotePulse({ id: Date.now(), kind: 'heart', target: 'grandson' });
        return;
      }
      const matchedIdx = dayScript.beats.findIndex((b) => b.actor === id || b.focusTarget === id);
      if (matchedIdx >= 0) {
        const b = dayScript.beats[matchedIdx];
        setBeatIndex(matchedIdx);
        setCustomDialogue(null);
        setEmotePulse({
          id: Date.now(),
          kind: b.category === 'family' ? 'heart' : b.category === 'psychological' ? 'sparkle' : 'breath',
          target: id,
        });
        return;
      }
      const meta = ROOM_HOTSPOTS[id];
      const speaker: CharacterId =
        id === 'doctor' || id === 'nurse' || id === 'wife' || id === 'daughter'
          ? id
          : activeBeat.actor;
      setCustomDialogue({
        speaker,
        text: `【互动观察 — ${meta.name}】${meta.detailText}`,
        thought: `老陈目光停留在${meta.name}上（${meta.shortDesc}）。`,
      });
      setEmotePulse({
        id: Date.now(),
        kind: meta.category === 'family' ? 'heart' : meta.category === 'psychological' ? 'sparkle' : 'breath',
        target: id,
      });
    },
    [activeBeat.actor, dayScript.beats, dayScript.day]
  );

  return (
    <section className="sk-band-sand no-print">
      <div className="sk-container">
        <div className="sk-section-header">
          <div>
            <h2 className="sk-section-title">数字孪生沉浸式病房体验</h2>
            <p className="sk-section-sub">
              {viewMode === '3d'
                ? `以${patientNick}的第一人称视角环顾病房、自由走动，点击或走近医护与亲属直接面对面交谈`
                : `已联动当前患者（${patient?.name ?? '陈建国'}）每日旅程与护理日志，按住院天数体验 2D 与 3D 病房互动`}
            </p>
            {isDynamicGenerated && (
              <div
                style={{
                  marginTop: 6,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: '#eaf7f2',
                  border: '1px solid #bce2d4',
                  color: '#166a54',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {patient?.id === 'D40826'
                  ? `已实时追加 ${appendedDaysCount} 天新上传护理日志进入数字孪生（共 ${dayScripts.length} 天）`
                  : `已根据「${patient?.name}」的病历与护理日志实时生成 ${dayScripts.length} 天数字孪生病房`}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'inline-flex', background: '#ffffff', padding: 3, borderRadius: 10, border: '1px solid #dfdbd5', gap: 3 }}>
              <button
                type="button"
                onClick={() => setViewMode('2d')}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '7px 14px',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: viewMode === '2d' ? '#9C5620' : 'transparent',
                  color: viewMode === '2d' ? '#fff7e6' : '#4a5a6a',
                }}
              >
                <Gamepad2 size={15} />
                2D
              </button>
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '7px 14px',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: viewMode === '3d' ? '#1E876C' : 'transparent',
                  color: viewMode === '3d' ? '#ffffff' : '#4a5a6a',
                }}
              >
                <Box size={15} />
                3D
              </button>
            </div>
            {viewMode === '2d' && (
              <>
                <button type="button" className="sk-btn-ghost" onClick={() => setIsAutoPlay((v) => !v)}>
                  {isAutoPlay ? <Pause size={14} /> : <Play size={14} />}
                  {isAutoPlay ? '暂停回放' : '自动播放'}
                </button>
                <button type="button" className="sk-btn-ghost" onClick={handleNextBeat}>
                  <StepForward size={14} />
                  下一时段
                </button>
              </>
            )}
            <button
              type="button"
              className="sk-btn-ghost"
              onClick={toggleStageFullscreen}
              title={isStageFullscreen ? '退出全屏病房体验' : '全屏沉浸体验（手机横屏效果更佳）'}
            >
              {isStageFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {isStageFullscreen ? '退出全屏' : '全屏体验'}
            </button>
          </div>
        </div>

        {/* 按住院天数动态生成的选择横条 */}
        <div className="b6-day-strip" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 12 }}>
          {dayScripts.map((d, idx) => (
            <button
              key={`${patient?.id ?? 'demo'}-${d.day}-${d.dateLabel}`}
              type="button"
              onClick={() => selectDay(idx)}
              style={{
                flexShrink: 0,
                padding: '8px 14px',
                borderRadius: 14,
                border: idx === safeDayIndex ? '2px solid #0278C7' : '1px solid #dfdbd5',
                background: idx === safeDayIndex ? '#eef7fd' : '#ffffff',
                textAlign: 'left',
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: idx === safeDayIndex ? '#0278C7' : '#222' }}>
                {d.dateLabel} {d.shortTitle}
              </div>
              <div className="num-tabular" style={{ fontSize: 11.5, color: '#676767' }}>
                SpO2 {d.spo2}% ／ {d.moodLabel}
              </div>
            </button>
          ))}
        </div>

        {/* 100% 全宽沉浸式舞台（支持手机横屏全屏沉浸体验） */}
        <div
          ref={stageRef}
          className={`b6-stage-frame ${isStageFullscreen ? 'b6-stage-frame--fullscreen' : ''}`}
          style={{
            background: viewMode === '3d' ? '#E2EAF2' : '#16111A',
          }}
        >
          {isStageFullscreen && (
            <button
              type="button"
              className="b6-fullscreen-exit"
              onClick={() => setIsStageFullscreen(false)}
              aria-label="退出全屏体验"
            >
              <Minimize2 size={15} />
              <span>退出全屏</span>
            </button>
          )}
          {viewMode === '2d' ? (
            <Stardew2DScene
              dayScript={dayScript}
              activeBeat={activeBeat}
              activeDialogue={activeDialogue}
              selectedHotspot={selectedHotspot}
              emotePulse={emotePulse}
              npcMessages={npcMessages}
              characters={characters}
              patientNickname={patientNick}
              onSelectHotspot={handleSelectHotspot}
              onNextBeat={handleNextBeat}
              onSendMessage={(npc, content) => handleSendNpcMessage(npc, content, '2d')}
              onWakeUp={handleWakeUp2D}
            />
          ) : (
            <Sims3DScene
              dayScript={dayScript}
              activeBeat={activeBeat}
              npcMessages={npcMessages}
              characters={characters}
              patientNickname={patientNick}
              onBeatChange={(idx) => setBeatIndex(idx)}
              onSendMessage={(npc, content) => handleSendNpcMessage(npc, content, '3d')}
            />
          )}
        </div>
      </div>
    </section>
  );
};
