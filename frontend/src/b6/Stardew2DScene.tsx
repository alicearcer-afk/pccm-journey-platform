import React, { useEffect, useRef, useState } from 'react';
import { MessageSquareHeart, Send, StepForward, X } from 'lucide-react';
import {
  CHARACTERS,
  CharacterId,
  CharacterMeta,
  DayScript,
  HotspotId,
  ROOM_HOTSPOTS,
  StoryBeat,
} from './dayScripts';
import {
  NpcMessage,
  NpcRecipientId,
  resolveNpcRecipient,
} from './npcMessages';

interface ActiveEmote {
  kind: 'heart' | 'thumb' | 'music' | 'sparkle' | 'breath';
  until: number;
}

interface Stardew2DSceneProps {
  dayScript: DayScript;
  activeBeat: StoryBeat;
  activeDialogue: {
    speaker: CharacterId;
    text: string;
    thought: string;
  };
  selectedHotspot: HotspotId | null;
  emotePulse: { id: number; kind: ActiveEmote['kind']; target: HotspotId } | null;
  npcMessages: NpcMessage[];
  characters?: Record<CharacterId, CharacterMeta>;
  patientNickname?: string;
  isAutoPlay?: boolean;
  directorNonce?: number;
  onPauseAutoPlay?: () => void;
  onSelectHotspot: (id: HotspotId) => void;
  onNextBeat: () => void;
  onSendMessage: (targetNpc: NpcRecipientId, content: string) => NpcMessage;
  onWakeUp: () => void;
}

// 16:9 高清像素画布坐标系（精确匹配 Nano Banana 3 16:9 室内场景）
const VW = 960;
const VH = 540;

// 第 7 天普通 12 床底图（448x272）采用精确 2x 整数放大居中绘制，零畸变
const WARD_SCALE = 2;
const WARD_OX = 32; // (960 - 448*2) / 2
const WARD_OY = -2; // (540 - 272*2) / 2

// 角色统一缩放基准：成人立绘约 345px -> 画布上约 96px，自然贴合星露谷室内比例
const CHAR_SCALE = 96 / 345;

