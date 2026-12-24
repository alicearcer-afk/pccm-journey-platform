import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Clock, Gamepad2, Maximize2, Minimize2, Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { AppState, PatientRecord, apiRequest } from '../api';
import {
  CharacterId,
  HotspotId,
  InteractionChoice,
  ROOM_HOTSPOTS,
  TimeOfDay,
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

const TOD_LABELS: Record<TimeOfDay, string> = {
  morning: '上午',
  noon: '中午',
  afternoon: '下午',
  evening: '晚间',
};

export const B6ReplaySection: React.FC<B6ReplaySectionProps> = ({ patient, onStateUpdated }) => {
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [isStageFullscreen, setIsStageFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dayIndex, setDayIndex] = useState(3);
  const [beatIndex, setBeatIndex] = useState(0);
  const [isAutoPlay, setIsAutoPlay] = useState(false);
  const [dayDemoCompleted, setDayDemoCompleted] = useState(false);
  const [directorNonce, setDirectorNonce] = useState(0);
  const [beatProgressPct, setBeatProgressPct] = useState(0);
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

  const selectDay = useCallback((idx: number, autoStart = false) => {
    setDayIndex(idx);
    setBeatIndex(0);
    setSelectedHotspot(null);
    setCustomDialogue(null);
    setDayDemoCompleted(false);
    setBeatProgressPct(0);
    setIsAutoPlay(autoStart);
    if (autoStart) {
      setDirectorNonce((n) => n + 1);
    }
  }, []);

  const selectBeat = useCallback((idx: number, triggerDirector = true) => {
    setBeatIndex(idx);
    setCustomDialogue(null);
    setDayDemoCompleted(false);
    setBeatProgressPct(0);
    const b = dayScripts[safeDayIndex]?.beats[idx];
    if (b) setSelectedHotspot(b.focusTarget);
    if (triggerDirector) {
      setDirectorNonce((n) => n + 1);
    }
  }, [dayScripts, safeDayIndex]);

  const pauseAutoPlay = useCallback(() => {
    setIsAutoPlay(false);
  }, []);

  const toggleAutoPlayDay = useCallback(() => {
    setIsAutoPlay((prev) => {
      if (prev) {
        return false;
      }
      // 开启「演示这一天」：若已在当天最后一段或演示完毕，则自动从上午第一时段重头完整演示
      const shouldRestart = dayDemoCompleted || beatIndex >= dayScript.beats.length - 1;
      const startIdx = shouldRestart ? 0 : beatIndex;
      setDayDemoCompleted(false);
      setBeatProgressPct(0);
      setBeatIndex(startIdx);
      setCustomDialogue(null);
      const b = dayScript.beats[startIdx];
      if (b) setSelectedHotspot(b.focusTarget);
      setDirectorNonce((n) => n + 1);
      return true;
    });
  }, [beatIndex, dayDemoCompleted, dayScript.beats]);

  const handleNextBeat = useCallback(() => {
    if (beatIndex < dayScript.beats.length - 1) {
      selectBeat(beatIndex + 1, true);
    } else if (isAutoPlay) {
      // 自动演示完整跑完这一天的全部时段后，优雅停在本天终点并提示可重播或进入下一天
      setIsAutoPlay(false);
      setDayDemoCompleted(true);
      setBeatProgressPct(100);
    } else if (safeDayIndex < dayScripts.length - 1) {
      selectDay(safeDayIndex + 1, false);
    } else {
      selectBeat(0, true);
    }
  }, [beatIndex, dayScript.beats.length, dayScripts.length, isAutoPlay, safeDayIndex, selectBeat, selectDay]);

  // 2D 与 3D 统一自动播放节奏引擎（按当段台词字数动态给足 5.8s - 8.6s 舒适阅读与运镜时间）
  useEffect(() => {
    if (!isAutoPlay) {
      return;
    }
    const durationMs = Math.max(5800, Math.min(8600, 3400 + activeBeat.dialogue.length * 75));
    const startedAt = performance.now();
    setBeatProgressPct(0);

    const progTimer = window.setInterval(() => {
      const pct = Math.min(100, ((performance.now() - startedAt) / durationMs) * 100);
      setBeatProgressPct(pct);
    }, 80);

    const nextTimer = window.setTimeout(() => {
      handleNextBeat();
    }, durationMs);

    return () => {
      window.clearInterval(progTimer);
      window.clearTimeout(nextTimer);
    };
  }, [isAutoPlay, safeDayIndex, beatIndex, viewMode, activeBeat.dialogue.length, handleNextBeat]);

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
            <div style={{ display: 'inline-flex', background: '#ffffff', padding: 3, borderRadius: 10, border: '1px solid #d8e4ee', gap: 3 }}>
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
            <button
              type="button"
              className="sk-btn-ghost"
              onClick={toggleAutoPlayDay}
              style={
                isAutoPlay
                  ? {
                      background: viewMode === '3d' ? '#1E876C' : '#9C5620',
                      color: '#ffffff',
                      borderColor: 'transparent',
                    }
                  : undefined
              }
            >
              {isAutoPlay ? <Pause size={14} /> : <Play size={14} />}
              {isAutoPlay
                ? `暂停演示 (${beatIndex + 1}/${dayScript.beats.length})`
                : '自动播放这一天'}
            </button>
            <button type="button" className="sk-btn-ghost" onClick={handleNextBeat}>
              <StepForward size={14} />
              下一时段
            </button>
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
        <div className="b6-day-strip" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 10 }}>
          {dayScripts.map((d, idx) => (
            <button
              key={`${patient?.id ?? 'demo'}-${d.day}-${d.dateLabel}`}
              type="button"
              onClick={() => selectDay(idx, false)}
              style={{
                flexShrink: 0,
                padding: '8px 14px',
                borderRadius: 14,
                border: idx === safeDayIndex ? '2px solid #0278C7' : '1px solid #d8e4ee',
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

        {/* 当日时段演示进度条（2D 与 3D 通用，支持点击任意时段跳转或一键看完整天演示） */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 14,
            background: '#ffffff',
            border: '1px solid #dce6f0',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              fontWeight: 700,
              color: isAutoPlay ? (viewMode === '3d' ? '#1E876C' : '#9C5620') : '#4b6178',
              flexShrink: 0,
            }}
          >
            <Clock size={13} />
            {isAutoPlay ? '正在演示当日进程' : `${dayScript.dateLabel} 当日时段`}
          </span>
          <div style={{ display: 'flex', gap: 6, flex: 1, overflowX: 'auto', alignItems: 'center' }}>
            {dayScript.beats.map((b, idx) => {
              const isCur = idx === beatIndex;
              const isPast = idx < beatIndex;
              const accent = viewMode === '3d' ? '#1E876C' : '#9C5620';
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    selectBeat(idx, true);
                  }}
                  style={{
                    position: 'relative',
                    overflow: 'hidden',
                    flexShrink: 0,
                    padding: '5px 11px',
                    borderRadius: 999,
                    border: isCur ? `1.5px solid ${accent}` : '1px solid #dce6f0',
                    background: isCur ? (viewMode === '3d' ? '#eaf7f2' : '#fdf4e7') : isPast ? '#f4f8fb' : '#ffffff',
                    color: isCur ? accent : '#395168',
                    fontSize: 12,
                    fontWeight: isCur ? 700 : 500,
                    cursor: 'pointer',
                  }}
                >
                  {isCur && isAutoPlay && (
                    <span
                      style={{
                        position: 'absolute',
                        left: 0,
                        bottom: 0,
                        height: 3,
                        width: `${beatProgressPct}%`,
                        background: accent,
                        transition: 'width 0.1s linear',
                      }}
                    />
                  )}
                  <span className="num-tabular" style={{ marginRight: 5, opacity: 0.85 }}>
                    {TOD_LABELS[b.timeOfDay]} {b.time}
                  </span>
                  <span>{b.title}</span>
                </button>
              );
            })}
          </div>
          {dayDemoCompleted && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#166a54' }}>本日演示完成</span>
              <button
                type="button"
                className="sk-btn-ghost"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => selectDay(safeDayIndex, true)}
              >
                <RotateCcw size={12} />
                重播本日
              </button>
              {safeDayIndex < dayScripts.length - 1 && (
                <button
                  type="button"
                  className="sk-btn-ghost"
                  style={{ padding: '4px 10px', fontSize: 12, background: '#0278C7', color: '#fff', borderColor: '#0278C7' }}
                  onClick={() => selectDay(safeDayIndex + 1, true)}
                >
                  <Play size={12} />
                  继续演示下一天
                </button>
              )}
            </div>
          )}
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
              isAutoPlay={isAutoPlay}
              directorNonce={directorNonce}
              onPauseAutoPlay={pauseAutoPlay}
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
              isAutoPlay={isAutoPlay}
              directorNonce={directorNonce}
              onPauseAutoPlay={pauseAutoPlay}
              onBeatChange={(idx) => setBeatIndex(idx)}
              onSendMessage={(npc, content) => handleSendNpcMessage(npc, content, '3d')}
            />
          )}
        </div>
      </div>
    </section>
  );
};
