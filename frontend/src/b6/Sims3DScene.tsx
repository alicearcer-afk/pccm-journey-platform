import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BedDouble, Eye, Footprints, MessageSquareHeart, Send, Sparkles, X } from 'lucide-react';
import {
  CHARACTERS,
  CharacterId,
  CharacterMeta,
  DayScript,
  HotspotId,
  InteractionChoice,
  ROOM_HOTSPOTS,
  StoryBeat,
} from './dayScripts';
import {
  NpcMessage,
  NpcRecipientId,
  resolveNpcRecipient,
} from './npcMessages';
import {
  createClockTexture,
  createContactShadowTexture,
  createMedicalTileTextures,
  createWarmWoodFloorTextures,
  createWindowSunbeamTexture,
  drawLiveEcgMonitor,
} from './sims3dTextures';
import {
  buildSims3DArchitecture,
  createSimsMedicalTrolley,
} from './sims3dArchitecture';
import {
  createSimsBedsideRugAndSlippers,
  createSimsMedicalHeadwall,
  createSimsNurseCounterClutter,
  createSimsOverbedTable,
  createSimsSunShafts,
} from './sims3dClutter';
import {
  createSimsHospitalBed,
  createSimsIVStand,
  createSimsMedicalCabinet,
  createSimsNightstand,
  createSimsOperaRadio,
  createSimsPlumbob,
  createSimsPottedPlant,
  createSimsRehabWalker,
  createSimsRollingStool,
  createSimsVentilatorCart,
  createSimsWhiteboard,
  tagInteractive,
} from './sims3dProps';
import {
  createSims3DTurntableCharacter,
  Sims3DTurntableRig,
} from './sims3dTurntable';

interface Sims3DSceneProps {
  dayScript: DayScript;
  activeBeat: StoryBeat;
  npcMessages: NpcMessage[];
  characters?: Record<CharacterId, CharacterMeta>;
  patientNickname?: string;
  isAutoPlay?: boolean;
  directorNonce?: number;
  onPauseAutoPlay?: () => void;
  onBeatChange?: (beatIndex: number) => void;
  onSendMessage: (targetNpc: NpcRecipientId, content: string) => NpcMessage;
}

type ViewPerspective = 'fp' | 'overview';

const SIMS3D_PORTRAIT_URLS: Record<CharacterId, string> = {
  chen: '/assets/sims3d/portrait_chen.jpg',
  doctor: '/assets/sims3d/portrait_doctor.jpg',
  nurse: '/assets/sims3d/portrait_nurse.jpg',
  wife: '/assets/sims3d/portrait_wife.jpg',
  daughter: '/assets/sims3d/portrait_daughter.jpg',
  grandson: '/assets/sims3d/portrait_grandson.jpg',
};

interface ActiveConversation {
  targetId: HotspotId;
  speaker: CharacterId;
  title: string;
  timeLabel?: string;
  category?: StoryBeat['category'];
  categoryLabel?: string;
  text: string;
  thought: string;
  choices: InteractionChoice[];
  beatList: { idx: number; beat: StoryBeat }[];
  currentBeatListPos: number;
  pickedChoiceId: string | null;
}

interface InteractableEntry {
  id: HotspotId;
  charId?: CharacterId;
  label: string;
  pos: THREE.Vector3;
  lookY: number;
  standPoint: THREE.Vector3;
  rig?: Sims3DTurntableRig;
  waving?: boolean;
  promptSprite?: THREE.Sprite;
}

function createPromptBadgeSprite(label: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 84;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.roundRect(14, 10, 228, 54, 27);
  ctx.fill();
  ctx.strokeStyle = '#1E876C';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#1E876C';
  ctx.beginPath();
  ctx.arc(46, 37, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('E', 46, 38);

  ctx.fillStyle = '#1B3047';
  ctx.font = 'bold 21px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label.slice(0, 7), 72, 38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(0.95, 0.31, 1);
  sp.visible = false;
  return sp;
}

function createFloatingEmoteSprite(kind: InteractionChoice['emote']): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.arc(64, 58, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 135, 108, 0.38)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  const iconMap = { heart: '❤️', thumb: '👍', music: '🎵', sparkle: '✨', breath: '🌿' };
  ctx.fillText(iconMap[kind], 64, 60);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(0.48, 0.48, 1);
  return sp;
}

function buildConversationForTarget(
  dayScript: DayScript,
  targetId: HotspotId,
  beatListPos = 0
): ActiveConversation {
  const matchingBeats: { idx: number; beat: StoryBeat }[] = [];
  dayScript.beats.forEach((b, idx) => {
    const isActorMatch = b.actor === targetId;
    const isFocusMatch = b.focusTarget === targetId;
    const isGrandsonMatch =
      (targetId === 'wallArt' || targetId === 'grandson') &&
      (b.focusTarget === 'wallArt' || b.title.includes('风筝'));
    if (isActorMatch || isFocusMatch || isGrandsonMatch) {
      matchingBeats.push({ idx, beat: b });
    }
  });

  if (matchingBeats.length > 0 && targetId !== 'grandson') {
    const safePos = Math.min(beatListPos, matchingBeats.length - 1);
    const chosen = matchingBeats[safePos];
    return {
      targetId,
      speaker: chosen.beat.actor,
      title: chosen.beat.title,
      timeLabel: chosen.beat.time,
      category: chosen.beat.category,
      categoryLabel: chosen.beat.categoryLabel,
      text: chosen.beat.dialogue,
      thought: chosen.beat.patientThought,
      choices: chosen.beat.choices,
      beatList: matchingBeats,
      currentBeatListPos: safePos,
      pickedChoiceId: null,
    };
  }

  if (targetId === 'grandson') {
    return {
      targetId,
      speaker: 'grandson',
      title: dayScript.day === 4 ? '外孙小宝隔窗打气' : '外孙小宝来接外公',
      category: 'family',
      categoryLabel: '亲情陪伴',
      text:
        dayScript.day === 4
          ? '外公看墙上！我画了大大的燕子风筝贴在你床边，等你好了咱们一起去公园放风筝！'
          : '外公你终于转出监护室啦！我天天乖乖听妈妈的话，就等你回家带我去放风筝！',
      thought: '看着 8 岁小宝挥着小手笑眯眯的样子，心里像晒了太阳一样暖融融的。',
      choices: [],
      beatList: matchingBeats,
      currentBeatListPos: 0,
      pickedChoiceId: null,
    };
  }

  const meta = ROOM_HOTSPOTS[targetId];
  const isNpc =
    targetId === 'doctor' ||
    targetId === 'nurse' ||
    targetId === 'wife' ||
    targetId === 'daughter';
  const speaker: CharacterId = isNpc ? targetId : 'chen';
  return {
    targetId,
    speaker,
    title: meta.name,
    category: meta.category,
    categoryLabel: meta.category === 'family' ? '亲情陪伴' : meta.category === 'psychological' ? '心理日常' : '身体叙事',
    text: meta.detailText,
    thought: `我仔细端详着${meta.name}（${meta.shortDesc}）。`,
    choices: [],
    beatList: [],
    currentBeatListPos: 0,
    pickedChoiceId: null,
  };
}