interface HitRect {
  id: HotspotId;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

interface LoadedAssets {
  icu: HTMLImageElement | null;
  ward12: HTMLImageElement | null;
  props: HTMLImageElement | null;
  kiteArt: HTMLImageElement | null;
  chars: Partial<Record<CharacterId, HTMLImageElement>>;
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawEmoteBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  kind: ActiveEmote['kind'],
  frame: number
) {
  const s = 2;
  const floatY = Math.round(Math.sin(frame * 0.14) * 3.5);
  const bx = Math.round(cx - 10 * s);
  const by = Math.round(cy - 19 * s + floatY);

  // 星露谷圆角像素表情气泡
  px(ctx, bx + 1 * s, by, 18 * s, 14 * s, '#3B2219');
  px(ctx, bx, by + 1 * s, 20 * s, 12 * s, '#3B2219');
  px(ctx, bx + 1 * s, by + 1 * s, 18 * s, 12 * s, '#FFFDF7');
  px(ctx, bx + 2 * s, by + 1 * s, 16 * s, 1 * s, '#FFFFFF');
  px(ctx, bx + 2 * s, by + 12 * s, 16 * s, 1 * s, '#E9DEC8');
  // 气泡尾巴
  px(ctx, bx + 8 * s, by + 13 * s, 4 * s, 3 * s, '#FFFDF7');
  px(ctx, bx + 7 * s, by + 14 * s, 1 * s, 2 * s, '#3B2219');
  px(ctx, bx + 12 * s, by + 14 * s, 1 * s, 2 * s, '#3B2219');
  px(ctx, bx + 8 * s, by + 16 * s, 4 * s, 1 * s, '#3B2219');

  if (kind === 'heart') {
    px(ctx, bx + 5 * s, by + 4 * s, 4 * s, 3 * s, '#E14B5A');
    px(ctx, bx + 11 * s, by + 4 * s, 4 * s, 3 * s, '#E14B5A');
    px(ctx, bx + 6 * s, by + 6 * s, 8 * s, 3 * s, '#E14B5A');
    px(ctx, bx + 7 * s, by + 9 * s, 6 * s, 2 * s, '#E14B5A');
    px(ctx, bx + 9 * s, by + 11 * s, 2 * s, 1 * s, '#E14B5A');
    px(ctx, bx + 6 * s, by + 4 * s, 1 * s, 1 * s, '#FF9EA8');
  } else if (kind === 'thumb') {
    px(ctx, bx + 8 * s, by + 3 * s, 3 * s, 5 * s, '#F2AE4B');
    px(ctx, bx + 6 * s, by + 6 * s, 8 * s, 5 * s, '#F2AE4B');
    px(ctx, bx + 4 * s, by + 7 * s, 2 * s, 4 * s, '#2C6A98');
  } else if (kind === 'music') {
    px(ctx, bx + 7 * s, by + 4 * s, 7 * s, 2 * s, '#3078D1');
    px(ctx, bx + 7 * s, by + 5 * s, 2 * s, 5 * s, '#3078D1');
    px(ctx, bx + 12 * s, by + 5 * s, 2 * s, 5 * s, '#3078D1');
    px(ctx, bx + 5 * s, by + 9 * s, 3 * s, 2 * s, '#3078D1');
    px(ctx, bx + 10 * s, by + 9 * s, 3 * s, 2 * s, '#3078D1');
  } else if (kind === 'breath') {
    px(ctx, bx + 4 * s, by + 5 * s, 9 * s, 2 * s, '#2EA396');
    px(ctx, bx + 6 * s, by + 8 * s, 10 * s, 2 * s, '#5CC7BC');
  } else {
    px(ctx, bx + 9 * s, by + 3 * s, 2 * s, 8 * s, '#EAB308');
    px(ctx, bx + 6 * s, by + 6 * s, 8 * s, 2 * s, '#EAB308');
    px(ctx, bx + 9 * s, by + 6 * s, 2 * s, 2 * s, '#FEF08A');
  }
}

function drawNbCharacter(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLImageElement,
  footX: number,
  footY: number,
  options: {
    flipX?: boolean;
    walking?: boolean;
    waving?: boolean;
    frame: number;
    phase?: number;
    scaleMul?: number;
  }
) {
  const { flipX = false, walking = false, waving = false, frame, phase = 0, scaleMul = 1 } = options;
  const dw = Math.round(sprite.naturalWidth * CHAR_SCALE * scaleMul);
  const dh = Math.round(sprite.naturalHeight * CHAR_SCALE * scaleMul);

  // 角色动态：行走弹跳摇摆 / 挥手打招呼轻跳 / 静止柔和呼吸
  let bobY = 0;
  let tiltRad = 0;
  if (walking) {
    bobY = -Math.abs(Math.sin(frame * 0.23)) * 5.0;
    tiltRad = Math.sin(frame * 0.23) * 0.048;
  } else if (waving) {
    bobY = -Math.abs(Math.sin(frame * 0.14 + phase)) * 3.4;
    tiltRad = Math.sin(frame * 0.14 + phase) * 0.04;
  } else {
    bobY = Math.sin(frame * 0.065 + phase) * 0.9;
  }

  // 柔和脚底投影，稳固贴合地面瓷砖/木地板
  ctx.save();
  ctx.fillStyle = 'rgba(34, 22, 16, 0.26)';
  ctx.beginPath();
  ctx.ellipse(
    Math.round(footX),
    Math.round(footY - 2),
    Math.round(dw * 0.36),
    Math.round(dw * 0.13),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  ctx.translate(Math.round(footX), Math.round(footY + bobY));
  if (tiltRad !== 0) ctx.rotate(tiltRad);
  if (flipX) ctx.scale(-1, 1);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sprite, -dw / 2, -dh, dw, dh);
  ctx.restore();

  return { w: dw, h: dh };
}

export const Stardew2DScene: React.FC<Stardew2DSceneProps> = ({
  dayScript,
  activeBeat,
  activeDialogue,
  selectedHotspot,
  emotePulse,
  npcMessages,
  characters,
  patientNickname = '老陈',
  isAutoPlay = false,
  directorNonce = 0,
  onPauseAutoPlay,
  onSelectHotspot,
  onNextBeat,
  onSendMessage,
  onWakeUp,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitRectsRef = useRef<HitRect[]>([]);
  const assetsRef = useRef<LoadedAssets>({
    icu: null,
    ward12: null,
    props: null,
    kiteArt: null,
    chars: {},
  });
  const [assetsReady, setAssetsReady] = useState(false);
  const [hoveredHotspot, setHoveredHotspot] = useState<HotspotId | null>(null);
  const [typedLen, setTypedLen] = useState(0);
  const [chatOpen, setChatOpen] = useState(true);
  const chatOpenRef = useRef(true);
  chatOpenRef.current = chatOpen;
  const [isLeavingMsg, setIsLeavingMsg] = useState(false);
  const [draftMsg, setDraftMsg] = useState('');

  const closeChat = () => {
    chatOpenRef.current = false;
    setChatOpen(false);
    setIsLeavingMsg(false);
    setDraftMsg('');
  };
  const closeChatRef = useRef(closeChat);
  closeChatRef.current = closeChat;

  // 可操控角色状态（全 7 天统一操控患者老陈；责任护士作为病房照护 NPC 独立站位）
  const playerPosRef = useRef({
    x: 342,
    y: 396,
    tx: 342,
    ty: 396,
    walking: false,
    flipX: false,
  });
  // 是否处于卧床休养态（默认站立可立刻操控老陈走动，点击病床可切换卧床休养，按 WASD/点地板自动下床并提亮画面）
  const chenInBedRef = useRef(false);
  const [chenInBed, setChenInBed] = useState(false);
  // 画面休养暗度（0 = 完全清醒明亮，>0 = 卧床柔和休养暗调）与醒来提亮暖光脉冲
  const restDimRef = useRef(0);
  const wakeGlowRef = useRef(0);
  const onWakeUpRef = useRef(onWakeUp);
  onWakeUpRef.current = onWakeUp;
  const onPauseAutoPlayRef = useRef(onPauseAutoPlay);
  onPauseAutoPlayRef.current = onPauseAutoPlay;
  const npcMessagesRef = useRef(npcMessages);
  npcMessagesRef.current = npcMessages;
  const keysRef = useRef<Record<string, boolean>>({});
  const activeEmoteRef = useRef<{ kind: ActiveEmote['kind']; target: HotspotId; until: number } | null>(null);

  // 一次性预加载 Nano Banana 3 房间、透明角色立绘与互动道具素材
  useEffect(() => {
    let alive = true;
    const loadImg = (src: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    Promise.all([
      loadImg('/assets/stardew/nb_icu_room.png'),
      loadImg('/assets/stardew/ward12_room.png'),
      loadImg('/assets/stardew/props.png'),
      loadImg('/assets/grandson_kite_drawing.jpg'),
      loadImg('/assets/stardew/nb_char_chen.png'),
      loadImg('/assets/stardew/nb_char_doctor.png'),
      loadImg('/assets/stardew/nb_char_nurse.png'),
      loadImg('/assets/stardew/nb_char_wife.png'),
      loadImg('/assets/stardew/nb_char_daughter.png'),
      loadImg('/assets/stardew/nb_char_grandson.png'),
    ]).then(([icu, ward12, props, kiteArt, chen, doctor, nurse, wife, daughter, grandson]) => {
      if (!alive) return;
      const chars: Partial<Record<CharacterId, HTMLImageElement>> = {};
      if (chen) chars.chen = chen;
      if (doctor) chars.doctor = doctor;
      if (nurse) chars.nurse = nurse;
      if (wife) chars.wife = wife;
      if (daughter) chars.daughter = daughter;
      if (grandson) chars.grandson = grandson;
      assetsRef.current = { icu, ward12, props, kiteArt, chars };
      setAssetsReady(true);
    });

    return () => {
      alive = false;
    };
  }, []);

  // 对话打字机效果
  useEffect(() => {
    setTypedLen(0);
    const full = activeDialogue.text;
    let i = 0;
    const timer = window.setInterval(() => {
      i += 2;
      if (i >= full.length) {
        setTypedLen(full.length);
        window.clearInterval(timer);
      } else {
        setTypedLen(i);
      }
    }, 22);
    return () => window.clearInterval(timer);
  }, [activeDialogue.text, activeDialogue.speaker]);

  // 每天重置主人公老陈出生点，并清除上一天的聊天/留言态
  useEffect(() => {
    chenInBedRef.current = false;
    setChenInBed(false);
    setIsLeavingMsg(false);
    setDraftMsg('');
    setChatOpen(true);
    restDimRef.current = 0;
    wakeGlowRef.current = 0.45;
    playerPosRef.current = dayScript.canWalkFreely
      ? { x: 472, y: 416, tx: 472, ty: 416, walking: false, flipX: false }
      : { x: 356, y: 392, tx: 356, ty: 392, walking: false, flipX: false };
  }, [dayScript.day, dayScript.canWalkFreely]);

  // 外部主动推进时段（如点击「自动播放这一天」/「下一时段」/时段导览条）时，编排老陈 2D 走位、卧床休养与对话表情
  useEffect(() => {
    setIsLeavingMsg(false);
    setDraftMsg('');
    setChatOpen(true);

    if (!isAutoPlay && directorNonce === 0) return;

    const isWard = dayScript.roomType === 'ward';
    const shouldRestInBed =
      !isWard &&
      (activeBeat.focusTarget === 'bed' ||
        (activeBeat.timeOfDay === 'evening' && activeBeat.actor === 'chen'));

    if (shouldRestInBed) {
      chenInBedRef.current = true;
      setChenInBed(true);
    } else {
      if (chenInBedRef.current) {
        chenInBedRef.current = false;
        setChenInBed(false);
        wakeGlowRef.current = 0.9;
      }
      // 根据当前时段主讲人或关注道具，规划老陈自动漫步的目标点（避开家具且面朝对话者）
      const keyTarget: HotspotId =
        activeBeat.actor !== 'chen' ? activeBeat.actor : activeBeat.focusTarget;
      const icuTargets: Record<HotspotId, { x: number; y: number; faceRight?: boolean }> = {
        doctor: { x: 294, y: 342, faceRight: false },
        nurse: { x: 404, y: 356, faceRight: true },
        wife: { x: 492, y: 382, faceRight: true },
        daughter: { x: 492, y: 416, faceRight: true },
        grandson: { x: 492, y: 412, faceRight: true },
        window: { x: 492, y: 386, faceRight: true },
        monitor: { x: 332, y: 334, faceRight: false },
        niv: { x: 392, y: 336, faceRight: true },
        whiteboard: { x: 256, y: 386, faceRight: false },
        thermos: { x: 456, y: 336, faceRight: true },
        radio: { x: 254, y: 356, faceRight: false },
        wallArt: { x: 274, y: 336, faceRight: false },
        bed: { x: 344, y: 360, faceRight: false },
        walker: { x: 364, y: 396, faceRight: true },
      };
      const wardTargets: Record<HotspotId, { x: number; y: number; faceRight?: boolean }> = {
        doctor: { x: 366, y: 374, faceRight: false },
        nurse: { x: 552, y: 376, faceRight: true },
        wife: { x: 628, y: 376, faceRight: true },
        daughter: { x: 694, y: 418, faceRight: true },
        grandson: { x: 590, y: 426, faceRight: true },
        window: { x: 676, y: 334, faceRight: true },
        monitor: { x: 412, y: 326, faceRight: false },
        niv: { x: 440, y: 346, faceRight: false },
        whiteboard: { x: 342, y: 388, faceRight: false },
        thermos: { x: 562, y: 344, faceRight: true },
        radio: { x: 214, y: 344, faceRight: false },
        wallArt: { x: 204, y: 336, faceRight: false },
        bed: { x: 482, y: 386, faceRight: false },
        walker: { x: 472, y: 424, faceRight: true },
      };
      const dest = (isWard ? wardTargets : icuTargets)[keyTarget] ?? { x: isWard ? 472 : 356, y: 396 };
      playerPosRef.current.tx = dest.x;
      playerPosRef.current.ty = dest.y;
      if (dest.faceRight !== undefined) {
        playerPosRef.current.flipX = !dest.faceRight;
      }
    }

    activeEmoteRef.current = {
      kind:
        activeBeat.category === 'family'
          ? 'heart'
          : activeBeat.category === 'psychological'
            ? activeBeat.focusTarget === 'radio'
              ? 'music'
              : 'sparkle'
            : 'breath',
      target: activeBeat.actor !== 'chen' ? activeBeat.actor : activeBeat.focusTarget,
      until: performance.now() + 3400,
    };
  }, [activeBeat.id, activeBeat.actor, activeBeat.focusTarget, activeBeat.timeOfDay, activeBeat.category, dayScript.roomType, isAutoPlay, directorNonce]);

  useEffect(() => {
    if (emotePulse) {
      activeEmoteRef.current = {
        kind: emotePulse.kind,
        target: emotePulse.target,
        until: performance.now() + 2800,
      };
    }
  }, [emotePulse]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeChatRef.current();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(
          e.key
        )
      ) {
        keysRef.current[e.key.toLowerCase()] = true;
        // 手动走动时暂停自动演示并结束当前聊天
        onPauseAutoPlayRef.current?.();
        if (chatOpenRef.current) {
          closeChatRef.current();
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // 2D 星露谷高清合成渲染循环
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const buffer = document.createElement('canvas');
    buffer.width = VW;
    buffer.height = VH;
    const bctx = buffer.getContext('2d')!;

    // 阳光微尘粒子
    const motes = Array.from({ length: 18 }, (_, i) => ({
      x: 130 + ((i * 53) % 680),
      y: 120 + ((i * 37) % 240),
      speed: 0.22 + (i % 4) * 0.07,
      phase: i * 1.15,
    }));

    let rafId = 0;
    let frame = 0;

    // 限制行走区域（避免穿墙或卡进家具）
    const clampWalkPos = (x: number, y: number, isWard: boolean) => {
      if (isWard) {
        return {
          x: Math.max(122, Math.min(826, x)),
          y: Math.max(270, Math.min(486, y)),
        };
      }
      // ICU 监 8 床室内可行走瓷砖范围（避开玻璃隔断右侧探视走廊，保留左侧过道）
      let cx = Math.max(126, Math.min(502, x));
      let cy = Math.max(308, Math.min(454, y));
      // 避开左下角护士台
      if (cx < 246 && cy < 404) {
        if (246 - cx < 404 - cy) cx = 246;
        else cy = 404;
      }
      return { x: cx, y: cy };
    };

    const render = () => {
      frame += 1;
      const { icu, ward12, props, kiteArt, chars } = assetsRef.current;
      const isWard = dayScript.roomType === 'ward';
      const tod = activeBeat.timeOfDay;

      // 1. 角色移动物理更新
      const p = playerPosRef.current;
      let dx = 0;
      let dy = 0;
      const k = keysRef.current;
      if (k['arrowleft'] || k['a']) dx -= 1;
      if (k['arrowright'] || k['d']) dx += 1;
      if (k['arrowup'] || k['w']) dy -= 1;
      if (k['arrowdown'] || k['s']) dy += 1;

      const moveSpeed = 3.0;
      if (dx !== 0 || dy !== 0) {
        if (chenInBedRef.current) {
          chenInBedRef.current = false;
          setChenInBed(false);
          wakeGlowRef.current = 1.0;
          onWakeUpRef.current();
        }
        const len = Math.hypot(dx, dy);
        const clamped = clampWalkPos(p.x + (dx / len) * moveSpeed, p.y + (dy / len) * moveSpeed, isWard);
        p.x = clamped.x;
        p.y = clamped.y;
        p.tx = p.x;
        p.ty = p.y;
        p.walking = true;
        if (dx < 0) p.flipX = true;
        if (dx > 0) p.flipX = false;
      } else {
        const dtx = p.tx - p.x;
        const dty = p.ty - p.y;
        const dist = Math.hypot(dtx, dty);
        if (dist > 3.5) {
          const clamped = clampWalkPos(
            p.x + (dtx / dist) * moveSpeed,
            p.y + (dty / dist) * moveSpeed,
            isWard
          );
          const moved = Math.hypot(clamped.x - p.x, clamped.y - p.y);
          p.x = clamped.x;
          p.y = clamped.y;
          p.walking = moved > 0.4;
          if (!p.walking) {
            p.tx = p.x;
            p.ty = p.y;
          }
          if (dtx < -0.5) p.flipX = true;
          if (dtx > 0.5) p.flipX = false;
        } else {
          p.walking = false;
        }
      }

      bctx.imageSmoothingEnabled = false;
      px(bctx, 0, 0, VW, VH, '#16111A');

      // 2. 绘制房间底图（Days 1-6: Nano Banana 3 高清 ICU 监 8 床 + 真实室内玻璃探视走廊；Day 7: 12 床阳光病房）
      if (!isWard && icu) {
        bctx.imageSmoothingEnabled = true;
        bctx.imageSmoothingQuality = 'high';
        bctx.drawImage(icu, 0, 0, VW, VH);
        bctx.imageSmoothingEnabled = false;
      } else if (isWard && ward12) {
        bctx.imageSmoothingEnabled = false;
        bctx.drawImage(ward12, WARD_OX, WARD_OY, ward12.naturalWidth * WARD_SCALE, ward12.naturalHeight * WARD_SCALE);
      }

      const hits: HitRect[] = [];

      // 3. 动态窗户天色 + 室内探视玻璃走廊热点
      const isRestingDark = chenInBedRef.current && tod === 'evening';
      if (!isWard) {
        // ICU 左上角独立外窗（仅卧床晚间休眠时显夜色，主角醒来后立刻呈现明亮清透晨昼窗光）
        const extWinX = 148;
        const extWinY = 100;
        const extWinW = 36;
        const extWinH = 66;
        if (isRestingDark) {
          bctx.fillStyle = 'rgba(24, 38, 78, 0.70)';
          bctx.fillRect(extWinX, extWinY, extWinW, extWinH);
          px(bctx, extWinX + 8, extWinY + 14, 3, 3, '#FFF2B2');
          px(bctx, extWinX + 22, extWinY + 24, 2, 2, '#FFF2B2');
          px(bctx, extWinX + 14, extWinY + 38, 3, 3, '#FDE68A');
        } else if (tod === 'afternoon') {
          bctx.fillStyle = 'rgba(255, 198, 120, 0.32)';
          bctx.fillRect(extWinX, extWinY, extWinW, extWinH);
        } else if (tod === 'evening') {
          // 主角醒来后即使晚间时段也透出温暖明亮窗光，绝不发灰
          bctx.fillStyle = 'rgba(255, 244, 206, 0.28)';
          bctx.fillRect(extWinX, extWinY, extWinW, extWinH);
        }

        // 右侧室内木框玻璃隔断与探视走廊热区（严禁把家属放进室外天空窗！）
        hits.push({
          id: 'window',
          x: 520,
          y: 262,
          w: 172,
          h: 142,
          label: dayScript.day === 4 ? 'ICU 室内玻璃探视走廊（老伴与女儿隔窗挥手）' : 'ICU 室内玻璃探视走廊',
        });
      } else {
        // 普通 12 床阳光南窗（带流动白云与星空）
        const winX = WARD_OX + 317 * WARD_SCALE;
        const winY = WARD_OY + 27 * WARD_SCALE;
        const winW = 92 * WARD_SCALE;
        const winH = 40 * WARD_SCALE;
        const skyCols = {
          morning: '#9FD8F7',
          noon: '#BEEBFF',
          afternoon: '#F8CA8E',
          evening: isRestingDark ? '#23315B' : '#B6E3FA',
        };
        px(bctx, winX, winY, winW, 52, skyCols[tod]);
        if (isRestingDark) {
          px(bctx, winX + 24, winY + 14, 4, 4, '#FFF2B2');
          px(bctx, winX + 84, winY + 22, 4, 4, '#FFF2B2');
          px(bctx, winX + 132, winY + 12, 6, 6, '#FDE68A');
        } else {
          const drift = Math.floor((frame * 0.28) % (winW + 48)) - 40;
          const cx1 = winX + Math.max(4, Math.min(winW - 40, drift));
          px(bctx, cx1, winY + 14, 34, 8, 'rgba(255,255,255,0.84)');
          px(bctx, cx1 + 8, winY + 8, 18, 6, 'rgba(255,255,255,0.84)');
        }
        // 木质窗格
        px(bctx, winX + Math.floor(winW / 2) - 2, winY, 4, winH, '#6E4524');
        px(bctx, winX, winY + Math.floor(winH / 2), winW, 4, '#6E4524');
        hits.push({
          id: 'window',
          x: winX - 6,
          y: winY - 6,
          w: winW + 12,
          h: winH + 14,
          label: '12 床阳光南窗',
        });
      }

      // 4. 墙面画框（第 4–7 天挂上 8 岁外孙小宝手绘风筝蜡笔画！）
      const hasKite = dayScript.day >= 4;
      const artRect = isWard
        ? { x: 94, y: 48, w: 86, h: 66 }
        : { x: 229, y: 96, w: 54, h: 42 };
      if (hasKite) {
        // 温暖胡桃木画框外框
        px(bctx, artRect.x, artRect.y, artRect.w, artRect.h, '#4B2A18');
        px(bctx, artRect.x + 2, artRect.y + 2, artRect.w - 4, artRect.h - 4, '#9B6436');
        px(bctx, artRect.x + 4, artRect.y + 4, artRect.w - 8, artRect.h - 8, '#FFF9EB');
        if (kiteArt) {
          bctx.save();
          bctx.imageSmoothingEnabled = true;
          bctx.imageSmoothingQuality = 'high';
          bctx.drawImage(kiteArt, artRect.x + 5, artRect.y + 5, artRect.w - 10, artRect.h - 10);
          bctx.restore();
        } else if (props) {
          bctx.drawImage(props, 48, 0, 46, 36, artRect.x + 4, artRect.y + 4, artRect.w - 8, artRect.h - 8);
        }
      }
      hits.push({
        id: 'wallArt',
        x: artRect.x - 4,
        y: artRect.y - 4,
        w: artRect.w + 8,
        h: artRect.h + 8,
        label: hasKite ? '小宝风筝蜡笔画' : '病房暖色花画',
      });

      // 5. 实时滚动 ECG 心电波形 + SpO2 生命体征监护仪叠加层
      const mon = isWard
        ? { x: WARD_OX + 165 * WARD_SCALE, y: WARD_OY + 29 * WARD_SCALE, w: 68, h: 44 }
        : { x: 319, y: 129, w: 46, h: 36 };
      px(bctx, mon.x, mon.y, mon.w, mon.h, '#0B1D21');
      const ecgCol = dayScript.spo2 < 90 ? '#F4A261' : '#39E59B';
      const ecgBaseY = mon.y + Math.round(mon.h * 0.44);
      for (let ex = 2; ex < mon.w - 3; ex += 2) {
        const ph = Math.floor(ex / 2 + frame * 0.42) % 14;
        let ey = ecgBaseY;
        if (ph === 4) ey = ecgBaseY - 9;
        else if (ph === 5) ey = ecgBaseY + 6;
        else if (ph === 6) ey = ecgBaseY - 3;
        px(bctx, mon.x + ex, ey, 2, 3, ecgCol);
      }
      // SpO2 进度条与心跳闪烁指示灯
      const spo2W = Math.max(6, Math.round(((dayScript.spo2 - 75) / 25) * (mon.w - 16)));
      px(bctx, mon.x + 4, mon.y + mon.h - 9, spo2W, 4, '#38BDF8');
      px(
        bctx,
        mon.x + mon.w - 9,
        mon.y + mon.h - 9,
        5,
        5,
        Math.floor(frame / 18) % 2 === 0 ? ecgCol : '#1B4332'
      );
      hits.push({
        id: 'monitor',
        x: mon.x - 6,
        y: mon.y - 6,
        w: mon.w + 12,
        h: mon.h + 14,
        label: `生命体征监护仪 SpO2 ${dayScript.spo2}%`,
      });

      // 6. 病床热区 + 老陈盖呼吸节奏蓝被子卧床（Days 1–6）
      const bedRect = isWard
        ? { x: WARD_OX + 196 * WARD_SCALE, y: WARD_OY + 90 * WARD_SCALE, w: 120, h: 152 }
        : { x: 276, y: 176, w: 94, h: 134 };
      hits.push({
        id: 'bed',
        x: bedRect.x,
        y: bedRect.y,
        w: bedRect.w,
        h: bedRect.h,
        label: isWard ? '普通 12 床' : '监 8 床病床',
      });

      const charAnchors: Partial<Record<CharacterId, { x: number; y: number }>> = {};

      // 仅当老陈处于卧床休养态时，才在病床上绘制盖蓝被子的老陈（避免与站立漫步的老陈出现分身）
      if (chenInBedRef.current && !isWard && chars.chen) {
        const chenSprite = chars.chen;
        const proppedShift = dayScript.day >= 6 ? -4 : 0;
        const breathOffset = Math.sin(frame * 0.055) * 1.6;

        // 绘制老陈靠在蓬松白枕头上的头部与肩部（裁取透明角色图上半身 44%）
        const srcH = Math.round(chenSprite.naturalHeight * 0.44);
        const drawW = Math.round(chenSprite.naturalWidth * CHAR_SCALE * 1.06);
        const drawH = Math.round(srcH * CHAR_SCALE * 1.06);
        const headCenterX = 323;
        const headTopY = 185 + proppedShift;

        bctx.save();
        bctx.imageSmoothingEnabled = true;
        bctx.imageSmoothingQuality = 'high';
        bctx.drawImage(
          chenSprite,
          0,
          0,
          chenSprite.naturalWidth,
          srcH,
          Math.round(headCenterX - drawW / 2),
          Math.round(headTopY),
          drawW,
          drawH
        );
        bctx.restore();

        // 覆盖 Nano Banana 3 原生天蓝格纹被子，带柔和胸廓呼吸起伏节拍！
        if (icu) {
          const duvetY = Math.round(224 + breathOffset);
          bctx.save();
          // 圆角被头裁剪，自然遮住老陈胸口与衣领下缘
          bctx.beginPath();
          bctx.roundRect(285, duvetY, 76, 56, [10, 10, 4, 4]);
          bctx.clip();
          bctx.imageSmoothingEnabled = true;
          bctx.imageSmoothingQuality = 'high';
          // 从 960x540 坐标换算回 icu 原图尺寸裁取同款蓝被子
          const sxScale = icu.naturalWidth / VW;
          const syScale = icu.naturalHeight / VH;
          bctx.drawImage(
            icu,
            285 * sxScale,
            220 * syScale,
            76 * sxScale,
            56 * syScale,
            285,
            duvetY,
            76,
            56
          );
          bctx.restore();

          // 被头柔和折边高光与下缘淡影
          bctx.fillStyle = 'rgba(232, 246, 255, 0.55)';
          bctx.fillRect(290, duvetY + 1, 66, 2);
          bctx.fillStyle = 'rgba(38, 76, 112, 0.25)';
          bctx.fillRect(289, duvetY + 3, 68, 2);
        }

        charAnchors.chen = { x: 323, y: 184 + proppedShift };
      }

      // 7. 每日动态道具（呼吸机发光灯、鼓励便签、写字板、保温壶冒热气、戏曲收音机音符）
      if (!isWard) {
        // ICU 呼吸机与输液架热区（房间内已自带精细 Nano Banana 呼吸机与输液架，叠加动态脉冲灯）
        if (dayScript.day <= 6) {
          px(bctx, 392, 211, 6, 6, Math.floor(frame / 16) % 2 === 0 ? '#38BDF8' : '#22C55E');
          px(bctx, 404, 211, 14, 4, Math.floor(frame / 24) % 2 === 0 ? '#86EFAC' : '#38BDF8');
          hits.push({
            id: 'niv',
            x: 372,
            y: 152,
            w: 96,
            h: 114,
            label: dayScript.day >= 3 ? '呼吸机与输液架' : '无创呼吸机与输液架',
          });
        }

        if (props) {
          // 女儿暖黄鼓励便签（第 3–4 天贴在床头橡木柜上）
          if (dayScript.day >= 3 && dayScript.day < 5) {
            bctx.drawImage(props, 116, 64, 24, 24, 478, 176, 36, 36);
          }

          // ICU 沟通写字板支架（第 4–6 天，放置在床左下方空位，与李明远医生完全错开不重叠）
          if (dayScript.day >= 4 && dayScript.day <= 6) {
            bctx.drawImage(props, 0, 64, 36, 36, 174, 344, 54, 54);
            hits.push({ id: 'whiteboard', x: 170, y: 340, w: 62, h: 62, label: 'ICU 沟通写字板' });
          }

          // 老伴的保温壶与冒热气小米粥（第 5–6 天放于床头柜上）
          if (dayScript.day >= 5) {
            bctx.drawImage(props, 76, 64, 36, 28, 470, 178, 54, 42);
            const steamPhase = Math.floor(frame / 16) % 3;
            px(bctx, 502, 186 - steamPhase * 3, 2, 6, 'rgba(255,255,255,0.82)');
            px(bctx, 510, 183 - ((steamPhase + 1) % 3) * 3, 2, 6, 'rgba(255,255,255,0.82)');
            hits.push({ id: 'thermos', x: 468, y: 174, w: 58, h: 52, label: '老伴保温壶与小米粥' });
          }

          // 戏曲小收音机（第 6 天置于左侧护士台旁，飘出蓝色音符）
          if (dayScript.day >= 6) {
            bctx.drawImage(props, 40, 64, 32, 28, 182, 294, 48, 42);
            const ny = 280 + Math.round(Math.sin(frame * 0.12) * 4);
            px(bctx, 200, ny, 10, 2, '#3078D1');
            px(bctx, 200, ny, 2, 10, '#3078D1');
            px(bctx, 208, ny, 2, 10, '#3078D1');
            px(bctx, 196, ny + 8, 4, 4, '#3078D1');
            px(bctx, 204, ny + 8, 4, 4, '#3078D1');
            hits.push({ id: 'radio', x: 178, y: 278, w: 56, h: 60, label: '戏曲小收音机' });
          }
        }
      } else if (props) {
        // 第 7 天普通 12 床道具：保温壶小米粥 + 戏曲小收音机
        const tx = WARD_OX + 261 * WARD_SCALE;
        const ty = WARD_OY + 82 * WARD_SCALE;
        bctx.drawImage(props, 76, 64, 36, 28, tx, ty, 72, 56);
        const steamPhase = Math.floor(frame / 16) % 3;
        px(bctx, tx + 42, ty + 18 - steamPhase * 3, 2, 6, 'rgba(255,255,255,0.82)');
        px(bctx, tx + 50, ty + 16 - ((steamPhase + 1) % 3) * 3, 2, 6, 'rgba(255,255,255,0.82)');
        hits.push({ id: 'thermos', x: tx - 4, y: ty - 4, w: 78, h: 64, label: '老伴保温壶与小米粥' });

        const rx = WARD_OX + 56 * WARD_SCALE;
        const ry = WARD_OY + 76 * WARD_SCALE;
        bctx.drawImage(props, 40, 64, 32, 28, rx, ry, 64, 56);
        const ny = ry - 14 + Math.round(Math.sin(frame * 0.12) * 4);
        px(bctx, rx + 24, ny, 10, 2, '#3078D1');
        px(bctx, rx + 24, ny, 2, 10, '#3078D1');
        px(bctx, rx + 32, ny, 2, 10, '#3078D1');
        px(bctx, rx + 20, ny + 8, 4, 4, '#3078D1');
        px(bctx, rx + 28, ny + 8, 4, 4, '#3078D1');
        hits.push({ id: 'radio', x: rx - 4, y: ry - 14, w: 72, h: 72, label: '戏曲小收音机' });
      }

      // 8. 收集所有站立角色并按脚底 Y 坐标深度排序（Y-Sorting）
      interface RenderActor {
        y: number;
        draw: () => void;
      }
      const actors: RenderActor[] = [];

      // 全 7 天主人公：可自由操控的患者老陈（卧床休养时隐藏站立身，下床后立即显示并带柔和主角脚底光环）
      if (!chenInBedRef.current && chars.chen) {
        const chenSprite = chars.chen;
        const chH = Math.round(chenSprite.naturalHeight * CHAR_SCALE);
        charAnchors.chen = { x: p.x, y: p.y - chH + 4 };
        actors.push({
          y: p.y,
          draw: () => {
            // 柔和主角定位脚底光环，明确提示当前操控的是患者老陈
            bctx.save();
            bctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
            bctx.lineWidth = 2.5;
            bctx.beginPath();
            bctx.ellipse(Math.round(p.x), Math.round(p.y - 2), 20, 7.5, 0, 0, Math.PI * 2);
            bctx.stroke();
            bctx.restore();

            drawNbCharacter(bctx, chenSprite, p.x, p.y, {
              flipX: p.flipX,
              walking: p.walking,
              waving: activeBeat.actor === 'chen' && !p.walking,
              frame,
              phase: 0.2,
            });
            if (dayScript.canWalkFreely && props) {
              bctx.imageSmoothingEnabled = false;
              const wx = p.flipX ? p.x - 46 : p.x + 8;
              bctx.drawImage(props, 144, 0, 40, 40, Math.round(wx), Math.round(p.y - 46), 44, 44);
            }
          },
        });
        if (dayScript.canWalkFreely) {
          hits.push({
            id: 'walker',
            x: Math.round(p.x - 28),
            y: Math.round(p.y - chH),
            w: 68,
            h: chH + 4,
            label: '老陈与康复助行器',
          });
        }
      }

      // 李明远医生（稳稳站在床左侧查房位置，与写字板完全错开）
      if (dayScript.presentCharacters.includes('doctor') && chars.doctor) {
        const docSprite = chars.doctor;
        const docX = isWard ? 316 : 254;
        const docY = isWard ? 356 : 326;
        const docH = Math.round(docSprite.naturalHeight * CHAR_SCALE);
        charAnchors.doctor = { x: docX, y: docY - docH + 4 };
        actors.push({
          y: docY,
          draw: () => {
            drawNbCharacter(bctx, docSprite, docX, docY, {
              flipX: false,
              waving: activeBeat.actor === 'doctor',
              frame,
              phase: 0.8,
            });
          },
        });
        hits.push({
          id: 'doctor',
          x: docX - 24,
          y: docY - docH,
          w: 48,
          h: docH,
          label: '李明远医生',
        });
      }

      // ICU 责任护士（全 7 天作为病房照护 NPC 独立站位，不再由玩家操控）
      if (chars.nurse) {
        const nurseSprite = chars.nurse;
        const nx = isWard ? 604 : 444;
        const ny = isWard ? 354 : 338;
        const nH = Math.round(nurseSprite.naturalHeight * CHAR_SCALE);
        charAnchors.nurse = { x: nx, y: ny - nH + 4 };
        actors.push({
          y: ny,
          draw: () => {
            drawNbCharacter(bctx, nurseSprite, nx, ny, {
              flipX: true,
              walking: false,
              waving: activeBeat.actor === 'nurse',
              frame,
              phase: 1.4,
            });
          },
        });
        hits.push({
          id: 'nurse',
          x: Math.round(nx - 24),
          y: Math.round(ny - nH),
          w: 48,
          h: nH,
          label: 'ICU 责任护士',
        });
      }

      // 老伴（第 2 天床旁陪伴；第 4 天稳稳站在右侧室内玻璃探视走廊地板上隔窗挥手；第 7 天 12 床迎候）
      if ((dayScript.day === 2 || dayScript.day === 4 || dayScript.day === 7) && chars.wife) {
        const wifeSprite = chars.wife;
        const wx = dayScript.day === 4 ? 720 : dayScript.day === 7 ? 684 : 482;
        const wy = dayScript.day === 4 ? 378 : dayScript.day === 7 ? 352 : 396;
        const wH = Math.round(wifeSprite.naturalHeight * CHAR_SCALE);
        charAnchors.wife = { x: wx, y: wy - wH + 4 };
        actors.push({
          y: wy,
          draw: () => {
            drawNbCharacter(bctx, wifeSprite, wx, wy, {
              flipX: true,
              waving: dayScript.day === 4 || activeBeat.actor === 'wife',
              frame,
              phase: 2.1,
            });
          },
        });
        hits.push({
          id: 'wife',
          x: wx - 24,
          y: wy - wH,
          w: 48,
          h: wH,
          label: dayScript.day === 4 ? '老伴（室内走廊隔窗挥手）' : '老伴',
        });
      }

      // 女儿（第 1、3 天床旁；第 4 天稳稳站在右侧室内玻璃探视走廊地板上隔窗打气；第 7 天 12 床）
      if (
        (dayScript.day === 1 || dayScript.day === 3 || dayScript.day === 4 || dayScript.day === 7) &&
        chars.daughter
      ) {
        const daughterSprite = chars.daughter;
        const gx = dayScript.day === 4 ? 768 : dayScript.day === 7 ? 758 : 482;
        const gy = dayScript.day === 4 ? 426 : dayScript.day === 7 ? 404 : 396;
        const gH = Math.round(daughterSprite.naturalHeight * CHAR_SCALE);
        charAnchors.daughter = { x: gx, y: gy - gH + 4 };
        actors.push({
          y: gy,
          draw: () => {
            drawNbCharacter(bctx, daughterSprite, gx, gy, {
              flipX: true,
              waving: dayScript.day === 4 || activeBeat.actor === 'daughter',
              frame,
              phase: 3.2,
            });
          },
        });
        hits.push({
          id: 'daughter',
          x: gx - 24,
          y: gy - gH,
          w: 48,
          h: gH,
          label: dayScript.day === 4 ? '女儿（室内走廊隔窗打气）' : '女儿',
        });
      }

      // 外孙小宝（第 4 天室内玻璃探视走廊 + 第 7 天阳光康复病房团聚）
      if ((dayScript.day === 4 || dayScript.day === 7) && chars.grandson) {
        const boySprite = chars.grandson;
        const bx = dayScript.day === 4 ? 678 : 644;
        const by = dayScript.day === 4 ? 422 : 420;
        const bH = Math.round(boySprite.naturalHeight * CHAR_SCALE * 0.72);
        charAnchors.grandson = { x: bx, y: by - bH + 4 };
        actors.push({
          y: by,
          draw: () => {
            drawNbCharacter(bctx, boySprite, bx, by, {
              flipX: true,
              waving: true,
              frame,
              phase: 4.1,
              scaleMul: 0.72,
            });
          },
        });
        hits.push({
          id: 'grandson',
          x: bx - 20,
          y: by - bH,
          w: 40,
          h: bH,
          label: dayScript.day === 4 ? '外孙小宝（隔窗招手）' : '外孙小宝',
        });
      }

      actors.sort((a, b) => a.y - b.y);
      actors.forEach((a) => a.draw());

      // 为已收到老陈留言的 NPC 在肩头绘制一枚暖心小信封角标
      const msgTargetSet = new Set(npcMessagesRef.current.map((m) => m.targetNpc));
      (['doctor', 'nurse', 'wife', 'daughter', 'grandson'] as NpcRecipientId[]).forEach((npcId) => {
        if (!msgTargetSet.has(npcId)) return;
        const anchor = charAnchors[npcId];
        if (!anchor) return;
        const mx = Math.round(anchor.x + 14);
        const my = Math.round(anchor.y + 4 + Math.sin(frame * 0.1 + mx) * 1.5);
        px(bctx, mx, my, 12, 9, '#4E2B15');
        px(bctx, mx + 1, my + 1, 10, 7, '#FFF7DE');
        px(bctx, mx + 2, my + 2, 8, 1, '#E29E56');
        px(bctx, mx + 4, my + 4, 4, 2, '#E14B5A');
      });

      // 9. 时段光影氛围：仅卧床休养时柔和变暗；主角醒来后平滑变亮，彻底去除灰色暗幕！
      bctx.imageSmoothingEnabled = false;
      const targetDim = chenInBedRef.current ? (tod === 'evening' ? 0.28 : 0.14) : 0;
      restDimRef.current += (targetDim - restDimRef.current) * 0.085;

      if (restDimRef.current > 0.006) {
        bctx.fillStyle = `rgba(20, 28, 58, ${restDimRef.current.toFixed(3)})`;
        bctx.fillRect(70, 60, VW - 140, VH - 108);
        // 卧床休养时的柔和床头小暖灯光晕
        const lampX = isWard ? 480 : 390;
        const lampY = isWard ? 210 : 196;
        const grad = bctx.createRadialGradient(lampX, lampY, 16, lampX, lampY, 195);
        grad.addColorStop(0, `rgba(255, 226, 148, ${(restDimRef.current * 0.95).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 226, 148, 0)');
        bctx.fillStyle = grad;
        bctx.fillRect(lampX - 200, lampY - 140, 400, 320);
      } else {
        // 主角清醒态：始终保持通透明亮的室内光照，不盖灰幕
        if (tod === 'afternoon') {
          bctx.fillStyle = 'rgba(255, 206, 128, 0.10)';
          bctx.fillRect(70, 60, VW - 140, VH - 108);
        } else if (tod === 'evening') {
          // 醒来开启病房暖白吸顶灯，画面明亮通透
          const ceilX = isWard ? 480 : 410;
          const ceilY = isWard ? 180 : 150;
          const brightGrad = bctx.createRadialGradient(ceilX, ceilY, 24, ceilX, ceilY, 380);
          brightGrad.addColorStop(0, 'rgba(255, 252, 238, 0.18)');
          brightGrad.addColorStop(1, 'rgba(255, 252, 238, 0)');
          bctx.fillStyle = brightGrad;
          bctx.fillRect(70, 60, VW - 140, VH - 108);
        }

        if (isWard) {
          const winX = WARD_OX + 317 * WARD_SCALE;
          const winY = WARD_OY + 27 * WARD_SCALE;
          const winW = 92 * WARD_SCALE;
          const winH = 40 * WARD_SCALE;
          bctx.fillStyle = 'rgba(255, 244, 186, 0.16)';
          bctx.beginPath();
          bctx.moveTo(winX, winY + winH);
          bctx.lineTo(winX + winW, winY + winH);
          bctx.lineTo(winX + winW - 110, winY + winH + 250);
          bctx.lineTo(winX - 140, winY + winH + 250);
          bctx.closePath();
          bctx.fill();
        } else {
          // ICU 左上外窗柔和斜射晨光
          bctx.fillStyle = 'rgba(255, 252, 228, 0.12)';
          bctx.beginPath();
          bctx.moveTo(148, 166);
          bctx.lineTo(186, 166);
          bctx.lineTo(290, 380);
          bctx.lineTo(160, 380);
          bctx.closePath();
          bctx.fill();
        }

        motes.forEach((m) => {
          const mxp = m.x + Math.sin(frame * 0.02 + m.phase) * 10;
          const myp = m.y + ((frame * m.speed) % 110);
          px(bctx, mxp, myp, 2, 2, 'rgba(255, 248, 205, 0.72)');
        });
      }

      // 主角刚醒来时的柔和提亮光晕过渡
      if (wakeGlowRef.current > 0.01) {
        wakeGlowRef.current *= 0.92;
        bctx.fillStyle = `rgba(255, 252, 232, ${(wakeGlowRef.current * 0.24).toFixed(3)})`;
        bctx.fillRect(70, 60, VW - 140, VH - 108);
      }

      // 10. 星露谷交互选框四角高亮
      const highlightTarget = hoveredHotspot ?? selectedHotspot ?? activeBeat.focusTarget;
      const targetRect = hits.find((h) => h.id === highlightTarget);
      if (targetRect) {
        const pulse = Math.floor(frame / 18) % 2 === 0;
        const col = hoveredHotspot ? '#FDE047' : '#4ADE80';
        const pad = pulse ? 4 : 2;
        const rx = targetRect.x - pad;
        const ry = targetRect.y - pad;
        const rw = targetRect.w + pad * 2;
        const rh = targetRect.h + pad * 2;
        px(bctx, rx, ry, 12, 3, col);
        px(bctx, rx, ry, 3, 12, col);
        px(bctx, rx + rw - 12, ry, 12, 3, col);
        px(bctx, rx + rw - 3, ry, 3, 12, col);
        px(bctx, rx, ry + rh - 3, 12, 3, col);
        px(bctx, rx, ry + rh - 12, 3, 12, col);
        px(bctx, rx + rw - 12, ry + rh - 3, 12, 3, col);
        px(bctx, rx + rw - 3, ry + rh - 12, 3, 12, col);
      }

      // 11. 头顶漂浮星露谷表情气泡
      const now = performance.now();
      if (activeEmoteRef.current && now < activeEmoteRef.current.until) {
        const t = activeEmoteRef.current.target;
        const targetCharAnchor =
          t === 'doctor' || t === 'nurse' || t === 'wife' || t === 'daughter' || t === 'grandson'
            ? charAnchors[t]
            : undefined;
        const anchor = targetCharAnchor ?? charAnchors.chen ?? { x: 323, y: 184 };
        drawEmoteBubble(bctx, anchor.x, anchor.y, activeEmoteRef.current.kind, frame);
      } else {
        const spk = charAnchors[activeBeat.actor];
        if (spk) {
          const idleKind =
            activeBeat.category === 'family'
              ? 'heart'
              : activeBeat.category === 'psychological'
                ? 'sparkle'
                : 'breath';
          drawEmoteBubble(bctx, spk.x, spk.y, idleKind, frame);
        }
      }

      hitRectsRef.current = hits;

      // 居中适配视口 Canvas
      const parent = canvas.parentElement;
      if (parent) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pw = parent.clientWidth;
        const ph = parent.clientHeight;
        if (canvas.width !== Math.floor(pw * dpr) || canvas.height !== Math.floor(ph * dpr)) {
          canvas.width = Math.floor(pw * dpr);
          canvas.height = Math.floor(ph * dpr);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#16111A';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const scale = Math.min(canvas.width / VW, canvas.height / VH);
        const dw = Math.floor(VW * scale);
        const dh = Math.floor(VH * scale);
        const ox = Math.floor((canvas.width - dw) / 2);
        const oy = Math.floor((canvas.height - dh) / 2);
        ctx.drawImage(buffer, 0, 0, VW, VH, ox, oy, dw, dh);
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [dayScript, activeBeat, hoveredHotspot, selectedHotspot, assetsReady]);

  const toVirtualCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / VW, rect.height / VH);
    const dw = VW * scale;
    const dh = VH * scale;
    const ox = (rect.width - dw) / 2;
    const oy = (rect.height - dh) / 2;
    return {
      vx: (e.clientX - rect.left - ox) / scale,
      vy: (e.clientY - rect.top - oy) / scale,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toVirtualCoords(e);
    if (!pt) return;
    const found = [...hitRectsRef.current]
      .reverse()
      .find((h) => pt.vx >= h.x && pt.vx <= h.x + h.w && pt.vy >= h.y && pt.vy <= h.y + h.h);
    setHoveredHotspot(found ? found.id : null);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toVirtualCoords(e);
    if (!pt) return;
    // 手动点击画布互动或走动时自动暂停演示，将操控权平滑交还给用户
    onPauseAutoPlayRef.current?.();
    const found = [...hitRectsRef.current]
      .reverse()
      .find((h) => pt.vx >= h.x && pt.vx <= h.x + h.w && pt.vy >= h.y && pt.vy <= h.y + h.h);
    const isWard = dayScript.roomType === 'ward';
    if (found) {
      // 换人或换物件交互时，立即结束上一个人的留言/聊天状态
      setIsLeavingMsg(false);
      setDraftMsg('');

      if (found.id === 'bed' && !isWard) {
        // 点击病床时切换卧床休养 / 醒来起身（醒来时平滑提亮整个病房）
        const nextBed = !chenInBedRef.current;
        chenInBedRef.current = nextBed;
        setChenInBed(nextBed);
        setChatOpen(true);
        if (nextBed) {
          onSelectHotspot(found.id);
        } else {
          wakeGlowRef.current = 1.0;
          onWakeUp();
        }
        return;
      }
      onSelectHotspot(found.id);
      setChatOpen(true);
      if (chenInBedRef.current) {
        chenInBedRef.current = false;
        setChenInBed(false);
        wakeGlowRef.current = 1.0;
        onWakeUp();
      }
      // 走到交互人物/物件身旁合适距离（略偏一侧站立，不遮挡对方身体）
      const centerX = found.x + found.w / 2;
      const sideOffset = playerPosRef.current.x <= centerX ? -38 : 38;
      const isNpcTarget =
        found.id === 'doctor' ||
        found.id === 'nurse' ||
        found.id === 'wife' ||
        found.id === 'daughter' ||
        found.id === 'grandson';
      const targetX = isNpcTarget ? centerX + sideOffset : centerX;
      const targetY = isNpcTarget ? found.y + found.h + 4 : found.y + found.h + 18;
      if (isWard) {
        playerPosRef.current.tx = Math.max(122, Math.min(826, targetX));
        playerPosRef.current.ty = Math.max(270, Math.min(486, targetY));
      } else {
        playerPosRef.current.tx = Math.max(126, Math.min(502, targetX));
        playerPosRef.current.ty = Math.max(308, Math.min(454, targetY));
      }
    } else if (isWard && pt.vx >= 110 && pt.vx <= 840 && pt.vy >= 260 && pt.vy <= 496) {
      // 点击空白地板走开：立即结束当前聊天与留言状态
      closeChat();
      if (chenInBedRef.current) {
        chenInBedRef.current = false;
        setChenInBed(false);
        wakeGlowRef.current = 1.0;
        onWakeUp();
      }
      playerPosRef.current.tx = pt.vx;
      playerPosRef.current.ty = pt.vy;
    } else if (!isWard && pt.vx >= 118 && pt.vx <= 510 && pt.vy >= 298 && pt.vy <= 462) {
      // 点击空白地板走开：立即结束当前聊天与留言状态
      closeChat();
      if (chenInBedRef.current) {
        chenInBedRef.current = false;
        setChenInBed(false);
        wakeGlowRef.current = 1.0;
        onWakeUp();
      }
      playerPosRef.current.tx = pt.vx;
      playerPosRef.current.ty = pt.vy;
    } else if (chatOpen) {
      // 点击画布其他空白处也立即结束聊天
      closeChat();
    }
  };

  const activeChars = characters ?? CHARACTERS;
  const speaker = activeChars[activeDialogue.speaker];
  const hoveredMeta = hoveredHotspot ? ROOM_HOTSPOTS[hoveredHotspot] : null;
  const recipientNpc = resolveNpcRecipient(selectedHotspot, activeDialogue.speaker);
  const recipientMeta = activeChars[recipientNpc];
  const recipientShortName =
    recipientNpc === 'nurse' ? '责任护士' : recipientMeta.name.replace(/（.*）/, '');

  const handleSubmitMessage = () => {
    const content = draftMsg.trim();
    if (!content) return;
    onSendMessage(recipientNpc, content);
    setDraftMsg('');
    setIsLeavingMsg(false);
  };

  const isTouchPrimary =
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#16111A' }}>
      <canvas
        ref={canvasRef}
        onMouseMove={handleMouseMove}
        onClick={handleClick}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'manipulation',
          cursor: hoveredHotspot ? 'pointer' : 'crosshair',
        }}
      />

      {/* 左上角星露谷时间/血氧/心情木框 HUD */}
      <div className="stardew-hud-top">
        <div className="stardew-clock-box">
          <div className="stardew-clock-row">
            <span>{dayScript.dateLabel}</span>
            <span>{activeBeat.time}</span>
          </div>
          <div className="stardew-stat-row">
            <span>血氧 SpO2 {dayScript.spo2}%</span>
            <span>
              心情 {'♥'.repeat(dayScript.moodScore)}
              {'♡'.repeat(5 - dayScript.moodScore)}
            </span>
          </div>
        </div>

        <div className="stardew-hint-pill">
          {isAutoPlay
            ? `自动演示中  ${activeBeat.time} ${activeBeat.title}（点击画面随时接管操控）`
            : hoveredMeta
              ? `点击互动：${hoveredMeta.name}（${hoveredMeta.shortDesc}）`
              : chenInBed
                ? isTouchPrimary
                  ? `${patientNickname}卧床休养中，点地板起身走动，点人物交谈`
                  : `${patientNickname}正在卧床休养，按 WASD 或点击地板醒来变亮并起身走动`
                : isTouchPrimary
                  ? `点地板走动，点医护或家属交谈与留言`
                  : dayScript.canWalkFreely
                    ? `WASD / 点地板操控${patientNickname}漫步，点击人物交谈或留言`
                    : `WASD / 点地板操控${patientNickname}走动，点击医护、家属或病床互动与留言`}
        </div>
      </div>

      {/* 底部极简星露谷羊皮纸对话框：走开或关闭后立即收起，每次只显示一段话 */}
      {chatOpen && (
      <div className="stardew-dialogue-wrap">
        <div className="stardew-dialogue-box">
          <div className="stardew-portrait-frame">
            <img
              src={isLeavingMsg ? activeChars.chen.stardewPortrait : speaker.stardewPortrait}
              alt={isLeavingMsg ? patientNickname : speaker.name}
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="stardew-speaker-line">
              <span className="stardew-speaker-name">
                {isLeavingMsg ? `${patientNickname} 致 ${recipientShortName}` : speaker.name}
              </span>
              <div className="stardew-speaker-actions" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className={`stardew-msg-toggle ${isLeavingMsg ? 'is-open' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPauseAutoPlayRef.current?.();
                    setIsLeavingMsg((v) => !v);
                  }}
                >
                  {isLeavingMsg ? <X size={12} /> : <MessageSquareHeart size={12} />}
                  <span>{isLeavingMsg ? '返回对话' : `给${recipientShortName}留言`}</span>
                </button>
                {!isLeavingMsg && (
                  <button
                    type="button"
                    className="stardew-next-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNextBeat();
                    }}
                    title="下一段对话"
                  >
                    <StepForward size={12} />
                    <span>下一句</span>
                  </button>
                )}
                <button
                  type="button"
                  className="stardew-next-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeChat();
                  }}
                  title="结束聊天 (ESC)"
                  aria-label="结束聊天"
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            {isLeavingMsg ? (
              <form
                className="stardew-msg-form"
                style={{ marginTop: 6 }}
                onClick={(e) => e.stopPropagation()}
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmitMessage();
                }}
              >
                <input
                  type="text"
                  autoFocus
                  className="stardew-msg-input"
                  value={draftMsg}
                  onChange={(e) => setDraftMsg(e.target.value)}
                  placeholder={`写一句想对${recipientShortName}说的话...`}
                  maxLength={100}
                />
                <button
                  type="submit"
                  className="stardew-msg-send"
                  disabled={!draftMsg.trim()}
                >
                  <Send size={13} />
                  <span>发送</span>
                </button>
              </form>
            ) : (
              <p
                className="stardew-dialogue-text"
                onClick={onNextBeat}
                style={{ cursor: 'pointer', marginTop: 4 }}
                title="点击继续下一句"
              >
                {activeDialogue.text.slice(0, typedLen)}
                {typedLen < activeDialogue.text.length ? '▌' : ''}
              </p>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