export const Sims3DScene: React.FC<Sims3DSceneProps> = ({
  dayScript,
  activeBeat,
  npcMessages,
  characters,
  patientNickname = '老陈',
  isAutoPlay = false,
  directorNonce = 0,
  onPauseAutoPlay,
  onBeatChange,
  onSendMessage,
}) => {
  const activeChars = characters ?? CHARACTERS;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [perspective, setPerspective] = useState<ViewPerspective>('fp');
  const perspectiveRef = useRef<ViewPerspective>('fp');

  const [inBedPosture, setInBedPosture] = useState<boolean>(!dayScript.canWalkFreely);
  const inBedPostureRef = useRef<boolean>(!dayScript.canWalkFreely);
  const togglePostureActionRef = useRef<((toBed: boolean) => void) | null>(null);
  const directorFocusBeatRef = useRef<((beat: StoryBeat) => void) | null>(null);
  const activeBeatRef = useRef<StoryBeat>(activeBeat);
  activeBeatRef.current = activeBeat;
  const isAutoPlayRef = useRef<boolean>(isAutoPlay);
  isAutoPlayRef.current = isAutoPlay;
  const onPauseAutoPlayRef = useRef(onPauseAutoPlay);
  onPauseAutoPlayRef.current = onPauseAutoPlay;

  const [nearbyPrompt, setNearbyPrompt] = useState<{ id: HotspotId; label: string } | null>(null);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ActiveConversation | null>(null);
  const [draftMsg, setDraftMsg] = useState('');
  const [isLeavingMsg, setIsLeavingMsg] = useState(false);
  const conversationRef = useRef<ActiveConversation | null>(null);
  const talkingTargetRef = useRef<HotspotId | null>(null);
  const emoteQueueRef = useRef<{ id: number; kind: InteractionChoice['emote']; target: HotspotId } | null>(null);

  const closeConversation = () => {
    setConversation(null);
    setIsLeavingMsg(false);
    setDraftMsg('');
  };

  useEffect(() => {
    closeConversation();
    conversationRef.current = null;
    talkingTargetRef.current = null;
    const startBed = !dayScript.canWalkFreely;
    setInBedPosture(startBed);
    inBedPostureRef.current = startBed;
  }, [dayScript.day, dayScript.canWalkFreely]);

  useEffect(() => {
    conversationRef.current = conversation;
    talkingTargetRef.current = conversation ? conversation.targetId : null;
  }, [conversation]);

  useEffect(() => {
    perspectiveRef.current = perspective;
  }, [perspective]);

  // 自动播放或外部点击「下一时段」/时段导览条时，平滑驱动 3D 运镜、时辰光影与对话展示（零闪屏）
  useEffect(() => {
    if (!isAutoPlay && directorNonce === 0) return;
    directorFocusBeatRef.current?.(activeBeat);
  }, [activeBeat.id, isAutoPlay, directorNonce, activeBeat]);

  const openConversation = (targetId: HotspotId, beatListPos = 0) => {
    const conv = buildConversationForTarget(dayScript, targetId, beatListPos);
    setConversation(conv);
    setDraftMsg('');
    setIsLeavingMsg(false);
    if (conv.beatList.length > 0 && onBeatChange) {
      onBeatChange(conv.beatList[conv.currentBeatListPos].idx);
    }
  };

  const handleSubmit3DMessage = () => {
    if (!conversation) return;
    const content = draftMsg.trim();
    if (!content) return;
    const recipientNpc = resolveNpcRecipient(conversation.targetId, conversation.speaker);
    const saved = onSendMessage(recipientNpc, content);
    setConversation((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        speaker: recipientNpc,
        text: saved.replyText,
        choices: [],
      };
    });
    emoteQueueRef.current = {
      id: Date.now(),
      kind: saved.replyEmote,
      target: conversation.targetId,
    };
    setDraftMsg('');
    setIsLeavingMsg(false);
  };

  const handlePickChoice = (ch: InteractionChoice) => {
    setConversation((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        speaker: ch.replySpeaker,
        text: ch.replyText,
        thought: ch.chenFeeling,
        pickedChoiceId: ch.id,
      };
    });
    emoteQueueRef.current = {
      id: Date.now(),
      kind: ch.emote,
      target: conversation?.targetId ?? 'bed',
    };
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isWard = dayScript.roomType === 'ward';
    const initialTod = activeBeatRef.current.timeOfDay;
    const isEvening = initialTod === 'evening';

    const scene = new THREE.Scene();
    const brightBgHex = isWard ? '#EEF6FC' : '#E6EEF6';
    const afternoonBgHex = '#F4EAE0';
    const dimBgHex = '#232D42';
    const bgColor = new THREE.Color(
      initialTod === 'afternoon' ? afternoonBgHex : isEvening && inBedPostureRef.current ? dimBgHex : brightBgHex
    );
    const brightBgColor = new THREE.Color(brightBgHex);
    const afternoonBgColor = new THREE.Color(afternoonBgHex);
    const dimBgColor = new THREE.Color(dimBgHex);
    scene.background = bgColor;
    scene.fog = new THREE.Fog(bgColor.clone(), 18, 36);

    const camera = new THREE.PerspectiveCamera(
      58, // 第一人称自然宽广人眼视野，无鱼眼畸变
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.08,
      100
    );

    const isCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.touchAction = 'none';
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isEvening ? 0.92 : 0.98;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = isEvening ? 0.36 : 0.56;

    // 俯视全景辅助 OrbitControls（第一人称模式下自动禁用，切到俯视全景时启用）
    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.075;
    orbitControls.target.set(0.3, 1.0, -0.15);
    orbitControls.minDistance = 3.5;
    orbitControls.maxDistance = 12.5;
    orbitControls.maxPolarAngle = Math.PI / 2.12;
    orbitControls.minPolarAngle = Math.PI / 6.5;
    orbitControls.enabled = perspectiveRef.current === 'overview';

    // 柔和模拟人生 4 高调暖白光影（冷暖漫反射均衡，拒绝死灰塑料感）
    const hemi = new THREE.HemisphereLight(
      isEvening ? '#98B2DC' : '#FFFDF8',
      isWard ? '#D6BD9F' : '#C9C2B6',
      isEvening ? 0.68 : 0.96
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      initialTod === 'afternoon' ? '#FFD8A4' : isEvening ? '#93AEE6' : '#FFF6E5',
      isEvening ? 0.52 : 1.18
    );
    sun.position.set(5.4, 8.2, 4.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 24;
    sun.shadow.camera.left = -6.5;
    sun.shadow.camera.right = 6.5;
    sun.shadow.camera.top = 6.5;
    sun.shadow.camera.bottom = -6.5;
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 3.0;
    scene.add(sun);

    const fillLight = new THREE.DirectionalLight('#EEF5FF', isEvening ? 0.32 : 0.48);
    fillLight.position.set(-5.0, 4.0, 4.8);
    scene.add(fillLight);

    const ceilingLight = new THREE.PointLight('#FFF7E6', isEvening ? 1.85 : 0.95, 12, 1.35);
    ceilingLight.position.set(0.2, 3.22, 0.25);
    scene.add(ceilingLight);

    const headLamp = new THREE.PointLight('#FFE6B3', isEvening ? 2.15 : 0.68, 6.4, 1.55);
    headLamp.position.set(0.55, 2.25, -1.75);
    scene.add(headLamp);

    const texLoader = new THREE.TextureLoader();
    const loadSRGB = (url: string, onLoad?: (t: THREE.Texture) => void) => {
      const t = texLoader.load(url, (loaded) => onLoad?.(loaded));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    };

    const parkTex = loadSRGB('/assets/sims3d/tex_park_window.jpg');
    const xrayTex = loadSRGB('/assets/sims3d/tex_xray_lightbox.jpg');
    const medShelfTex = loadSRGB('/assets/sims3d/tex_med_shelf.jpg');
    const botanicalTex = loadSRGB('/assets/sims3d/tex_botanical_art.jpg');
    const kiteTex = loadSRGB('/assets/grandson_kite_drawing.jpg');
    const rugTex = loadSRGB('/assets/sims3d/tex_woven_rug.jpg');
    // Nano Banana 3 全套模拟人生 4 Alpha CC 建筑与软装材质
    const wallIcuTex = loadSRGB('/assets/sims3d/tex_wall_icu_wainscot.jpg');
    const wallWardTex = loadSRGB('/assets/sims3d/tex_wall_ward_warm.jpg');
    const doorTex = loadSRGB('/assets/sims3d/tex_hospital_door.jpg');
    const duvetTex = loadSRGB('/assets/sims3d/tex_duvet_quilted.jpg');
    const knitThrowTex = loadSRGB('/assets/sims3d/tex_knit_throw.jpg');
    const floorTileTex = loadSRGB('/assets/sims3d/tex_floor_medical_terrazzo.jpg');
    const healingArtTex = loadSRGB('/assets/sims3d/tex_ward_poster_healing.jpg');
    const privacyCurtainTex = loadSRGB('/assets/sims3d/tex_privacy_curtain.jpg');
    const runnerRugTex = loadSRGB('/assets/sims3d/tex_bedside_runner.jpg');
    const healingPosterTex = loadSRGB('/assets/sims3d/tex_poster_breathing_guide.jpg');
    const bulletinBoardTex = loadSRGB('/assets/sims3d/tex_corridor_board.jpg');
    const flutedOakTex = loadSRGB('/assets/sims3d/tex_credenza_fluted_oak.jpg');
    floorTileTex.wrapS = floorTileTex.wrapT = THREE.RepeatWrapping;
    floorTileTex.repeat.set(2.8, 2.4);
    duvetTex.wrapS = duvetTex.wrapT = THREE.RepeatWrapping;
    knitThrowTex.wrapS = knitThrowTex.wrapT = THREE.RepeatWrapping;
    knitThrowTex.repeat.set(2.2, 1.2);

    let chenBedMeshRef: THREE.Mesh | null = null;
    const chenBedTex = loadSRGB('/assets/sims3d/char_chen_bed_natural.png', (loaded) => {
      if (chenBedMeshRef && loaded.image?.naturalHeight) {
        const aspect = loaded.image.naturalWidth / loaded.image.naturalHeight;
        const h = 1.05;
        chenBedMeshRef.geometry.dispose();
        chenBedMeshRef.geometry = new THREE.PlaneGeometry(h * aspect, h);
      }
    });
    const shadowTex = createContactShadowTexture(0.38);

    // === 1. 360° Sims 4 Alpha CC 精装病房建筑空间 ===
    const cutawayCapMat = new THREE.MeshStandardMaterial({ color: '#394764', roughness: 0.72 });
    const outerShellMat = new THREE.MeshStandardMaterial({ color: '#E8ECEF', roughness: 0.85 });

    const floorTexSet = isWard ? createWarmWoodFloorTextures() : createMedicalTileTextures();
    const floorMat = isWard
      ? new THREE.MeshStandardMaterial({
          map: floorTexSet.map,
          roughnessMap: floorTexSet.roughnessMap,
          roughness: 0.62,
          metalness: 0.04,
        })
      : new THREE.MeshStandardMaterial({
          map: floorTileTex,
          roughnessMap: floorTexSet.roughnessMap,
          bumpMap: floorTileTex,
          bumpScale: 0.006,
          roughness: 0.42,
          metalness: 0.05,
        });

    const roomW = 6.6;
    const roomD = 5.8;
    const corridorW = isWard ? 0 : 1.75;
    const totalW = roomW + corridorW;
    const wallH = 3.55;

    const mainFloor = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.24, roomD), floorMat);
    mainFloor.position.set(0, -0.12, 0);
    mainFloor.receiveShadow = true;
    mainFloor.userData.isWalkableFloor = true;
    scene.add(mainFloor);

    const baseSkirt = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 0.16, 0.16, roomD + 0.16),
      new THREE.MeshStandardMaterial({ color: '#2F3952', roughness: 0.78 })
    );
    baseSkirt.position.set(corridorW / 2, -0.26, 0);
    scene.add(baseSkirt);

    if (!isWard) {
      const corrTileMap = floorTileTex.clone();
      corrTileMap.wrapS = corrTileMap.wrapT = THREE.RepeatWrapping;
      corrTileMap.repeat.set(0.95, 2.4);
      corrTileMap.needsUpdate = true;
      const corrFloor = new THREE.Mesh(
        new THREE.BoxGeometry(corridorW, 0.24, roomD),
        new THREE.MeshStandardMaterial({
          map: corrTileMap,
          color: '#EFF3F7',
          roughness: 0.45,
          metalness: 0.04,
        })
      );
      corrFloor.position.set(roomW / 2 + corridorW / 2, -0.12, 0);
      corrFloor.receiveShadow = true;
      scene.add(corrFloor);
    }

    const wallTex = isWard ? wallWardTex : wallIcuTex;
    wallTex.wrapS = THREE.RepeatWrapping;
    wallTex.wrapT = THREE.ClampToEdgeWrapping;
    wallTex.repeat.set(2.4, 1);
    const wallInnerMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.84, metalness: 0.02 });

    // 后墙
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.18, wallH, 0.18), [
      outerShellMat,
      outerShellMat,
      cutawayCapMat,
      outerShellMat,
      wallInnerMat,
      outerShellMat,
    ]);
    backWall.position.set(corridorW / 2, wallH / 2, -roomD / 2 + 0.04);
    backWall.receiveShadow = true;
    scene.add(backWall);

    // 左墙
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, wallH, roomD), [
      wallInnerMat,
      outerShellMat,
      cutawayCapMat,
      outerShellMat,
      outerShellMat,
      outerShellMat,
    ]);
    leftWall.position.set(-roomW / 2 + 0.04, wallH / 2, 0);
    leftWall.receiveShadow = true;
    scene.add(leftWall);

    // Sims 4 Alpha CC 完整精装建筑构件、前墙北欧门、陪护软装角、吊顶灯带、弧形褶皱拉帘与阳光探视走廊
    const {
      fpEnclosureGroup,
      panelLampMat,
      sconceLampMat,
      floorLampLight,
      corridorLight,
    } = buildSims3DArchitecture({
      scene,
      isWard,
      isEvening,
      roomW,
      roomD,
      corridorW,
      wallH,
      fpVisible: perspectiveRef.current === 'fp',
      textures: {
        wallIcuTex,
        wallWardTex,
        doorTex,
        knitThrowTex,
        floorTileTex,
        healingArtTex,
        botanicalArtTex: botanicalTex,
        privacyCurtainTex,
        healingPosterTex,
        bulletinBoardTex,
        flutedOakTex,
        kiteTex,
        shadowTex,
      },
    });

    if (isWard) {
      const rug = new THREE.Mesh(
        new RoundedBoxGeometry(3.45, 0.025, 2.55, 3, 0.01),
        new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92 })
      );
      rug.position.set(0.35, 0.012, 0.95);
      rug.receiveShadow = true;
      rug.userData.isWalkableFloor = true;
      scene.add(rug);
    }

    if (!isEvening) {
      const sunbeamTex = createWindowSunbeamTexture(initialTod === 'afternoon' ? '#FFE2A8' : '#FFF9E2');
      const sunbeam = new THREE.Mesh(
        new THREE.PlaneGeometry(2.8, 2.6),
        new THREE.MeshBasicMaterial({
          map: sunbeamTex,
          transparent: true,
          opacity: initialTod === 'afternoon' ? 0.14 : 0.1,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      sunbeam.rotation.x = -Math.PI / 2;
      sunbeam.rotation.z = -0.22;
      sunbeam.position.set(1.35, 0.018, 0.35);
      scene.add(sunbeam);
    }

    // === 2. 窗景 + 纱帘 ===
    const winGroup = new THREE.Group();
    const winW = isWard ? 2.15 : 1.78;
    const winH = isWard ? 1.88 : 1.56;
    const frameMat = new THREE.MeshStandardMaterial({ color: '#FAF8F5', roughness: 0.45 });

    const frameDepth = 0.16;
    const topBar = new THREE.Mesh(new RoundedBoxGeometry(winW + 0.18, 0.1, frameDepth, 3, 0.02), frameMat);
    topBar.position.y = winH / 2 + 0.04;
    const botSill = new THREE.Mesh(new RoundedBoxGeometry(winW + 0.26, 0.08, frameDepth + 0.12, 3, 0.02), frameMat);
    botSill.position.set(0, -winH / 2 - 0.04, 0.06);
    const leftBar = new THREE.Mesh(new RoundedBoxGeometry(0.1, winH + 0.1, frameDepth, 3, 0.02), frameMat);
    leftBar.position.x = -winW / 2 - 0.04;
    const rightBar = leftBar.clone();
    rightBar.position.x = winW / 2 + 0.04;
    winGroup.add(topBar, botSill, leftBar, rightBar);

    const viewPlaneMat = new THREE.MeshBasicMaterial({
      map: parkTex,
      color: isEvening && inBedPostureRef.current ? '#4C6494' : initialTod === 'afternoon' ? '#FFF0D6' : '#FFFFFF',
    });
    const viewPlane = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), viewPlaneMat);
    viewPlane.position.z = 0.01;
    winGroup.add(viewPlane);

    const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.04, winH, 0.05), frameMat);
    mullV.position.z = 0.04;
    const mullH = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.04, 0.05), frameMat);
    mullH.position.z = 0.04;
    winGroup.add(mullV, mullH);

    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, winW + 0.62, 12),
      new THREE.MeshStandardMaterial({ color: '#D7C3A3', metalness: 0.6, roughness: 0.35 })
    );
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, winH / 2 + 0.18, 0.11);
    winGroup.add(rod);

    const curtainMat = new THREE.MeshStandardMaterial({
      color: isWard ? '#FFFDF8' : '#F4F8FC',
      roughness: 0.88,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const brassTie = new THREE.MeshStandardMaterial({ color: '#D2AE7D', metalness: 0.72, roughness: 0.3 });
    // 双侧自然波浪褶皱亚麻窗帘 + 黄铜束带（告别生硬直筒圆柱！）
    [-1, 1].forEach((side) => {
      const drapeGeo = new THREE.PlaneGeometry(0.42, winH + 0.44, 18, 12);
      const pos = drapeGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const u = (px + 0.21) / 0.42;
        const v = (py + (winH + 0.44) / 2) / (winH + 0.44);
        // 中下部微向窗外收束形成优雅束腰褶皱
        const pinch = Math.exp(-Math.pow((v - 0.34) / 0.16, 2));
        pos.setX(i, px * (1 - pinch * 0.24) + side * pinch * 0.05);
        pos.setZ(i, Math.sin(u * Math.PI * 6) * 0.045 * (1 - pinch * 0.35));
      }
      drapeGeo.computeVertexNormals();
      const drape = new THREE.Mesh(drapeGeo, curtainMat);
      drape.position.set(side * (winW / 2 - 0.06), -0.04, 0.12);
      drape.castShadow = true;
      winGroup.add(drape);

      // 束带环
      const tieRing = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.011, 8, 18), brassTie);
      tieRing.rotation.x = Math.PI / 2;
      tieRing.position.set(side * (winW / 2 + 0.01), -0.34, 0.12);
      winGroup.add(tieRing);
    });

    // 窗台错落三件微摆件（多肉盆栽 + 温润原木小鸟 + 迷你白瓷浇水壶）
    const sillPlant = createSimsPottedPlant('mini');
    sillPlant.scale.setScalar(0.76);
    sillPlant.position.set(-winW / 4 - 0.08, -winH / 2, 0.08);
    const sillBird = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#D8B78E', roughness: 0.5 })
    );
    sillBird.scale.set(1.35, 0.9, 0.85);
    sillBird.position.set(0.18, -winH / 2 + 0.045, 0.09);
    const sillCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.048, 0.088, 14),
      new THREE.MeshStandardMaterial({ color: '#E2EFE9', roughness: 0.28 })
    );
    sillCup.position.set(winW / 4 + 0.14, -winH / 2 + 0.045, 0.08);
    winGroup.add(sillPlant, sillBird, sillCup);

    // 日间柔和斜射体积晨光束（极具 Sims 4 阳光明媚治愈感！）
    if (!isEvening) {
      const shafts = createSimsSunShafts(initialTod === 'afternoon' ? '#FFE4B0' : '#FFF8E2');
      shafts.position.set(-0.25, -winH / 2 - 0.35, 0.12);
      winGroup.add(shafts);
    }

    winGroup.position.set(isWard ? 2.15 : 2.12, 2.02, -roomD / 2 + 0.14);
    tagInteractive(winGroup, 'window');
    scene.add(winGroup);

    // === 3. 墙面与医疗陈设 ===
    if (!isWard) {
      const xrayGroup = new THREE.Group();
      const xrayFrame = new THREE.Mesh(
        new RoundedBoxGeometry(1.38, 0.92, 0.06, 3, 0.015),
        new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.35, roughness: 0.4 })
      );
      xrayFrame.castShadow = true;
      const xrayFace = new THREE.Mesh(
        new THREE.PlaneGeometry(1.28, 0.82),
        new THREE.MeshStandardMaterial({
          map: xrayTex,
          emissive: '#DCEEFF',
          emissiveMap: xrayTex,
          emissiveIntensity: isEvening ? 0.72 : 0.42,
          roughness: 0.3,
        })
      );
      xrayFace.position.z = 0.033;
      xrayGroup.add(xrayFrame, xrayFace);
      xrayGroup.position.set(-1.95, 2.38, -roomD / 2 + 0.16);
      scene.add(xrayGroup);
    }

    const ecgCanvas = document.createElement('canvas');
    ecgCanvas.width = 420;
    ecgCanvas.height = 250;
    const ecgCtx = ecgCanvas.getContext('2d')!;
    const ecgTexture = new THREE.CanvasTexture(ecgCanvas);
    ecgTexture.colorSpace = THREE.SRGBColorSpace;

    const monitorGroup = new THREE.Group();
    const monCasing = new THREE.Mesh(
      new RoundedBoxGeometry(1.16, 0.78, 0.18, 4, 0.045),
      new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.35, metalness: 0.08 })
    );
    monCasing.castShadow = true;
    const monAccent = new THREE.Mesh(
      new RoundedBoxGeometry(1.18, 0.08, 0.19, 3, 0.02),
      new THREE.MeshStandardMaterial({ color: '#5D87B0', roughness: 0.4 })
    );
    monAccent.position.y = 0.37;
    const monScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.62),
      new THREE.MeshBasicMaterial({ map: ecgTexture })
    );
    monScreen.position.set(-0.02, -0.02, 0.095);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, -0.08),
      new THREE.Vector3(-0.06, -0.06, -0.26),
      new THREE.Vector3(-0.14, 0.04, -0.44),
    ]);
    const monArm = new THREE.Mesh(
      new THREE.TubeGeometry(armCurve, 12, 0.032, 8, false),
      new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.7, roughness: 0.25 })
    );
    monitorGroup.add(monCasing, monAccent, monScreen, monArm);
    monitorGroup.position.set(-0.68, 2.38, -roomD / 2 + 0.56);
    monitorGroup.rotation.y = 0.22;
    monitorGroup.rotation.x = 0.08;
    tagInteractive(monitorGroup, 'monitor');
    scene.add(monitorGroup);

    // 高精度三甲医院床头设备带（双色橡木+氧气流量计湿化瓶+壁挂血压计+呼叫器+上下间接灯带）
    const headwall = createSimsMedicalHeadwall(isEvening);
    headwall.position.set(0.55, 1.88, -roomD / 2 + 0.18);
    scene.add(headwall);

    let clockTex = createClockTexture(activeBeatRef.current.time);
    const clockFaceMat = new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.45 });
    const clockMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.07, 36),
      [
        new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.5, roughness: 0.3 }),
        clockFaceMat,
        new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.4 }),
      ]
    );
    clockMesh.rotation.x = Math.PI / 2;
    clockMesh.position.set(0.62, 2.86, -roomD / 2 + 0.16);
    scene.add(clockMesh);

    const medCab = createSimsMedicalCabinet(medShelfTex, shadowTex);
    // 护理台嵌入式不锈钢洗手盆、感应龙头、护理笔记本电脑、听诊器与蓝白防滑地垫
    medCab.add(createSimsNurseCounterClutter(shadowTex));
    medCab.position.set(-roomW / 2 + 0.48, 0, -1.05);
    scene.add(medCab);

    const cabOrchid = createSimsPottedPlant('orchid');
    cabOrchid.position.set(-roomW / 2 + 0.56, 0.88, -0.18);
    scene.add(cabOrchid);

    if (dayScript.day >= 6) {
      const radio = createSimsOperaRadio();
      radio.position.set(-roomW / 2 + 0.52, 0.88, -1.45);
      radio.rotation.y = Math.PI / 2 - 0.15;
      tagInteractive(radio, 'radio');
      scene.add(radio);
    }

    const artGroup = new THREE.Group();
    const artFrame = new THREE.Mesh(
      new RoundedBoxGeometry(0.07, 1.32, 1.06, 3, 0.02),
      new THREE.MeshStandardMaterial({ color: '#CFAF8A', roughness: 0.52 })
    );
    artFrame.castShadow = true;
    const artMatBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(0.94, 1.18),
      new THREE.MeshStandardMaterial({ color: '#FAF8F3', roughness: 0.85 })
    );
    artMatBoard.rotation.y = Math.PI / 2;
    artMatBoard.position.x = 0.038;
    const artPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.82, 1.04),
      new THREE.MeshStandardMaterial({
        map: dayScript.day >= 4 ? kiteTex : botanicalTex,
        roughness: 0.6,
      })
    );
    artPlane.rotation.y = Math.PI / 2;
    artPlane.position.x = 0.043;
    artGroup.add(artFrame, artMatBoard, artPlane);
    artGroup.position.set(-roomW / 2 + 0.16, 1.98, 1.15);
    tagInteractive(artGroup, 'wallArt');
    scene.add(artGroup);

    const cornerPlant = createSimsPottedPlant('tall', shadowTex);
    cornerPlant.position.set(-roomW / 2 + 0.62, 0, 2.05);
    scene.add(cornerPlant);

    // === 4. 全 3D 病床（贴入 Nano Banana 3 褶皱棉被与针织搭毯）、医疗设备与生活道具 ===
    const { group: bedGroup, duvet, chenBedMesh, emptyBedExtras } = createSimsHospitalBed({
      day: dayScript.day,
      isWard,
      canWalkFreely: dayScript.canWalkFreely,
      bedChenTex: chenBedTex,
      shadowTex,
      duvetTex,
      knitThrowTex,
    });
    chenBedMeshRef = chenBedMesh;
    bedGroup.position.set(0.55, 0, -1.12);
    tagInteractive(bedGroup, 'bed');
    scene.add(bedGroup);

    const stool = createSimsRollingStool(shadowTex);
    stool.position.set(-1.32, 0, 1.48);
    scene.add(stool);

    // 精致不锈钢三层移动治疗车（满满瓶罐与毛巾，提升 Sims 4 真实医院密度）
    const trolley = createSimsMedicalTrolley(shadowTex);
    trolley.position.set(-2.38, 0, 0.42);
    trolley.rotation.y = 0.28;
    scene.add(trolley);

    // 编织床边防滑垫 + 成对软绒住院拖鞋（极具模拟人生生活叙事感！）
    const bedsideRug = createSimsBedsideRugAndSlippers(runnerRugTex, shadowTex);
    bedsideRug.position.set(1.82, isWard ? 0.015 : 0.0, -0.62);
    scene.add(bedsideRug);

    // 精致床旁 C 型移动护理餐桌（玻璃水壶、吸管杯、果盘苹果蜜橘、老花镜、翻开的宣教手册）
    const overbedTable = createSimsOverbedTable(shadowTex);
    if (isWard) {
      overbedTable.position.set(2.48, 0, -0.88);
      overbedTable.rotation.y = 0.35;
    } else {
      overbedTable.position.set(1.72, 0, 0.42);
      overbedTable.rotation.y = -0.22;
    }
    scene.add(overbedTable);

    if (dayScript.day <= 6) {
      const ivStand = createSimsIVStand(shadowTex);
      ivStand.position.set(-0.55, 0, -1.85);
      tagInteractive(ivStand, 'niv');
      scene.add(ivStand);

      const ventCart = createSimsVentilatorCart(dayScript, shadowTex);
      ventCart.position.set(-1.26, 0, -1.22);
      ventCart.rotation.y = 0.32;
      tagInteractive(ventCart, 'niv');
      scene.add(ventCart);
    } else {
      const walker = createSimsRehabWalker(shadowTex);
      walker.position.set(0.35, 0, 1.82);
      tagInteractive(walker, 'walker');
      scene.add(walker);
    }

    const { group: nightstand, steamParticles } = createSimsNightstand(dayScript.day, shadowTex);
    nightstand.position.set(1.94, 0, -1.88);
    scene.add(nightstand);

    if (dayScript.day >= 4 && dayScript.day <= 6) {
      const wb = createSimsWhiteboard(shadowTex);
      wb.position.set(-1.52, 0, 0.36);
      wb.rotation.y = 0.78;
      tagInteractive(wb, 'whiteboard');
      scene.add(wb);
    }

    // === 5. SIMS 4 360° 八方位 NPC + 仅在俯视模式可见的主人公老陈替身 ===
    const createdRigs: Sims3DTurntableRig[] = [];

    const chenOverviewRig = createSims3DTurntableCharacter({
      id: 'chen',
      texLoader,
      shadowTex,
      initialYaw: Math.PI * 0.85,
    });
    chenOverviewRig.root.position.set(0.35, 0, 1.45);
    chenOverviewRig.root.visible = false; // 第一人称下用户本人就是老陈，隐藏自身替身
    scene.add(chenOverviewRig.root);
    createdRigs.push(chenOverviewRig);

    const plumbob = createSimsPlumbob(dayScript.plumbobHex);
    plumbob.visible = false; // 仅在俯视全景下显示头顶绿宝石
    scene.add(plumbob);

    const moveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.24, 28),
      new THREE.MeshBasicMaterial({ color: '#1E876C', side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    moveRing.rotation.x = -Math.PI / 2;
    moveRing.position.y = 0.03;
    scene.add(moveRing);

    const interactables: InteractableEntry[] = [
      {
        id: 'bed',
        label: '回到病床休养',
        pos: new THREE.Vector3(0.55, 0.9, -1.12),
        lookY: 1.0,
        standPoint: new THREE.Vector3(0.55, 0, 0.62),
      },
      {
        id: 'monitor',
        label: '查看心电监护仪',
        pos: new THREE.Vector3(-0.68, 2.25, -2.3),
        lookY: 2.25,
        standPoint: new THREE.Vector3(-0.52, 0, -0.35),
      },
      {
        id: 'wallArt',
        label: dayScript.day >= 4 ? '细看小宝风筝画' : '欣赏墙面画作',
        pos: new THREE.Vector3(-3.0, 1.92, 1.15),
        lookY: 1.92,
        standPoint: new THREE.Vector3(-1.55, 0, 1.15),
      },
      {
        id: 'window',
        label: '望向窗外花园',
        pos: new THREE.Vector3(2.12, 1.85, -2.5),
        lookY: 1.85,
        standPoint: new THREE.Vector3(1.95, 0, -0.55),
      },
    ];

    if (dayScript.day <= 6) {
      interactables.push({
        id: 'niv',
        label: '查看呼吸机支持',
        pos: new THREE.Vector3(-1.26, 1.35, -1.22),
        lookY: 1.35,
        standPoint: new THREE.Vector3(-0.75, 0, -0.15),
      });
    } else {
      interactables.push({
        id: 'walker',
        label: '扶助行器康复漫步',
        pos: new THREE.Vector3(0.35, 0.9, 1.82),
        lookY: 0.95,
        standPoint: new THREE.Vector3(0.35, 0, 1.15),
      });
    }
    if (dayScript.day >= 4 && dayScript.day <= 6) {
      interactables.push({
        id: 'whiteboard',
        label: '查看床旁写字板',
        pos: new THREE.Vector3(-1.52, 1.25, 0.36),
        lookY: 1.25,
        standPoint: new THREE.Vector3(-0.55, 0, 0.65),
      });
    }
    if (dayScript.day >= 5) {
      interactables.push({
        id: 'thermos',
        label: '看看小米粥保温桶',
        pos: new THREE.Vector3(1.94, 0.95, -1.88),
        lookY: 0.95,
        standPoint: new THREE.Vector3(1.82, 0, -0.65),
      });
    }
    if (dayScript.day >= 6) {
      interactables.push({
        id: 'radio',
        label: '听听戏曲收音机',
        pos: new THREE.Vector3(-2.75, 1.05, -1.45),
        lookY: 1.05,
        standPoint: new THREE.Vector3(-1.65, 0, -1.05),
      });
    }

    const spawnNpc = (
      charId: CharacterId,
      hotspot: HotspotId,
      pos: [number, number, number],
      standPoint: [number, number, number],
      facingYaw: number,
      opts?: { waving?: boolean }
    ) => {
      const rig = createSims3DTurntableCharacter({
        id: charId,
        texLoader,
        shadowTex,
        initialYaw: facingYaw,
      });
      rig.root.position.set(pos[0], pos[1], pos[2]);
      tagInteractive(rig.root, hotspot);
      scene.add(rig.root);
      createdRigs.push(rig);

      const shortName =
        charId === 'nurse' ? '责任护士' : activeChars[charId].name.replace(/（.*）/, '');
      const prompt = createPromptBadgeSprite(shortName);
      prompt.position.set(pos[0], rig.height + 0.24, pos[2]);
      scene.add(prompt);

      interactables.push({
        id: hotspot,
        charId,
        label: `与${activeChars[charId].name.replace(/（.*）/, '')}交谈`,
        pos: new THREE.Vector3(...pos),
        lookY: charId === 'grandson' ? 0.92 : 1.48,
        standPoint: new THREE.Vector3(...standPoint),
        rig,
        waving: opts?.waving,
        promptSprite: prompt,
      });
    };

    // 李明远医生
    if (dayScript.presentCharacters.includes('doctor')) {
      const docPos: [number, number, number] = isWard ? [-0.48, 0, -0.35] : [-0.72, 0, 0.15];
      const docYaw = Math.atan2((isWard ? 0.25 : 0.55) - docPos[0], (isWard ? 2.02 : -1.35) - docPos[2]);
      spawnNpc('doctor', 'doctor', docPos, [docPos[0] + 0.45, 0, docPos[2] + 1.05], docYaw);
    }

    // 张护士
    if (dayScript.presentCharacters.includes('nurse')) {
      const nPos: [number, number, number] = isWard ? [-1.58, 0, 0.35] : [1.82, 0, -0.32];
      const nYaw = Math.atan2((isWard ? 0.25 : 0.55) - nPos[0], (isWard ? 2.02 : -1.35) - nPos[2]);
      spawnNpc('nurse', 'nurse', nPos, [nPos[0] + (isWard ? 0.85 : -0.42), 0, nPos[2] + 0.95], nYaw);
    }

    // 老伴
    if (dayScript.day === 2 || dayScript.day === 4 || dayScript.day === 7) {
      const wPos: [number, number, number] =
        dayScript.day === 4 ? [roomW / 2 + 0.72, 0, -1.25] : dayScript.day === 7 ? [1.38, 0, 0.08] : [1.85, 0, 0.65];
      const wStand: [number, number, number] =
        dayScript.day === 4 ? [roomW / 2 - 0.68, 0, -0.85] : [wPos[0] - 0.88, 0, wPos[2] + 0.65];
      const wYaw = Math.atan2((isWard ? 0.25 : 0.55) - wPos[0], (isWard ? 2.02 : -1.35) - wPos[2]);
      spawnNpc('wife', 'wife', wPos, wStand, wYaw, { waving: dayScript.day === 4 });
    }

    // 女儿
    if (dayScript.day === 1 || dayScript.day === 3 || dayScript.day === 4 || dayScript.day === 7) {
      const dPos: [number, number, number] =
        dayScript.day === 4 ? [roomW / 2 + 0.78, 0, -0.35] : dayScript.day === 7 ? [-1.05, 0, 0.32] : [1.88, 0, 0.82];
      const dStand: [number, number, number] =
        dayScript.day === 4 ? [roomW / 2 - 0.68, 0, -0.25] : [dPos[0] + (dayScript.day === 7 ? 0.85 : -0.85), 0, dPos[2] + 0.55];
      const dYaw = Math.atan2((isWard ? 0.25 : 0.55) - dPos[0], (isWard ? 2.02 : -1.35) - dPos[2]);
      spawnNpc('daughter', 'daughter', dPos, dStand, dYaw, { waving: dayScript.day === 4 });
    }

    // 外孙小宝
    if (dayScript.day === 4 || dayScript.day === 7) {
      const bPos: [number, number, number] =
        dayScript.day === 4 ? [roomW / 2 + 0.64, 0, 0.48] : [0.68, 0, 0.34];
      const bStand: [number, number, number] =
        dayScript.day === 4 ? [roomW / 2 - 0.68, 0, 0.38] : [0.35, 0, 1.38];
      const bYaw = Math.atan2((isWard ? 0.25 : 0.55) - bPos[0], (isWard ? 2.02 : -1.35) - bPos[2]);
      spawnNpc('grandson', 'grandson', bPos, bStand, bYaw, { waving: true });
    }

    // === 6. 第一人称主相机状态（卧床眼高 1.42m / 起身平视眼高 1.58m） ===
    const BED_EYE_POS = new THREE.Vector3(0.55, dayScript.day >= 6 ? 1.48 : 1.42, -1.52);
    const STAND_START_POS = isWard ? new THREE.Vector3(0.25, 1.58, 2.04) : new THREE.Vector3(0.55, 1.58, 0.82);

    // 初始朝向：第 1-6 天在床上默认自然朝向病房正前方略偏右（一眼看见张护士、脚下蓝被、右侧玻璃探视走廊与阳光窗！）
    // 第 7 天站立在阳光康复病房前部，默认朝向病房中央迎接你的全家与医护（-Z 方向）！
    const fpPos = (inBedPostureRef.current ? BED_EYE_POS : STAND_START_POS).clone();
    let fpYaw = inBedPostureRef.current ? (dayScript.day === 4 ? 0.62 : 0.16) : Math.PI; // yaw=0 看 +Z，yaw=PI 看 -Z
    let fpPitch = inBedPostureRef.current ? -0.14 : -0.06;
    let fpTargetYaw: number | null = null;
    let fpTargetPitch: number | null = null;

    // 把相机设为 YXZ 欧拉序，完美符合人眼左右转头(Y)+抬头低头(X)
    camera.rotation.order = 'YXZ';

    const syncVisibilityForMode = () => {
      const isFp = perspectiveRef.current === 'fp';
      fpEnclosureGroup.visible = isFp;
      orbitControls.enabled = !isFp;
      if (isFp) {
        camera.fov = 58;
        camera.updateProjectionMatrix();
        chenOverviewRig.root.visible = false;
        plumbob.visible = false;
        if (chenBedMesh) chenBedMesh.visible = false;
        emptyBedExtras.visible = true;
      } else {
        camera.fov = 34;
        camera.updateProjectionMatrix();
        camera.position.set(6.4, 5.4, 6.8);
        orbitControls.target.set(0.3, 1.0, -0.15);
        orbitControls.update();
        plumbob.visible = true;
        if (inBedPostureRef.current) {
          if (chenBedMesh) chenBedMesh.visible = true;
          emptyBedExtras.visible = false;
          chenOverviewRig.root.visible = false;
        } else {
          if (chenBedMesh) chenBedMesh.visible = false;
          emptyBedExtras.visible = true;
          chenOverviewRig.root.visible = true;
        }
      }
    };
    syncVisibilityForMode();

    const keys = { w: false, a: false, s: false, d: false, q: false, eTurn: false };
    let moveTarget: THREE.Vector3 | null = null;
    let pendingTalkTarget: HotspotId | null = null;
    let moveRingFade = 0;

    const clampPlayerPos = (x: number, z: number): [number, number] => {
      let nx = THREE.MathUtils.clamp(x, -2.32, 2.72);
      let nz = THREE.MathUtils.clamp(z, -2.2, 2.18);
      // 病床包围盒避让
      if (nx > -0.48 && nx < 1.58 && nz > -2.45 && nz < 0.36) {
        const dFront = Math.abs(nz - 0.36);
        const dLeft = Math.abs(nx - -0.48);
        const dRight = Math.abs(nx - 1.58);
        if (dFront <= dLeft && dFront <= dRight) nz = 0.38;
        else if (dLeft <= dRight) nx = -0.5;
        else nx = 1.6;
      }
      if (!isWard && nx < -0.65 && nz < -0.55) {
        nz = -0.52;
      }
      return [nx, nz];
    };

    const lookAtPointSmooth = (target: THREE.Vector3) => {
      const dx = target.x - fpPos.x;
      const dz = target.z - fpPos.z;
      const dy = target.y - fpPos.y;
      const horiz = Math.max(0.2, Math.hypot(dx, dz));
      // 在 Three.js 中 rotation.y = yaw 时相机看 (-sin(yaw), 0, -cos(yaw))，所以看 (dx, dz) 需要 yaw = atan2(-dx, -dz)
      fpTargetYaw = Math.atan2(-dx, -dz);
      fpTargetPitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.58, 0.55);
    };

    const setPosture = (toBed: boolean) => {
      closeConversation();
      inBedPostureRef.current = toBed;
      setInBedPosture(toBed);
      moveTarget = null;
      pendingTalkTarget = null;
      if (toBed) {
        fpPos.copy(BED_EYE_POS);
        fpTargetYaw = dayScript.day === 4 ? Math.PI + 0.56 : Math.PI + 0.16; // 看向病房前方脚下蓝被、张护士与右侧探视玻璃
        fpTargetPitch = -0.14;
      } else {
        fpPos.set(0.55, 1.58, 0.78);
        fpTargetYaw = 0.15; // 起身后自然面向病房内部
        fpTargetPitch = -0.06;
      }
      syncVisibilityForMode();
    };
    togglePostureActionRef.current = setPosture;

    // 3D 自动演示导演函数：根据当前时段零闪屏更新挂钟、平滑转身/走位、弹出简洁对话并释放表情气泡
    const focusBeatDirector = (beat: StoryBeat) => {
      // 实时刷新墙面挂钟指针至该时段真实时间
      const nextClockTex = createClockTexture(beat.time);
      clockFaceMat.map = nextClockTex;
      clockFaceMat.needsUpdate = true;
      clockTex.dispose();
      clockTex = nextClockTex;

      // 优先锁定当段主讲 NPC，其次锁定关注道具
      const preferredIds: HotspotId[] = [];
      if (beat.actor !== 'chen') preferredIds.push(beat.actor);
      if (beat.focusTarget) preferredIds.push(beat.focusTarget);
      if (beat.title.includes('风筝')) preferredIds.push('wallArt', 'grandson');
      preferredIds.push('nurse', 'bed');

      const entry =
        preferredIds
          .map((pid) => interactables.find((it) => it.id === pid))
          .find((found): found is InteractableEntry => Boolean(found)) ?? interactables[0];

      const shouldRestInBed =
        !isWard &&
        (beat.focusTarget === 'bed' || (beat.timeOfDay === 'evening' && beat.actor === 'chen'));

      if (shouldRestInBed) {
        inBedPostureRef.current = true;
        setInBedPosture(true);
        moveTarget = null;
        pendingTalkTarget = null;
        fpPos.copy(BED_EYE_POS);
        fpTargetYaw = dayScript.day === 4 ? Math.PI + 0.52 : Math.PI + 0.18;
        fpTargetPitch = -0.14;
        syncVisibilityForMode();
      } else if (entry) {
        const shouldWalkToTarget =
          isWard ||
          !inBedPostureRef.current ||
          entry.id === 'whiteboard' ||
          entry.id === 'radio' ||
          entry.id === 'walker';

        if (shouldWalkToTarget) {
          if (inBedPostureRef.current) {
            inBedPostureRef.current = false;
            setInBedPosture(false);
            fpPos.set(0.55, 1.58, 0.78);
            syncVisibilityForMode();
          }
          const [tx, tz] = clampPlayerPos(entry.standPoint.x, entry.standPoint.z);
          const dist = Math.hypot(fpPos.x - tx, fpPos.z - tz);
          if (dist > 0.35) {
            moveTarget = new THREE.Vector3(tx, 0, tz);
            pendingTalkTarget = null;
            moveRing.position.set(tx, 0.03, tz);
            moveRingFade = 0.85;
          }
          const dx = entry.pos.x - tx;
          const dz = entry.pos.z - tz;
          const dy = entry.lookY - 1.58;
          const horiz = Math.max(0.25, Math.hypot(dx, dz));
          fpTargetYaw = Math.atan2(-dx, -dz);
          fpTargetPitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.45, 0.45);
        } else {
          // ICU 卧床期间：平滑转头自然望向床旁医护、监护仪、风筝画或隔玻璃招手的亲人
          lookAtPointSmooth(new THREE.Vector3(entry.pos.x, entry.lookY, entry.pos.z));
        }
      }

      const targetId = entry?.id ?? beat.focusTarget;
      const beatIdx = dayScript.beats.findIndex((b) => b.id === beat.id);
      setConversation({
        targetId,
        speaker: beat.actor,
        title: beat.title,
        timeLabel: beat.time,
        category: beat.category,
        categoryLabel: beat.categoryLabel,
        text: beat.dialogue,
        thought: beat.patientThought,
        choices: beat.choices,
        beatList: beatIdx >= 0 ? [{ idx: beatIdx, beat }] : [],
        currentBeatListPos: 0,
        pickedChoiceId: null,
      });
      setIsLeavingMsg(false);
      setDraftMsg('');

      emoteQueueRef.current = {
        id: Date.now(),
        kind:
          beat.category === 'family'
            ? 'heart'
            : beat.category === 'psychological'
              ? beat.focusTarget === 'radio'
                ? 'music'
                : 'sparkle'
              : 'breath',
        target: targetId,
      };
    };
    directorFocusBeatRef.current = focusBeatDirector;

    // 若切到 3D 时自动播放已处于开启态，立即编排首帧导演镜头
    if (isAutoPlayRef.current) {
      focusBeatDirector(activeBeatRef.current);
    }

    // 修正第一人称初始 yaw（Three.js 相机默认看向 -Z，所以 yaw=Math.PI 看向 +Z 房间前部！）
    if (inBedPostureRef.current) {
      // 躺在床头 z=-1.52，房间中心和张护士在 +Z 方向（+X 为右侧玻璃走廊）
      fpYaw = dayScript.day === 4 ? Math.PI + 0.52 : Math.PI + 0.14;
      fpPitch = -0.14;
    } else {
      // 第 7 天站在 z=+1.65，房间中心和大家在 -Z 方向
      fpYaw = 0.05;
      fpPitch = -0.06;
    }

    const wakeUpToWalk = () => {
      if (inBedPostureRef.current) {
        inBedPostureRef.current = false;
        setInBedPosture(false);
        fpPos.set(0.55, 1.58, 0.75);
        syncVisibilityForMode();
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = ev.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') {
        keys.w = true;
        moveTarget = null;
        pendingTalkTarget = null;
        fpTargetYaw = null;
        wakeUpToWalk();
        onPauseAutoPlayRef.current?.();
        if (conversationRef.current) closeConversation();
      } else if (k === 's' || k === 'arrowdown') {
        keys.s = true;
        moveTarget = null;
        pendingTalkTarget = null;
        fpTargetYaw = null;
        wakeUpToWalk();
        onPauseAutoPlayRef.current?.();
        if (conversationRef.current) closeConversation();
      } else if (k === 'a' || k === 'arrowleft') {
        keys.a = true;
        moveTarget = null;
        pendingTalkTarget = null;
        fpTargetYaw = null;
        wakeUpToWalk();
        onPauseAutoPlayRef.current?.();
        if (conversationRef.current) closeConversation();
      } else if (k === 'd' || k === 'arrowright') {
        keys.d = true;
        moveTarget = null;
        pendingTalkTarget = null;
        fpTargetYaw = null;
        wakeUpToWalk();
        onPauseAutoPlayRef.current?.();
        if (conversationRef.current) closeConversation();
      } else if (k === 'q') {
        keys.q = true;
        fpTargetYaw = null;
      } else if (k === 'e' || k === ' ') {
        if (nearestRef.current && !conversationRef.current) {
          ev.preventDefault();
          const entry = nearestRef.current;
          lookAtPointSmooth(new THREE.Vector3(entry.pos.x, entry.lookY, entry.pos.z));
          openConversation(entry.id);
        }
      } else if (k === 'escape') {
        closeConversation();
      }
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      const k = ev.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') keys.w = false;
      else if (k === 's' || k === 'arrowdown') keys.s = false;
      else if (k === 'a' || k === 'arrowleft') keys.a = false;
      else if (k === 'd' || k === 'arrowright') keys.d = false;
      else if (k === 'q') keys.q = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // 鼠标拖拽第一人称环视 + 单击人物面对面对话 / 单击地板缓步走过去
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let isDraggingLook = false;
    let pointerDownXY = { x: 0, y: 0 };
    let lastDragXY = { x: 0, y: 0 };

    const castRay = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(scene.children, true);
    };

    let activePointerId: number | null = null;

    const onPointerDown = (ev: PointerEvent) => {
      if (activePointerId !== null && activePointerId !== ev.pointerId) return;
      activePointerId = ev.pointerId;
      pointerDownXY = { x: ev.clientX, y: ev.clientY };
      lastDragXY = { x: ev.clientX, y: ev.clientY };
      if (perspectiveRef.current === 'fp') {
        isDraggingLook = true;
        renderer.domElement.style.cursor = 'grabbing';
        try {
          renderer.domElement.setPointerCapture(ev.pointerId);
        } catch {
          // 忽略部分 WebView 不支持 pointer capture 的情况
        }
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (isDraggingLook && perspectiveRef.current === 'fp') {
        if (activePointerId !== null && ev.pointerId !== activePointerId) return;
        const dx = ev.clientX - lastDragXY.x;
        const dy = ev.clientY - lastDragXY.y;
        lastDragXY = { x: ev.clientX, y: ev.clientY };
        // 自然环顾：往左拖向右转头（像用手指拨动 360° 全景），丝滑不眩晕
        const lookScale = ev.pointerType === 'touch' ? 0.0056 : 0.0046;
        fpYaw += dx * lookScale;
        fpPitch = THREE.MathUtils.clamp(fpPitch + dy * 0.0036, -0.68, 0.72);
        fpTargetYaw = null;
        fpTargetPitch = null;
        if (Math.abs(dx) + Math.abs(dy) > 3) {
          onPauseAutoPlayRef.current?.();
        }
        return;
      }

      if (ev.pointerType === 'touch') return;

      const hits = castRay(ev);
      const hitObj = hits.find((h) => h.object.userData?.hotspotId);
      if (hitObj) {
        const id = hitObj.object.userData.hotspotId as HotspotId;
        const entry = interactables.find((it) => it.id === id);
        setHoverLabel(entry ? entry.label : null);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoverLabel(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (activePointerId !== null && ev.pointerId !== activePointerId) return;
      activePointerId = null;
      isDraggingLook = false;
      try {
        if (renderer.domElement.hasPointerCapture(ev.pointerId)) {
          renderer.domElement.releasePointerCapture(ev.pointerId);
        }
      } catch {
        // ignore
      }
      const moved = Math.hypot(ev.clientX - pointerDownXY.x, ev.clientY - pointerDownXY.y);
      const tapThreshold = ev.pointerType === 'touch' ? 12 : 6;
      if (moved > tapThreshold) {
        renderer.domElement.style.cursor = 'grab';
        return;
      }

      const hits = castRay(ev);
      const hitObj = hits.find((h) => h.object.userData?.hotspotId);
      if (hitObj) {
        onPauseAutoPlayRef.current?.();
        const id = hitObj.object.userData.hotspotId as HotspotId;
        const entry = interactables.find((it) => it.id === id);
        if (entry) {
          // 点击病床且当前是站立状态：可以直接回床躺下休养
          if (id === 'bed' && !inBedPostureRef.current) {
            setPosture(true);
            openConversation('bed');
            return;
          }
          // 如果正在病床上点击近处人物或窗外/监护仪/隔玻璃家人：直接转头望向他们开启第一人称面对面交谈！
          if (inBedPostureRef.current) {
            lookAtPointSmooth(new THREE.Vector3(entry.pos.x, entry.lookY, entry.pos.z));
            openConversation(id);
            return;
          }

          // 站立漫步状态下点击任何 NPC / 物件：走到面前后镜头聚焦对方面容开启对话！
          const dist = Math.hypot(fpPos.x - entry.standPoint.x, fpPos.z - entry.standPoint.z);
          if (dist < 0.78) {
            lookAtPointSmooth(new THREE.Vector3(entry.pos.x, entry.lookY, entry.pos.z));
            openConversation(id);
          } else {
            const [tx, tz] = clampPlayerPos(entry.standPoint.x, entry.standPoint.z);
            moveTarget = new THREE.Vector3(tx, 0, tz);
            pendingTalkTarget = id;
            moveRing.position.set(tx, 0.03, tz);
            moveRingFade = 1.0;
            closeConversation();
          }
          return;
        }
      }

      // 单击地板任意空地：第一人称缓步走过去，立即结束当前聊天并暂停自动播放
      const hitFloor = hits.find((h) => h.object.userData?.isWalkableFloor);
      if (hitFloor) {
        onPauseAutoPlayRef.current?.();
        wakeUpToWalk();
        const [tx, tz] = clampPlayerPos(hitFloor.point.x, hitFloor.point.z);
        moveTarget = new THREE.Vector3(tx, 0, tz);
        pendingTalkTarget = null;
        moveRing.position.set(tx, 0.03, tz);
        moveRingFade = 1.0;
        if (conversationRef.current) closeConversation();
      }
    };

    const onPointerLeave = () => {
      activePointerId = null;
      isDraggingLook = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerLeave);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    const activeEmotes: { sprite: THREE.Sprite; startY: number; bornAt: number }[] = [];
    const nearestRef: { current: InteractableEntry | null } = { current: null };

    let rafId = 0;
    let tick = 0;
    let lastTime = performance.now();
    let lastEmoteId = -1;
    let lastNearbyId: HotspotId | null = null;
    let lastPerspectiveState: ViewPerspective = perspectiveRef.current;
    // 主角清醒亮度混合因子（0 = 晚间卧床柔和暗调；1 = 醒来后通透明亮病房）
    let awakeBright = !inBedPostureRef.current ? 1 : isEvening ? 0 : 0.94;
    const morningViewColor = new THREE.Color('#FFFFFF');
    const afternoonViewColor = new THREE.Color('#FFF0D6');
    const dimViewColor = new THREE.Color('#4C6494');
    const sunDayCol = new THREE.Color('#FFF6E5');
    const sunAfternoonCol = new THREE.Color('#FFD8A4');
    const sunEveningCol = new THREE.Color('#93AEE6');
    const targetBgTmp = new THREE.Color();
    const targetViewTmp = new THREE.Color();
    const targetSunTmp = new THREE.Color();

    const lerpAngle = (cur: number, target: number, alpha: number) => {
      let diff = target - cur;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return cur + diff * alpha;
    };

    const animate = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      tick += 1;
      const timeSec = now * 0.001;

      if (perspectiveRef.current !== lastPerspectiveState) {
        lastPerspectiveState = perspectiveRef.current;
        syncVisibilityForMode();
      }

      if (tick % 3 === 0) {
        drawLiveEcgMonitor(ecgCtx, dayScript, tick);
        ecgTexture.needsUpdate = true;
      }

      // === 动态时辰（上午/中午/下午暖阳/晚间柔灯）与主角清醒亮度平滑过渡 ===
      const curTod = activeBeatRef.current.timeOfDay;
      const curEvening = curTod === 'evening';
      const curAfternoon = curTod === 'afternoon';
      const targetBright = !inBedPostureRef.current ? 1.0 : curEvening ? 0.0 : 0.94;
      awakeBright = THREE.MathUtils.lerp(awakeBright, targetBright, Math.min(1, dt * 3.0));

      const lerpAlpha = Math.min(1, dt * 2.6);
      hemi.intensity = THREE.MathUtils.lerp(hemi.intensity, THREE.MathUtils.lerp(0.64, 1.0, awakeBright), lerpAlpha);
      sun.intensity = THREE.MathUtils.lerp(sun.intensity, THREE.MathUtils.lerp(0.5, curAfternoon ? 1.28 : 1.18, awakeBright), lerpAlpha);
      fillLight.intensity = THREE.MathUtils.lerp(fillLight.intensity, THREE.MathUtils.lerp(0.3, 0.52, awakeBright), lerpAlpha);
      ceilingLight.intensity = THREE.MathUtils.lerp(ceilingLight.intensity, THREE.MathUtils.lerp(0.85, 1.42, awakeBright), lerpAlpha);
      headLamp.intensity = THREE.MathUtils.lerp(headLamp.intensity, THREE.MathUtils.lerp(2.15, 0.72, awakeBright), lerpAlpha);
      floorLampLight.intensity = THREE.MathUtils.lerp(floorLampLight.intensity, THREE.MathUtils.lerp(1.6, 0.78, awakeBright), lerpAlpha);
      corridorLight.intensity = THREE.MathUtils.lerp(corridorLight.intensity, THREE.MathUtils.lerp(0.95, 1.25, awakeBright), lerpAlpha);
      panelLampMat.emissiveIntensity = THREE.MathUtils.lerp(panelLampMat.emissiveIntensity, THREE.MathUtils.lerp(0.75, 1.35, awakeBright), lerpAlpha);
      sconceLampMat.emissiveIntensity = THREE.MathUtils.lerp(sconceLampMat.emissiveIntensity, THREE.MathUtils.lerp(1.5, 0.95, awakeBright), lerpAlpha);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(renderer.toneMappingExposure, THREE.MathUtils.lerp(0.94, 1.05, awakeBright), lerpAlpha);
      scene.environmentIntensity = THREE.MathUtils.lerp(scene.environmentIntensity, THREE.MathUtils.lerp(0.4, 0.66, awakeBright), lerpAlpha);

      targetBgTmp
        .copy(curAfternoon ? afternoonBgColor : brightBgColor)
        .lerp(dimBgColor, 1 - awakeBright);
      bgColor.lerp(targetBgTmp, lerpAlpha);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(bgColor);
      }

      targetViewTmp
        .copy(curAfternoon ? afternoonViewColor : morningViewColor)
        .lerp(dimViewColor, 1 - awakeBright);
      viewPlaneMat.color.lerp(targetViewTmp, lerpAlpha);

      targetSunTmp
        .copy(curAfternoon ? sunAfternoonCol : sunDayCol)
        .lerp(sunEveningCol, 1 - awakeBright);
      sun.color.lerp(targetSunTmp, lerpAlpha);

      // === A. 第一人称移动与丝滑人眼转向 ===
      let walkSpeed = 0;
      if (!inBedPostureRef.current) {
        let moveX = 0;
        let moveZ = 0;
        if (keys.w || keys.s || keys.a || keys.d) {
          // 依据当前眼睛朝向（前向 = (-sin(fpYaw), -cos(fpYaw))，右向 = (cos(fpYaw), -sin(fpYaw))）
          const fwdX = -Math.sin(fpYaw);
          const fwdZ = -Math.cos(fpYaw);
          const rightX = Math.cos(fpYaw);
          const rightZ = -Math.sin(fpYaw);
          if (keys.w) { moveX += fwdX; moveZ += fwdZ; }
          if (keys.s) { moveX -= fwdX; moveZ -= fwdZ; }
          if (keys.d) { moveX += rightX; moveZ += rightZ; }
          if (keys.a) { moveX -= rightX; moveZ -= rightZ; }
          const len = Math.hypot(moveX, moveZ);
          if (len > 0.001) {
            const speed = 2.05;
            const [nx, nz] = clampPlayerPos(
              fpPos.x + (moveX / len) * speed * dt,
              fpPos.z + (moveZ / len) * speed * dt
            );
            fpPos.x = nx;
            fpPos.z = nz;
            chenOverviewRig.facingYaw = Math.atan2(moveX, moveZ);
            walkSpeed = speed;
          }
        } else if (moveTarget) {
          const dx = moveTarget.x - fpPos.x;
          const dz = moveTarget.z - fpPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.08) {
            const speed = 2.15;
            const step = Math.min(dist, speed * dt);
            const [nx, nz] = clampPlayerPos(
              fpPos.x + (dx / dist) * step,
              fpPos.z + (dz / dist) * step
            );
            fpPos.x = nx;
            fpPos.z = nz;
            // 自动柔和看向行进方向（除非用户在手动拖拽环视）
            if (!isDraggingLook && perspectiveRef.current === 'fp') {
              fpYaw = lerpAngle(fpYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 4.5));
            }
            chenOverviewRig.facingYaw = Math.atan2(dx, dz);
            walkSpeed = speed;
          } else {
            moveTarget = null;
            if (pendingTalkTarget) {
              const targetId = pendingTalkTarget;
              pendingTalkTarget = null;
              const entry = interactables.find((it) => it.id === targetId);
              if (entry) {
                lookAtPointSmooth(new THREE.Vector3(entry.pos.x, entry.lookY, entry.pos.z));
              }
              openConversation(targetId);
            }
          }
        }
      }

      if (keys.q) {
        fpYaw += dt * 1.8;
      }

      // 同步更新俯视模式替身位置
      chenOverviewRig.root.position.set(fpPos.x, 0, fpPos.z);

      // 柔和第一人称相机定位（带极其克制的步行微幅呼吸起伏）
      if (perspectiveRef.current === 'fp') {
        if (fpTargetYaw !== null) {
          fpYaw = lerpAngle(fpYaw, fpTargetYaw, Math.min(1, dt * 6.5));
          if (Math.abs(Math.atan2(Math.sin(fpTargetYaw - fpYaw), Math.cos(fpTargetYaw - fpYaw))) < 0.015) {
            fpTargetYaw = null;
          }
        }
        if (fpTargetPitch !== null) {
          fpPitch = THREE.MathUtils.lerp(fpPitch, fpTargetPitch, Math.min(1, dt * 6.5));
          if (Math.abs(fpTargetPitch - fpPitch) < 0.01) {
            fpTargetPitch = null;
          }
        }

        const baseEyeY = inBedPostureRef.current ? (dayScript.day >= 6 ? 1.48 : 1.42) : 1.58;
        const headBob = walkSpeed > 0.05 ? Math.sin(timeSec * 9.2) * 0.024 : Math.sin(timeSec * 1.8) * 0.005;
        camera.position.set(fpPos.x, baseEyeY + headBob, fpPos.z);
        camera.rotation.set(fpPitch, fpYaw, 0, 'YXZ');
      } else {
        // 俯视全景自动演示期间，缓慢环绕病房展现全景氛围
        if (isAutoPlayRef.current) {
          const offset = camera.position.clone().sub(orbitControls.target);
          offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.14);
          camera.position.copy(orbitControls.target).add(offset);
        }
        orbitControls.update();
      }

      if (moveRingFade > 0) {
        moveRingFade = Math.max(0, moveRingFade - dt * 1.4);
        moveRing.scale.setScalar(1 + (1 - moveRingFade) * 0.9);
        (moveRing.material as THREE.MeshBasicMaterial).opacity = moveRingFade * 0.72;
      }

      // === B. 检测最近可互动 NPC / 物件 ===
      let bestEntry: InteractableEntry | null = null;
      let bestDist = inBedPostureRef.current ? 3.2 : 2.15;
      interactables.forEach((it) => {
        if (it.id === 'bed' && inBedPostureRef.current) return;
        const d = Math.hypot(fpPos.x - it.pos.x, fpPos.z - it.pos.z);
        if (d < bestDist) {
          bestDist = d;
          bestEntry = it;
        }
      });
      nearestRef.current = bestEntry;

      interactables.forEach((it) => {
        if (it.promptSprite && it.rig) {
          const isNear = bestEntry?.id === it.id && !conversationRef.current;
          it.promptSprite.visible = isNear;
          if (isNear) {
            it.promptSprite.position.y = it.rig.height + 0.24 + Math.sin(timeSec * 4) * 0.035;
          }
        }
      });

      const nearId = bestEntry ? (bestEntry as InteractableEntry).id : null;
      if (nearId !== lastNearbyId) {
        lastNearbyId = nearId;
        setNearbyPrompt(bestEntry ? { id: (bestEntry as InteractableEntry).id, label: (bestEntry as InteractableEntry).label } : null);
      }

      // === C. 驱动 360° 八方位模拟人生 4 CG NPC 实时朝向更新 ===
      const talkingEntry = talkingTargetRef.current
        ? interactables.find((it) => it.id === talkingTargetRef.current)
        : null;

      if (chenOverviewRig.root.visible) {
        chenOverviewRig.update({
          camera,
          time: timeSec,
          dt,
          walkingSpeed: walkSpeed,
          talking: Boolean(talkingEntry),
        });
      }

      interactables.forEach((it) => {
        if (!it.rig) return;
        const isTalkingWithMe = talkingTargetRef.current === it.id;
        const isNearMe = bestEntry?.id === it.id;

        if (isTalkingWithMe || isNearMe) {
          // 靠近或交谈时，NPC 温柔转身面对你（第一人称老陈本人）！
          const targetYaw = Math.atan2(fpPos.x - it.rig.root.position.x, fpPos.z - it.rig.root.position.z);
          it.rig.facingYaw = lerpAngle(it.rig.facingYaw, targetYaw, Math.min(1, dt * 6));
        }

        it.rig.update({
          camera,
          time: timeSec + (it.charId === 'wife' ? 1.1 : it.charId === 'daughter' ? 2.2 : 0),
          dt,
          walkingSpeed: 0,
          waving: it.waving && !isTalkingWithMe,
          talking: isTalkingWithMe,
        });
      });

      // 俯视模式 Plumbob 与动态呼吸
      if (plumbob.visible) {
        const plumbobBase = inBedPostureRef.current
          ? new THREE.Vector3(0.55, 2.04, -1.52)
          : new THREE.Vector3(fpPos.x, chenOverviewRig.height + 0.36, fpPos.z);
        plumbob.position.set(plumbobBase.x, plumbobBase.y + Math.sin(timeSec * 2.6) * 0.06, plumbobBase.z);
        plumbob.rotation.y += dt * (talkingEntry ? 3.2 : 1.4);
      }

      const breath = Math.sin(timeSec * 2.1);
      duvet.scale.y = 1 + breath * 0.032;
      if (chenBedMesh && chenBedMesh.visible) {
        chenBedMesh.position.y = (dayScript.day >= 6 ? 1.24 : 1.18) + breath * 0.01;
      }

      steamParticles.forEach((p) => {
        const ph = ((timeSec * 0.65 + (p.userData.phase as number)) % 3.14) / 3.14;
        p.position.y = 0.12 + ph * 0.24;
        p.scale.setScalar(0.6 + ph * 0.8);
        (p.material as THREE.MeshBasicMaterial).opacity = Math.sin(ph * Math.PI) * 0.4;
      });

      if (emoteQueueRef.current && emoteQueueRef.current.id !== lastEmoteId) {
        lastEmoteId = emoteQueueRef.current.id;
        const targetEntry = interactables.find((it) => it.id === emoteQueueRef.current?.target);
        const origin = targetEntry
          ? new THREE.Vector3(targetEntry.pos.x, targetEntry.lookY + 0.48, targetEntry.pos.z)
          : new THREE.Vector3(0.55, 1.85, -1.1);
        const sp = createFloatingEmoteSprite(emoteQueueRef.current.kind);
        sp.position.copy(origin);
        scene.add(sp);
        activeEmotes.push({ sprite: sp, startY: origin.y, bornAt: now });
      }
      for (let i = activeEmotes.length - 1; i >= 0; i--) {
        const em = activeEmotes[i];
        const age = (now - em.bornAt) / 1800;
        if (age >= 1) {
          scene.remove(em.sprite);
          em.sprite.material.map?.dispose();
          em.sprite.material.dispose();
          activeEmotes.splice(i, 1);
        } else {
          em.sprite.position.y = em.startY + age * 0.55;
          em.sprite.material.opacity = age < 0.7 ? 1 : (1 - age) / 0.3;
        }
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerLeave);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      createdRigs.forEach((r) => r.dispose());
      orbitControls.dispose();
      envRT.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      clockTex.dispose();
      directorFocusBeatRef.current = null;
      renderer.dispose();
    };
  }, [dayScript, activeChars]);

  const speakerMeta = useMemo(
    () => (conversation ? activeChars[conversation.speaker] : null),
    [conversation, activeChars]
  );

  const recipientNpc = useMemo(
    () => (conversation ? resolveNpcRecipient(conversation.targetId, conversation.speaker) : null),
    [conversation]
  );

  const recipientShortName = useMemo(() => {
    if (!recipientNpc) return '';
    return recipientNpc === 'nurse' ? '责任护士' : activeChars[recipientNpc].name.replace(/（.*）/, '');
  }, [recipientNpc, activeChars]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', userSelect: 'none' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* 第一人称极简中心微光焦点（悬停可互动人物或物件时轻盈亮起） */}
      {perspective === 'fp' && !conversation && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: hoverLabel ? 12 : 6,
            height: hoverLabel ? 12 : 6,
            borderRadius: '50%',
            background: hoverLabel ? 'rgba(30, 135, 108, 0.85)' : 'rgba(255, 255, 255, 0.65)',
            border: '1.5px solid rgba(27, 48, 71, 0.45)',
            boxShadow: hoverLabel ? '0 0 12px rgba(30, 135, 108, 0.65)' : 'none',
            pointerEvents: 'none',
            transition: 'all 0.14s ease',
            zIndex: 9,
          }}
        />
      )}

      {/* 顶部极简透明胶囊（第一人称卧床/起身切换 + 俯视全景兼容） */}
      <div className="sims-hud-top">
        <div className="sims-glass-pill" style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <span
            style={{
              display: 'inline-block',
              width: 11,
              height: 17,
              background: dayScript.plumbobHex,
              clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
              boxShadow: `0 0 8px ${dayScript.plumbobHex}88`,
            }}
          />
          <span style={{ fontSize: 12.5, fontWeight: 800, color: '#1b3047' }}>
            {dayScript.dateLabel}  {activeBeat.time}  {dayScript.roomLabel}
          </span>
          {isAutoPlay && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 999,
                background: '#1e876c',
                color: '#ffffff',
              }}
            >
              自动演示中
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {perspective === 'fp' && (
            <button
              type="button"
              className="sims-glass-pill"
              onClick={() => togglePostureActionRef.current?.(!inBedPosture)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontWeight: 700,
                cursor: 'pointer',
                color: '#1b3047',
              }}
            >
              {inBedPosture ? <Footprints size={14} color="#1e876c" /> : <BedDouble size={14} color="#0278c7" />}
              {inBedPosture ? '起身漫步' : '回到病床'}
            </button>
          )}
          <div className="sims-camera-group">
            <button
              type="button"
              className={`sims-cam-btn ${perspective === 'fp' ? 'is-active' : ''}`}
              onClick={() => setPerspective('fp')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <Eye size={13} />
              第一人称
            </button>
            <button
              type="button"
              className={`sims-cam-btn ${perspective === 'overview' ? 'is-active' : ''}`}
              onClick={() => setPerspective('overview')}
            >
              俯视全景
            </button>
          </div>
        </div>
      </div>

      {/* 左下角极简主人公状态徽标 + 操作微提示（无常驻大白框） */}
      <div className="sims-bottom-left-hud">
        <div className="sims-mini-hero">
          <div className="sims-mini-avatar" style={{ borderColor: dayScript.plumbobHex }}>
            <img src={SIMS3D_PORTRAIT_URLS.chen} alt={patientNickname} />
          </div>
          <div style={{ lineHeight: 1.25 }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: '#1b3047' }}>
              我（{patientNickname}） <span style={{ color: '#1e876c', fontWeight: 700 }}>{dayScript.moodLabel}</span>
            </div>
            <div className="num-tabular" style={{ fontSize: 11, color: '#5b6f84' }}>
              血氧 {dayScript.spo2}% ／ 心率 {dayScript.hr}
            </div>
          </div>
        </div>

        {!conversation && (
          <div className="sims-control-hint">
            {hoverLabel ? (
              <span style={{ color: '#a7f3d0' }}>点击：{hoverLabel}</span>
            ) : nearbyPrompt ? (
              <button
                type="button"
                className="sims-talk-trigger"
                onClick={() => openConversation(nearbyPrompt.id)}
              >
                {typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
                  ? `点击交谈：${nearbyPrompt.label}`
                  : `按 E 或点击：${nearbyPrompt.label}`}
              </button>
            ) : (
              <span>
                {typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
                  ? perspective === 'fp'
                    ? '单指拖动环顾病房，点地板走动，点人物对话'
                    : '单指旋转、双指缩放，点人物或地面移动交谈'
                  : perspective === 'fp'
                    ? '左键拖拽环顾病房  WASD / 点击地面走动  点击人物直接对话'
                    : '左键拖拽旋转视角  点击人物或地面移动交谈'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 极简轻盈对话条：每次只显示一段话，点「留言」原位切换单行输入 */}
      {conversation && speakerMeta && (
        <div className="sims-npc-dialog-overlay">
          <div className="sims-npc-dialog-box">
            <div className="sims-npc-dialog-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <img
                  src={isLeavingMsg ? SIMS3D_PORTRAIT_URLS.chen : SIMS3D_PORTRAIT_URLS[conversation.speaker]}
                  alt={isLeavingMsg ? patientNickname : speakerMeta.name}
                  style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', border: '2px solid #d5e4f0' }}
                />
                <span style={{ fontSize: 13.5, fontWeight: 800, color: '#1b3047' }}>
                  {isLeavingMsg ? `${patientNickname} 致 ${recipientShortName}` : speakerMeta.name}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {recipientNpc && (
                  <button
                    type="button"
                    className={`sims-topic-pill ${isLeavingMsg ? 'is-active' : ''}`}
                    onClick={() => {
                      onPauseAutoPlayRef.current?.();
                      setIsLeavingMsg((v) => !v);
                    }}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <MessageSquareHeart size={12} />
                    {isLeavingMsg ? '返回对话' : '留言'}
                  </button>
                )}
                {!isLeavingMsg && conversation.beatList.length > 1 && (
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    {conversation.beatList.map((item, idx) => (
                      <button
                        key={item.beat.id}
                        type="button"
                        onClick={() => openConversation(conversation.targetId, idx)}
                        className={`sims-topic-pill ${idx === conversation.currentBeatListPos ? 'is-active' : ''}`}
                      >
                        {item.beat.time}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={closeConversation}
                  className="sims-dialog-close"
                  title="结束对话 (ESC)"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {isLeavingMsg ? (
              <form
                className="sims-msg-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmit3DMessage();
                }}
              >
                <input
                  type="text"
                  autoFocus
                  className="sims-msg-input"
                  value={draftMsg}
                  onChange={(e) => setDraftMsg(e.target.value)}
                  placeholder={`写一句想对${recipientShortName}说的话...`}
                  maxLength={100}
                />
                <button
                  type="submit"
                  className="sims-msg-send"
                  disabled={!draftMsg.trim()}
                >
                  <Send size={13} />
                  <span>发送</span>
                </button>
              </form>
            ) : (
              <>
                <p className="sims-npc-dialog-text">{conversation.text}</p>
                {conversation.choices.length > 0 && (
                  <div className="sims-npc-choices">
                    {conversation.choices.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => handlePickChoice(ch)}
                        className={`sims-npc-choice-btn ${conversation.pickedChoiceId === ch.id ? 'is-picked' : ''}`}
                      >
                        <Sparkles size={13} style={{ flexShrink: 0 }} />
                        <span>{ch.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
