import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { addContactShadow, createSimsPottedPlant } from './sims3dProps';
import {
  createSimsCeilingExamLamp,
  createSimsCorridorDecor,
  createSimsTrailingIvyShelf,
  createSimsWallCoatRack,
  createSimsWardCredenza,
} from './sims3dClutter';

/**
 * Sims 4 Alpha CC 级别高精度病房建筑结构、精装细节与生活化陈设系统
 * 涵盖：3D 踢脚线/腰线/顶角线、吊顶格栅与洗墙灯带、北欧浅木病房门、
 * 弧形轨道褶皱医用拉帘、陪护软装角（抱枕/针织毯/落地灯/圆几/铁丝照片墙）、
 * 病房壁挂科普屏、自动免洗消毒站、脚踏垃圾桶、壁挂分体空调、
 * 以及全通透低矮橡木台面 ICU 探视玻璃隔断与暖光人文走廊。
 */

export interface Sims3DArchitectureTextures {
  wallIcuTex: THREE.Texture;
  wallWardTex: THREE.Texture;
  doorTex: THREE.Texture;
  knitThrowTex: THREE.Texture;
  floorTileTex: THREE.Texture;
  healingArtTex: THREE.Texture;
  botanicalArtTex: THREE.Texture;
  privacyCurtainTex: THREE.Texture;
  healingPosterTex: THREE.Texture;
  bulletinBoardTex: THREE.Texture;
  flutedOakTex: THREE.Texture;
  kiteTex: THREE.Texture;
  shadowTex: THREE.Texture;
}

export interface Sims3DArchitectureBuildResult {
  fpEnclosureGroup: THREE.Group;
  panelLampMat: THREE.MeshStandardMaterial;
  sconceLampMat: THREE.MeshStandardMaterial;
  floorLampLight: THREE.PointLight;
  corridorLight: THREE.PointLight;
}

function createRoomPlaqueTexture(label: string, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 200;
  const ctx = c.getContext('2d')!;

  // 高级圆角磨砂亚克力门牌底板
  ctx.fillStyle = '#FCFDFE';
  ctx.fillRect(0, 0, 512, 200);

  // 左侧疗愈蓝绿强调色条
  const barGrad = ctx.createLinearGradient(0, 0, 0, 200);
  barGrad.addColorStop(0, '#1E876C');
  barGrad.addColorStop(1, '#2D7FB8');
  ctx.fillStyle = barGrad;
  ctx.fillRect(0, 0, 30, 200);

  // 精致浅灰内框线
  ctx.strokeStyle = '#DCE6F0';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 188);

  // 主床号
  ctx.fillStyle = '#1B344D';
  ctx.font = 'bold 62px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 60, 86);

  // 底部科室副标（严禁使用中圆点）
  ctx.fillStyle = '#5B7590';
  ctx.font = '600 26px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText(subtitle, 62, 148);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCorridorSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 148;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 640, 0);
  grad.addColorStop(0, '#1B4B72');
  grad.addColorStop(1, '#24688A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 148);

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 624, 132);

  // 左侧柔和白十字徽标
  ctx.fillStyle = '#6EE7B7';
  ctx.fillRect(42, 48, 52, 16);
  ctx.fillRect(60, 30, 16, 52);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 36px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('呼吸与危重症医学科 探视走廊', 118, 58);

  ctx.fillStyle = '#CFE8F7';
  ctx.font = '600 22px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('PCCM CARE UNIT   静心陪伴 温暖康复', 120, 104);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWardTvScreenTexture(isWard: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 360;
  const ctx = c.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 640, 360);
  if (isWard) {
    bg.addColorStop(0, '#EBF7F2');
    bg.addColorStop(0.55, '#F9F5EB');
    bg.addColorStop(1, '#E3F2FA');
  } else {
    bg.addColorStop(0, '#123149');
    bg.addColorStop(0.6, '#1B4A68');
    bg.addColorStop(1, '#1E616E');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 640, 360);

  // 柔和呼吸波纹圆环
  ctx.strokeStyle = isWard ? 'rgba(30, 135, 108, 0.22)' : 'rgba(125, 211, 252, 0.25)';
  ctx.lineWidth = 4;
  for (let r = 46; r <= 120; r += 26) {
    ctx.beginPath();
    ctx.arc(490, 182, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = isWard ? 'rgba(30, 135, 108, 0.14)' : 'rgba(110, 231, 183, 0.18)';
  ctx.beginPath();
  ctx.arc(490, 182, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isWard ? '#1B5E4B' : '#A7F3D0';
  ctx.font = 'bold 24px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('病房舒缓呼吸引导', 42, 74);

  ctx.fillStyle = isWard ? '#1B344D' : '#FFFFFF';
  ctx.font = 'bold 40px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText(isWard ? '缩唇缓呼 舒展身心' : '吸气四秒 轻缓呼气', 42, 148);

  ctx.fillStyle = isWard ? '#4F677D' : '#CBE6F5';
  ctx.font = '24px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('责任护士就在身旁 有需要随时按铃', 42, 218);

  // 底部柔和进度条
  ctx.fillStyle = isWard ? 'rgba(30, 135, 108, 0.16)' : 'rgba(255,255,255,0.16)';
  ctx.fillRect(42, 286, 340, 12);
  ctx.fillStyle = isWard ? '#1E876C' : '#5EEAD4';
  ctx.fillRect(42, 286, 215, 12);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWirePhotoGridTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 384);

  // 玫瑰金/暖灰金属铁丝网格（参考 Sims 4 图 6f48ce4f）
  ctx.strokeStyle = '#B8A590';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 364);
  ctx.lineWidth = 2;
  for (let x = 54; x < 492; x += 52) {
    ctx.beginPath();
    ctx.moveTo(x, 10);
    ctx.lineTo(x, 374);
    ctx.stroke();
  }
  for (let y = 54; y < 374; y += 52) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(502, y);
    ctx.stroke();
  }

  // 挂在铁丝网上的 4 张温馨拍立得卡片与鼓励便签
  const drawCard = (
    x: number,
    y: number,
    w: number,
    h: number,
    rot: number,
    bg: string,
    accent: string,
    line1: string,
    line2: string
  ) => {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(rot);
    ctx.shadowColor = 'rgba(30, 41, 59, 0.22)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#FFFDF9';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent';

    ctx.fillStyle = bg;
    ctx.fillRect(-w / 2 + 10, -h / 2 + 10, w - 20, h * 0.56);

    // 迷你抽象小太阳/绿叶/风筝剪影
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, -h * 0.12, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334E68';
    ctx.font = 'bold 17px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(line1, 0, h * 0.25);
    ctx.fillStyle = '#627D98';
    ctx.font = '14px "PingFang SC", sans-serif';
    ctx.fillText(line2, 0, h * 0.41);

    // 顶部迷你木夹子
    ctx.fillStyle = '#D4A874';
    ctx.fillRect(-8, -h / 2 - 8, 16, 18);
    ctx.restore();
  };

  drawCard(40, 38, 130, 148, -0.06, '#E1F3EC', '#34A885', '每日一步', '呼吸更轻盈');
  drawCard(196, 46, 132, 144, 0.05, '#FCEEE3', '#E89162', '家人在旁', '安心静养');
  drawCard(348, 36, 128, 150, -0.04, '#E4F0FB', '#4C93CF', '公园放风筝', '小宝的约定');
  drawCard(118, 206, 144, 132, 0.04, '#FFF6D8', '#E5AF43', '温热小米粥', '胃里暖洋洋');
  drawCard(286, 204, 146, 134, -0.05, '#EDE9F8', '#8978C9', '京剧戏匣子', '好心情常伴');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 构建真实波浪褶皱 3D 医用隔断拉帘（BufferGeometry 波形褶皱 + Nano Banana 3 条纹帘布贴图）
 */
function createPleatedPrivacyCurtain(
  curtainTex: THREE.Texture,
  width: number,
  height: number,
  pleatCount = 11,
  pleatDepth = 0.065
): THREE.Mesh {
  const segX = pleatCount * 6;
  const segY = 12;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = (x + width / 2) / width; // 0..1
    const v = (y + height / 2) / height; // 0 bottom .. 1 top
    // 顶部靠挂钩略收紧，下摆自然飘逸展开
    const fullness = 0.65 + (1 - v) * 0.45;
    const wave = Math.sin(u * Math.PI * 2 * pleatCount) * pleatDepth * fullness;
    const subtleSway = Math.sin(u * Math.PI) * (1 - v) * 0.03;
    pos.setZ(i, wave + subtleSway);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: curtainTex,
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * 精致 3D 不锈钢移动治疗车（参考 Sims 4 图 a6355d82，满满医疗瓶罐与托盘）
 */
export function createSimsMedicalTrolley(shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.78, roughness: 0.22 });
  const shelfMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.34, metalness: 0.14 });
  const accentTeal = new THREE.MeshStandardMaterial({ color: '#2E9B84', roughness: 0.42 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 });

  addContactShadow(g, shadowTex, 0.78, 0.56, 0, 0, 0.52);

  // 4 根立柱 + 滚轮
  const corners: [number, number][] = [
    [-0.28, -0.18],
    [0.28, -0.18],
    [-0.28, 0.18],
    [0.28, 0.18],
  ];
  corners.forEach(([cx, cz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.84, 10), steel);
    leg.position.set(cx, 0.46, cz);
    leg.castShadow = true;
    g.add(leg);

    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 12), wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(cx, 0.028, cz);
    g.add(wheel);
  });

  // 上中下三层不锈钢托盘
  [0.18, 0.5, 0.82].forEach((sy) => {
    const tray = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.032, 0.4, 3, 0.012), shelfMat);
    tray.position.y = sy;
    tray.castShadow = true;
    tray.receiveShadow = true;
    g.add(tray);
  });

  // 顶层四周防滑护栏 + 推手
  const railF = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.58, 8), steel);
  railF.rotation.z = Math.PI / 2;
  railF.position.set(0, 0.89, 0.19);
  const railB = railF.clone();
  railB.position.z = -0.19;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.38, 10), accentTeal);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0.32, 0.91, 0);
  g.add(railF, railB, handle);

  // 顶层精致微杂物：蓝盖消毒液瓶、琥珀药瓶、无菌棉签罐、不锈钢弯盘、白色药盒
  const bottleSpecs: { x: number; z: number; r: number; h: number; color: string; cap: string }[] = [
    { x: -0.18, z: -0.07, r: 0.036, h: 0.13, color: '#8ED1F2', cap: '#FFFFFF' },
    { x: -0.09, z: -0.09, r: 0.028, h: 0.1, color: '#C68245', cap: '#F8FAFC' },
    { x: -0.02, z: -0.08, r: 0.034, h: 0.11, color: '#E8F4F8', cap: '#2E9B84' },
  ];
  bottleSpecs.forEach((b) => {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r, b.r, b.h, 14),
      new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.25, metalness: 0.08 })
    );
    body.position.set(b.x, 0.836 + b.h / 2, b.z);
    body.castShadow = true;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r * 0.65, b.r * 0.65, 0.028, 12),
      new THREE.MeshStandardMaterial({ color: b.cap, roughness: 0.4 })
    );
    cap.position.set(b.x, 0.836 + b.h + 0.014, b.z);
    g.add(body, cap);
  });

  // 不锈钢弯盘 + 蓝白医用纱布盒
  const dish = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.028, 0.1, 3, 0.014), steel);
  dish.position.set(0.14, 0.85, -0.05);
  const gauzeBox = new THREE.Mesh(
    new RoundedBoxGeometry(0.15, 0.075, 0.11, 2, 0.01),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.6 })
  );
  gauzeBox.position.set(-0.14, 0.875, 0.09);
  const gauzeStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.152, 0.024, 0.112),
    new THREE.MeshStandardMaterial({ color: '#3B9AD9', roughness: 0.5 })
  );
  gauzeStripe.position.set(-0.14, 0.89, 0.09);

  // 中层折叠浅蓝护理毛巾堆 + 白色收纳盒
  const towel1 = new THREE.Mesh(
    new RoundedBoxGeometry(0.24, 0.042, 0.2, 4, 0.016),
    new THREE.MeshStandardMaterial({ color: '#CBE4F5', roughness: 0.88 })
  );
  towel1.position.set(-0.12, 0.538, 0);
  const towel2 = new THREE.Mesh(
    new RoundedBoxGeometry(0.22, 0.04, 0.19, 4, 0.016),
    new THREE.MeshStandardMaterial({ color: '#E8F3FA', roughness: 0.88 })
  );
  towel2.position.set(-0.11, 0.578, 0.01);
  const binBox = new THREE.Mesh(
    new RoundedBoxGeometry(0.2, 0.12, 0.24, 3, 0.018),
    new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.45 })
  );
  binBox.position.set(0.14, 0.576, 0);
  g.add(dish, gauzeBox, gauzeStripe, towel1, towel2, binBox);

  return g;
}

/**
 * 构建完整 Sims 4 Alpha CC 级别病房建筑精装与第一人称围合空间
 */
export function buildSims3DArchitecture(opts: {
  scene: THREE.Scene;
  isWard: boolean;
  isEvening: boolean;
  roomW: number;
  roomD: number;
  corridorW: number;
  wallH: number;
  textures: Sims3DArchitectureTextures;
  fpVisible: boolean;
}): Sims3DArchitectureBuildResult {
  const { scene, isWard, isEvening, roomW, roomD, corridorW, wallH, textures, fpVisible } = opts;
  const totalW = roomW + corridorW;

  const trimWhite = new THREE.MeshStandardMaterial({ color: '#FBFBF9', roughness: 0.42 });
  const warmOak = new THREE.MeshStandardMaterial({ color: '#D6B792', roughness: 0.54, metalness: 0.04 });
  const brushedAlum = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.72, roughness: 0.26 });
  const satinBrass = new THREE.MeshStandardMaterial({ color: '#CEAC7E', metalness: 0.74, roughness: 0.28 });
  const cutawayCapMat = new THREE.MeshStandardMaterial({ color: '#394764', roughness: 0.72 });

  const wallTex = isWard ? textures.wallWardTex : textures.wallIcuTex;
  wallTex.wrapS = THREE.RepeatWrapping;
  wallTex.wrapT = THREE.ClampToEdgeWrapping;
  wallTex.repeat.set(2.4, 1);

  const wallInnerMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.84,
    metalness: 0.02,
  });

  // === 1. 常驻三维建筑线脚（后墙 & 左墙：真实凸出 3D 踢脚线 + 护墙板腰线 + 顶角线） ===
  const addWallTrim = (
    parent: THREE.Object3D,
    length: number,
    pos: [number, number, number],
    rotY: number,
    includeCrown = true
  ) => {
    const tg = new THREE.Group();
    const baseboard = new THREE.Mesh(
      new RoundedBoxGeometry(length, 0.14, 0.035, 2, 0.008),
      isWard ? warmOak : trimWhite
    );
    baseboard.position.set(0, 0.07, 0.018);
    tg.add(baseboard);

    const chairRail = new THREE.Mesh(
      new RoundedBoxGeometry(length, 0.055, 0.042, 2, 0.01),
      trimWhite
    );
    chairRail.position.set(0, 1.24, 0.02);
    chairRail.castShadow = true;
    tg.add(chairRail);

    if (includeCrown) {
      const crown = new THREE.Mesh(
        new RoundedBoxGeometry(length, 0.1, 0.065, 2, 0.014),
        trimWhite
      );
      crown.position.set(0, wallH - 0.06, 0.028);
      tg.add(crown);
    }

    tg.position.set(pos[0], pos[1], pos[2]);
    tg.rotation.y = rotY;
    parent.add(tg);
  };

  // 后墙与左墙的立体线脚（常驻，俯视也清晰立体）
  addWallTrim(scene, totalW, [corridorW / 2, 0, -roomD / 2 + 0.13], 0, false);
  addWallTrim(scene, roomD, [-roomW / 2 + 0.13, 0, 0], Math.PI / 2, false);

  // 墙角柔和木饰收口立柱（消除纸片锐角）
  const backLeftPilaster = new THREE.Mesh(new RoundedBoxGeometry(0.11, wallH, 0.11, 2, 0.015), trimWhite);
  backLeftPilaster.position.set(-roomW / 2 + 0.14, wallH / 2, -roomD / 2 + 0.14);
  scene.add(backLeftPilaster);

  // === 2. 第一人称 360° 完整精装围合空间（吊顶、灯带、北欧门、陪护软装区、消毒站、走廊） ===
  const fpEnclosureGroup = new THREE.Group();

  // 后墙与左墙顶部冠线（仅第一人称显示）
  const backCrown = new THREE.Mesh(new RoundedBoxGeometry(totalW, 0.11, 0.07, 2, 0.014), trimWhite);
  backCrown.position.set(corridorW / 2, wallH - 0.06, -roomD / 2 + 0.15);
  const leftCrown = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.11, roomD, 2, 0.014), trimWhite);
  leftCrown.position.set(-roomW / 2 + 0.15, wallH - 0.06, 0);
  fpEnclosureGroup.add(backCrown, leftCrown);

  // 层次感现代跌级吊顶 + 双条暖白线形洗墙 LED 灯带 + 嵌入式柔光筒灯 + 空调出风口
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(totalW + 0.2, roomD + 0.2),
    new THREE.MeshStandardMaterial({ color: isWard ? '#FAF6EE' : '#F4F7FA', roughness: 0.9 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(corridorW / 2, wallH - 0.01, 0);
  fpEnclosureGroup.add(ceiling);

  // 吊顶跌级外圈（提升立体空间景深）
  const soffitMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.72 });
  const soffitFront = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.14, 0.56), soffitMat);
  soffitFront.position.set(0, wallH - 0.07, roomD / 2 - 0.28);
  const soffitBack = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.14, 0.56), soffitMat);
  soffitBack.position.set(0, wallH - 0.07, -roomD / 2 + 0.28);
  const soffitLeft = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, roomD - 1.12), soffitMat);
  soffitLeft.position.set(-roomW / 2 + 0.28, wallH - 0.07, 0);
  const soffitRight = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, roomD - 1.12), soffitMat);
  soffitRight.position.set(roomW / 2 - 0.23, wallH - 0.07, 0);
  fpEnclosureGroup.add(soffitFront, soffitBack, soffitLeft, soffitRight);

  // 主暖白吸顶面板灯 + 吊顶藏光灯带（参考 Sims 4 图 a6355d82）
  const panelLampMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    emissive: '#FFF7E2',
    emissiveIntensity: isEvening ? 1.35 : 0.95,
    roughness: 0.2,
  });
  const mainPanelFrame = new THREE.Mesh(
    new RoundedBoxGeometry(1.56, 0.045, 0.76, 3, 0.015),
    brushedAlum
  );
  mainPanelFrame.position.set(0.2, wallH - 0.035, 0.25);
  const mainPanelGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.62), panelLampMat);
  mainPanelGlow.rotation.x = Math.PI / 2;
  mainPanelGlow.position.set(0.2, wallH - 0.06, 0.25);
  fpEnclosureGroup.add(mainPanelFrame, mainPanelGlow);

  // 跌级内缘双条线性暖光洗墙灯带
  [-roomD / 2 + 0.58, roomD / 2 - 0.58].forEach((lz) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(roomW - 1.3, 0.025, 0.04), panelLampMat);
    strip.position.set(0, wallH - 0.12, lz);
    fpEnclosureGroup.add(strip);
  });

  // 4 枚精致嵌入式圆筒灯
  [
    [-1.7, -1.6],
    [1.8, -1.6],
    [-1.7, 1.75],
    [1.8, 1.75],
  ].forEach(([dx, dz]) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 18), brushedAlum);
    ring.position.set(dx, wallH - 0.145, dz);
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.062, 16), panelLampMat);
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(dx, wallH - 0.156, dz);
    fpEnclosureGroup.add(ring, bulb);
  });

  // 吊顶中央新风百叶出风口 + 烟雾报警器 + 消防喷淋头（极致真实医院天花细节）
  const ventFrame = new THREE.Mesh(
    new RoundedBoxGeometry(0.54, 0.03, 0.54, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.4 })
  );
  ventFrame.position.set(-1.35, wallH - 0.025, 0.15);
  const smokeDetector = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.075, 0.036, 18),
    new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.35 })
  );
  smokeDetector.position.set(1.25, wallH - 0.03, 0.85);
  const smokeLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.008, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#22C55E' })
  );
  smokeLed.position.set(1.25, wallH - 0.052, 0.85);
  fpEnclosureGroup.add(ventFrame, smokeDetector, smokeLed);

  // ICU 悬挂式多关节现代无影检查灯臂（高位收折于床左前上方，参考 Sims 4 图 a6355d82）
  if (!isWard) {
    const examLamp = createSimsCeilingExamLamp(isEvening);
    examLamp.position.set(-0.92, wallH - 0.02, -0.98);
    fpEnclosureGroup.add(examLamp);
  }

  // === 3. 弧形不锈钢天花板轨道 + 褶皱条纹医用隔断拉帘（仅 ICU 显示，收拢于床左后侧，绝不遮挡监护仪与阳光窗） ===
  if (!isWard) {
    const curtainTrackGroup = new THREE.Group();
    const trackCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.38, 3.04, -2.62),
      new THREE.Vector3(-1.38, 3.04, 0.25),
      new THREE.Vector3(-1.05, 3.04, 0.56),
      new THREE.Vector3(1.52, 3.04, 0.56),
      new THREE.Vector3(1.74, 3.04, 0.24),
      new THREE.Vector3(1.74, 3.04, -2.62),
    ]);
    const trackTube = new THREE.Mesh(
      new THREE.TubeGeometry(trackCurve, 44, 0.014, 8, false),
      brushedAlum
    );
    curtainTrackGroup.add(trackTube);

    // 轨道垂直吊杆严丝合缝连接至吊顶
    [
      [-1.38, -2.0],
      [-1.38, 0.15],
      [0.25, 0.56],
      [1.74, 0.15],
      [1.74, -2.0],
    ].forEach(([sx, sz]) => {
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.007, 0.007, wallH - 3.04, 8),
        brushedAlum
      );
      rod.position.set(sx, (wallH + 3.04) / 2, sz);
      curtainTrackGroup.add(rod);
    });

    // 左侧半拢的 3D 波浪褶皱医用拉帘（位于 x = -1.38，与监护仪错位零遮挡）
    const gatheredCurtain = createPleatedPrivacyCurtain(textures.privacyCurtainTex, 0.86, 2.46, 10, 0.065);
    gatheredCurtain.rotation.y = Math.PI / 2;
    gatheredCurtain.position.set(-1.38, 1.78, -2.14);
    curtainTrackGroup.add(gatheredCurtain);

    // 拉帘收拢绑带
    const tieBand = new THREE.Mesh(
      new RoundedBoxGeometry(0.15, 0.07, 0.16, 3, 0.02),
      new THREE.MeshStandardMaterial({ color: '#DDEBF5', roughness: 0.78 })
    );
    tieBand.position.set(-1.38, 1.38, -2.14);
    curtainTrackGroup.add(tieBand);

    fpEnclosureGroup.add(curtainTrackGroup);
  }

  // === 4. 前墙（Z = +roomD/2，躺在床上正面望去的核心主视觉！） ===
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.18, wallH, 0.16), wallInnerMat);
  frontWall.position.set(corridorW / 2, wallH / 2, roomD / 2 - 0.04);
  frontWall.receiveShadow = true;
  fpEnclosureGroup.add(frontWall);

  // 前墙立体线脚（踢脚线与护墙腰线在病房门洞 x: 1.22..2.48 处精准断开，彻底消除门扇穿模线；顶角冠线连续贯通）
  const frontLeftSpan = 1.22 - (-roomW / 2); // -3.30 .. +1.22
  const frontLeftMidX = (-roomW / 2 + 1.22) / 2;
  const frontRightStart = 2.48;
  const frontRightEnd = roomW / 2 + corridorW;
  const frontRightSpan = frontRightEnd - frontRightStart;
  const frontRightMidX = (frontRightStart + frontRightEnd) / 2;

  addWallTrim(fpEnclosureGroup, frontLeftSpan, [frontLeftMidX, 0, roomD / 2 - 0.13], Math.PI, false);
  addWallTrim(fpEnclosureGroup, frontRightSpan, [frontRightMidX, 0, roomD / 2 - 0.13], Math.PI, false);
  const frontCrown = new THREE.Mesh(new RoundedBoxGeometry(totalW, 0.1, 0.065, 2, 0.014), trimWhite);
  frontCrown.position.set(corridorW / 2, wallH - 0.06, roomD / 2 - 0.158);
  fpEnclosureGroup.add(frontCrown);

  // 前墙左右拐角收口柱
  [-roomW / 2 + 0.14, roomW / 2 - 0.16].forEach((px) => {
    const pil = new THREE.Mesh(new RoundedBoxGeometry(0.1, wallH, 0.1, 2, 0.015), trimWhite);
    pil.position.set(px, wallH / 2, roomD / 2 - 0.14);
    fpEnclosureGroup.add(pil);
  });

  // 4A. 精装北欧浅木病房门（x = 1.85, z = +roomD/2 - 0.11）
  const doorGroup = new THREE.Group();
  const outerCasing = new THREE.Mesh(
    new RoundedBoxGeometry(1.26, 2.34, 0.12, 3, 0.02),
    trimWhite
  );
  outerCasing.position.y = 1.17;
  // 门楣加厚装饰线脚
  const doorHeader = new THREE.Mesh(
    new RoundedBoxGeometry(1.34, 0.1, 0.16, 3, 0.018),
    trimWhite
  );
  doorHeader.position.set(0, 2.35, -0.02);

  // 贴入 Nano Banana 3 北欧浅木门扇材质 + 凹凸质感（独立正面贴面，确保 UV 零镜像拉伸）
  const doorLeafMat = new THREE.MeshStandardMaterial({
    map: textures.doorTex,
    bumpMap: textures.doorTex,
    bumpScale: 0.014,
    roughness: 0.46,
    metalness: 0.04,
  });
  const doorLeaf = new THREE.Mesh(
    new RoundedBoxGeometry(1.04, 2.2, 0.075, 3, 0.015),
    new THREE.MeshStandardMaterial({ color: '#E2D2BC', roughness: 0.52 })
  );
  doorLeaf.position.set(0, 1.1, -0.032);
  doorLeaf.castShadow = true;
  doorLeaf.receiveShadow = true;

  const doorFace = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 2.18), doorLeafMat);
  doorFace.rotation.y = Math.PI;
  doorFace.position.set(0, 1.1, -0.071);

  // 3D 底部拉丝不锈钢防撞踢脚板
  const kickplate = new THREE.Mesh(
    new RoundedBoxGeometry(0.98, 0.28, 0.01, 2, 0.004),
    brushedAlum
  );
  kickplate.position.set(0, 0.16, -0.075);

  // 立体香槟金弯管门把手 + 锁面板
  const lockPlate = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.22, 0.018, 2, 0.006), satinBrass);
  lockPlate.position.set(-0.37, 1.04, -0.08);
  const leverHandle = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.026, 0.055, 3, 0.01), satinBrass);
  leverHandle.position.set(-0.32, 1.08, -0.108);

  // 顶部紧凑液压闭门器（贴合门扇上沿，不越出白色门套）
  const closerBox = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.052, 0.042, 2, 0.01), brushedAlum);
  closerBox.position.set(0.24, 2.11, -0.088);
  const closerArm = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.016, 0.02, 2, 0.004), brushedAlum);
  closerArm.position.set(0.12, 2.14, -0.095);

  doorGroup.add(
    outerCasing,
    doorHeader,
    doorLeaf,
    doorFace,
    kickplate,
    lockPlate,
    leverHandle,
    closerBox,
    closerArm
  );
  doorGroup.position.set(1.85, 0, roomD / 2 - 0.1);
  fpEnclosureGroup.add(doorGroup);

  // 现代发光亚克力病房门牌（安装于门框左侧实墙、暖光壁灯下方）+ 挂壁原木衣帽钩（挂帆布托特包与针织围巾）
  const wallPlaqueGroup = new THREE.Group();
  const plaqueBack = new THREE.Mesh(
    new RoundedBoxGeometry(0.42, 0.185, 0.022, 3, 0.008),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.25 })
  );
  const plaqueFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.39, 0.162),
    new THREE.MeshStandardMaterial({
      map: createRoomPlaqueTexture(
        isWard ? '普通 12 床' : '监 8 床',
        isWard ? '呼吸与危重症医学科 康复病区' : '呼吸与危重症医学科 监护病房'
      ),
      roughness: 0.28,
    })
  );
  plaqueFace.rotation.y = Math.PI;
  plaqueFace.position.z = -0.013;
  wallPlaqueGroup.add(plaqueBack, plaqueFace);
  wallPlaqueGroup.position.set(0.98, 1.62, roomD / 2 - 0.132);
  fpEnclosureGroup.add(wallPlaqueGroup);

  const coatRack = createSimsWallCoatRack();
  coatRack.position.set(0.98, 1.15, roomD / 2 - 0.132);
  fpEnclosureGroup.add(coatRack);

  // 4B. 门右侧墙面（屏幕左方）：自动感应手消机 + 手套盒 + 疗愈卫生宣教画框 + 脚踏垃圾桶
  const hygieneStation = new THREE.Group();
  const dispBody = new THREE.Mesh(
    new RoundedBoxGeometry(0.16, 0.27, 0.11, 4, 0.025),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.32 })
  );
  dispBody.position.set(0, 1.44, -0.06);
  const dispAccent = new THREE.Mesh(
    new RoundedBoxGeometry(0.162, 0.055, 0.114, 3, 0.015),
    new THREE.MeshStandardMaterial({ color: '#249480', roughness: 0.35 })
  );
  dispAccent.position.set(0, 1.53, -0.06);
  const dispWindow = new THREE.Mesh(
    new RoundedBoxGeometry(0.05, 0.1, 0.02, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: '#9FDDF5', roughness: 0.18 })
  );
  dispWindow.position.set(0, 1.42, -0.11);
  const dripTray = new THREE.Mesh(
    new RoundedBoxGeometry(0.17, 0.022, 0.14, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.4 })
  );
  dripTray.position.set(0, 1.24, -0.075);

  // 挂壁一次性手套盒
  const gloveRack = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.15, 0.1, 2, 0.01), brushedAlum);
  gloveRack.position.set(0, 1.84, -0.055);
  const gloveBox = new THREE.Mesh(
    new RoundedBoxGeometry(0.25, 0.125, 0.085, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: '#DCEFFB', roughness: 0.65 })
  );
  gloveBox.position.set(0, 1.84, -0.062);

  // 手套盒上方实木框疗愈呼吸主题挂画（填补门侧高墙留白！）
  const posterFrame = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.6, 0.032, 2, 0.008), warmOak);
  posterFrame.position.set(0, 2.42, -0.022);
  const posterArt = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.54),
    new THREE.MeshStandardMaterial({ map: textures.healingPosterTex, roughness: 0.62 })
  );
  posterArt.rotation.y = Math.PI;
  posterArt.position.set(0, 2.42, -0.04);

  // 地面拉丝不锈钢脚踏垃圾桶
  const trashBin = new THREE.Group();
  addContactShadow(trashBin, textures.shadowTex, 0.44, 0.44, 0, 0, 0.55);
  const binBody = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.145, 0.44, 22), brushedAlum);
  binBody.position.y = 0.23;
  binBody.castShadow = true;
  const binLid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.036, 22),
    new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.42 })
  );
  binLid.position.y = 0.46;
  const pedal = new THREE.Mesh(
    new RoundedBoxGeometry(0.09, 0.022, 0.07, 2, 0.006),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 })
  );
  pedal.position.set(0, 0.035, -0.17);
  trashBin.add(binBody, binLid, pedal);
  trashBin.position.set(0, 0, -0.26);

  hygieneStation.add(dispBody, dispAccent, dispWindow, dripTray, gloveRack, gloveBox, posterFrame, posterArt, trashBin);
  hygieneStation.position.set(2.8, 0, roomD / 2 - 0.12);
  fpEnclosureGroup.add(hygieneStation);

  // 4C. 门左侧墙面：壁挂护眼暖光壁灯 + 壁挂病房科普互动屏 + 竖纹橡木护理边柜 + 顶部分体空调
  const sconceLampMat = new THREE.MeshStandardMaterial({
    color: '#FFFDF7',
    emissive: '#FFE4A8',
    emissiveIntensity: isEvening ? 1.55 : 0.95,
    roughness: 0.35,
  });

  // 现代暖光壁灯（门牌正上方）
  const sconce = new THREE.Group();
  const sconceBase = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.18, 0.03, 2, 0.01), satinBrass);
  const sconceShade = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.24, 16), sconceLampMat);
  sconceShade.position.set(0, 0.04, -0.07);
  sconce.add(sconceBase, sconceShade);
  sconce.position.set(0.98, 2.15, roomD / 2 - 0.13);
  fpEnclosureGroup.add(sconce);

  // 壁挂现代超薄病房舒缓呼吸引导屏（x = 0.18，躺床上正对）
  const tvGroup = new THREE.Group();
  const tvBezel = new THREE.Mesh(
    new RoundedBoxGeometry(1.06, 0.62, 0.045, 3, 0.016),
    new THREE.MeshStandardMaterial({ color: '#273446', roughness: 0.35, metalness: 0.3 })
  );
  tvBezel.castShadow = true;
  const tvScreenTex = createWardTvScreenTexture(isWard);
  const tvScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.55),
    new THREE.MeshStandardMaterial({
      map: tvScreenTex,
      emissive: '#FFFFFF',
      emissiveMap: tvScreenTex,
      emissiveIntensity: isEvening ? 0.55 : 0.32,
      roughness: 0.22,
    })
  );
  tvScreen.rotation.y = Math.PI;
  tvScreen.position.z = -0.025;
  // 屏幕下方悬浮橡木置物隔板 + 迷你绿植 + 温湿度计（留足间距绝不遮挡电视屏幕）
  const tvShelf = new THREE.Mesh(new RoundedBoxGeometry(1.02, 0.036, 0.18, 3, 0.014), warmOak);
  tvShelf.position.set(0, -0.52, -0.1);
  tvShelf.castShadow = true;
  const shelfPlant = createSimsPottedPlant('mini');
  shelfPlant.scale.setScalar(0.46);
  shelfPlant.position.set(-0.34, -0.5, -0.1);
  const clockSmall = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, 0.085, 0.045, 2, 0.01),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.35 })
  );
  clockSmall.position.set(0.3, -0.455, -0.1);
  tvGroup.add(tvBezel, tvScreen, tvShelf, shelfPlant, clockSmall);
  tvGroup.position.set(0.18, 2.04, roomD / 2 - 0.14);
  fpEnclosureGroup.add(tvGroup);

  // 电视下方北欧长虹竖纹橡木低矮护理边柜（郁金香花瓶 + 桌面相框 + 暖光微雾加湿器 + 精装书 + 编织筐！）
  const credenza = createSimsWardCredenza({
    flutedOakTex: textures.flutedOakTex,
    kiteTex: textures.kiteTex,
    shadowTex: textures.shadowTex,
  });
  credenza.position.set(0.18, 0, roomD / 2 - 0.34);
  fpEnclosureGroup.add(credenza);

  // 壁挂分体静音空调（高悬于前墙右上方）
  const acGroup = new THREE.Group();
  const acBody = new THREE.Mesh(
    new RoundedBoxGeometry(1.06, 0.3, 0.24, 4, 0.045),
    new THREE.MeshStandardMaterial({ color: '#FAFBFD', roughness: 0.28 })
  );
  acBody.castShadow = true;
  const acVane = new THREE.Mesh(
    new RoundedBoxGeometry(0.92, 0.032, 0.04, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: '#DCE4EC', roughness: 0.35 })
  );
  acVane.position.set(0, -0.1, -0.125);
  acVane.rotation.x = 0.35;
  const acLed = new THREE.Mesh(
    new THREE.PlaneGeometry(0.12, 0.035),
    new THREE.MeshBasicMaterial({ color: '#5EEAD4' })
  );
  acLed.rotation.y = Math.PI;
  acLed.position.set(-0.32, 0.01, -0.122);
  acGroup.add(acBody, acVane, acLed);
  acGroup.position.set(-1.68, 3.02, roomD / 2 - 0.24);
  fpEnclosureGroup.add(acGroup);

  // 4D. 前墙右侧温馨陪护软装区：双人布艺陪护沙发 + 三只抱枕 + 针织搭毯 + 圆橡木边几 + 温暖落地灯 + 铁丝照片墙 + 垂蔓常春藤搁板
  const sofaGroup = new THREE.Group();
  addContactShadow(sofaGroup, textures.shadowTex, 1.92, 0.94, 0, 0, 0.62);

  const sofaFabric = new THREE.MeshStandardMaterial({
    color: isWard ? '#DFE9E4' : '#DCE6EF',
    roughness: 0.88,
  });
  const sofaFrame = new THREE.Mesh(new RoundedBoxGeometry(1.66, 0.14, 0.76, 3, 0.03), warmOak);
  sofaFrame.position.y = 0.19;
  sofaFrame.castShadow = true;

  [
    [-0.72, -0.29],
    [0.72, -0.29],
    [-0.72, 0.29],
    [0.72, 0.29],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.017, 0.16, 10), warmOak);
    leg.position.set(lx, 0.08, lz);
    sofaGroup.add(leg);
  });

  [-0.38, 0.38].forEach((cx) => {
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.74, 0.18, 0.7, 5, 0.06), sofaFabric);
    seat.position.set(cx, 0.35, -0.02);
    seat.castShadow = true;
    seat.receiveShadow = true;
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.74, 0.48, 0.2, 5, 0.065), sofaFabric);
    back.position.set(cx, 0.66, 0.26);
    back.rotation.x = -0.1;
    back.castShadow = true;
    sofaGroup.add(seat, back);
  });

  [-0.78, 0.78].forEach((ax) => {
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.42, 0.74, 4, 0.05), sofaFabric);
    arm.position.set(ax, 0.44, 0);
    arm.castShadow = true;
    sofaGroup.add(arm);
  });

  const pillow1 = new THREE.Mesh(
    new RoundedBoxGeometry(0.35, 0.33, 0.13, 5, 0.055),
    new THREE.MeshStandardMaterial({ color: '#E3A482', roughness: 0.86 })
  );
  pillow1.position.set(-0.52, 0.57, 0.11);
  pillow1.rotation.set(-0.18, 0.32, 0.12);
  pillow1.castShadow = true;

  const pillow2 = new THREE.Mesh(
    new RoundedBoxGeometry(0.33, 0.31, 0.12, 5, 0.055),
    new THREE.MeshStandardMaterial({ color: '#9FC2B3', roughness: 0.86 })
  );
  pillow2.position.set(0.51, 0.56, 0.12);
  pillow2.rotation.set(-0.16, -0.28, -0.1);
  pillow2.castShadow = true;

  // 柔软奶油云朵抱枕（点缀沙发中央）
  const cloudPillow = new THREE.Mesh(
    new RoundedBoxGeometry(0.32, 0.22, 0.11, 5, 0.075),
    new THREE.MeshStandardMaterial({ color: '#FFFBF2', roughness: 0.92 })
  );
  cloudPillow.position.set(0.02, 0.52, 0.09);
  cloudPillow.rotation.set(-0.12, 0.06, -0.04);
  cloudPillow.castShadow = true;

  const throwMat = new THREE.MeshStandardMaterial({
    map: textures.knitThrowTex,
    bumpMap: textures.knitThrowTex,
    bumpScale: 0.018,
    roughness: 0.92,
  });
  const sofaThrowTop = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.04, 0.54, 4, 0.018), throwMat);
  sofaThrowTop.position.set(0.7, 0.66, -0.02);
  sofaThrowTop.rotation.z = -0.18;
  const sofaThrowDrop = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.38, 0.52, 4, 0.02), throwMat);
  sofaThrowDrop.position.set(0.86, 0.48, -0.02);

  sofaGroup.add(sofaFrame, pillow1, pillow2, cloudPillow, sofaThrowTop, sofaThrowDrop);
  sofaGroup.position.set(-1.72, 0, roomD / 2 - 0.56);
  fpEnclosureGroup.add(sofaGroup);

  // 沙发上方温馨铁丝照片网格 + 垂吊常春藤橡木壁挂搁板
  const photoGrid = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 0.84),
    new THREE.MeshStandardMaterial({
      map: createWirePhotoGridTexture(),
      transparent: true,
      roughness: 0.65,
    })
  );
  photoGrid.rotation.y = Math.PI;
  photoGrid.position.set(-1.42, 1.98, roomD / 2 - 0.14);
  fpEnclosureGroup.add(photoGrid);

  const ivyShelf = createSimsTrailingIvyShelf();
  ivyShelf.position.set(-2.38, 2.12, roomD / 2 - 0.22);
  fpEnclosureGroup.add(ivyShelf);

  // 沙发旁北欧原木圆茶几 + 白瓷茶杯 + 原木纸巾盒 + 暖光玻璃小香薰
  const sideTable = new THREE.Group();
  addContactShadow(sideTable, textures.shadowTex, 0.58, 0.58, 0, 0, 0.48);
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.23, 0.036, 26), warmOak);
  tableTop.position.y = 0.5;
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.012, 0.5, 10), warmOak);
    leg.position.set(Math.cos(a) * 0.14, 0.25, Math.sin(a) * 0.14);
    leg.rotation.z = Math.cos(a) * 0.12;
    leg.rotation.x = -Math.sin(a) * 0.12;
    sideTable.add(leg);
  }
  const tissueBox = new THREE.Mesh(
    new RoundedBoxGeometry(0.17, 0.09, 0.1, 3, 0.014),
    new THREE.MeshStandardMaterial({ color: '#FAF8F3', roughness: 0.48 })
  );
  tissueBox.position.set(-0.04, 0.562, 0.045);
  tissueBox.rotation.y = 0.25;
  const tissueTop = new THREE.Mesh(new RoundedBoxGeometry(0.172, 0.016, 0.102, 2, 0.005), warmOak);
  tissueTop.position.set(-0.04, 0.61, 0.045);
  tissueTop.rotation.y = 0.25;
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.031, 0.08, 16),
    new THREE.MeshStandardMaterial({ color: '#FFFDF8', roughness: 0.22 })
  );
  mug.position.set(0.095, 0.558, -0.055);
  sideTable.add(tableTop, tissueBox, tissueTop, mug);
  sideTable.position.set(-0.56, 0, roomD / 2 - 0.5);
  fpEnclosureGroup.add(sideTable);

  // 沙发旁角落温暖亚麻罩落地灯
  const floorLamp = new THREE.Group();
  addContactShadow(floorLamp, textures.shadowTex, 0.52, 0.52, 0, 0, 0.46);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.03, 22), satinBrass);
  lampBase.position.y = 0.015;
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 1.48, 12), satinBrass);
  lampPole.position.y = 0.75;
  const lampShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.21, 0.29, 24, 1, true),
    new THREE.MeshStandardMaterial({
      color: '#FFF9EC',
      emissive: '#FFD994',
      emissiveIntensity: isEvening ? 1.15 : 0.68,
      roughness: 0.85,
      side: THREE.DoubleSide,
    })
  );
  lampShade.position.y = 1.54;
  floorLamp.add(lampBase, lampPole, lampShade);
  floorLamp.position.set(-2.82, 0, roomD / 2 - 0.48);
  fpEnclosureGroup.add(floorLamp);

  const floorLampLight = new THREE.PointLight('#FFE2AE', isEvening ? 1.55 : 0.76, 6.6, 1.5);
  floorLampLight.position.set(-2.76, 1.55, roomD / 2 - 0.56);
  fpEnclosureGroup.add(floorLampLight);

  // === 5. 最右侧封闭外墙 + ICU 阳光走廊精装（隔玻璃望出去层次丰富、温暖逼真！） ===
  const rightOuterWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallH, roomD), wallInnerMat);
  rightOuterWall.position.set(roomW / 2 + corridorW - 0.04, wallH / 2, 0);
  rightOuterWall.receiveShadow = true;
  fpEnclosureGroup.add(rightOuterWall);

  addWallTrim(
    fpEnclosureGroup,
    roomD,
    [roomW / 2 + corridorW - 0.13, 0, 0],
    -Math.PI / 2,
    true
  );

  const corridorLight = new THREE.PointLight('#FFF5E0', isEvening ? 1.25 : 1.05, 8.5, 1.35);
  corridorLight.position.set(roomW / 2 + corridorW / 2, 3.05, -0.2);

  if (!isWard) {
    fpEnclosureGroup.add(corridorLight);

    // 走廊顶部双条暖光灯带
    [-1.1, 1.15].forEach((cz) => {
      const cLamp = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.04, 1.28, 2, 0.01), panelLampMat);
      cLamp.position.set(roomW / 2 + corridorW / 2, wallH - 0.04, cz);
      fpEnclosureGroup.add(cLamp);
    });

    // 走廊外墙原木防撞安全扶手 + 不锈钢托架（瞬间拉满现代三甲疗愈医院质感！）
    const corrHandrail = new THREE.Mesh(
      new RoundedBoxGeometry(0.065, 0.085, roomD - 0.4, 3, 0.025),
      warmOak
    );
    corrHandrail.position.set(roomW / 2 + corridorW - 0.18, 0.94, 0);
    corrHandrail.castShadow = true;
    fpEnclosureGroup.add(corrHandrail);

    [-2.1, -0.7, 0.7, 2.1].forEach((bz) => {
      const brk = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.045), brushedAlum);
      brk.position.set(roomW / 2 + corridorW - 0.14, 0.94, bz);
      fpEnclosureGroup.add(brk);
    });

    // 走廊外墙两幅装裱疗愈艺术画（含实木画框 + 白卡纸衬底 + 顶部黄铜画灯）
    const addCorridorFrame = (tex: THREE.Texture, zPos: number) => {
      const fg = new THREE.Group();
      const frame = new THREE.Mesh(new RoundedBoxGeometry(0.05, 1.16, 0.88, 3, 0.015), warmOak);
      frame.castShadow = true;
      const matBoard = new THREE.Mesh(
        new THREE.PlaneGeometry(0.78, 1.04),
        new THREE.MeshStandardMaterial({ color: '#FCFBF8', roughness: 0.85 })
      );
      matBoard.rotation.y = -Math.PI / 2;
      matBoard.position.x = -0.028;
      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(0.68, 0.92),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62 })
      );
      art.rotation.y = -Math.PI / 2;
      art.position.x = -0.032;
      const picLight = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.028, 0.36, 2, 0.01), satinBrass);
      picLight.position.set(-0.07, 0.64, 0);
      fg.add(frame, matBoard, art, picLight);
      fg.position.set(roomW / 2 + corridorW - 0.15, 1.94, zPos);
      fpEnclosureGroup.add(fg);
    };
    addCorridorFrame(textures.healingArtTex, -1.35);
    addCorridorFrame(textures.botanicalArtTex, 1.18);

    // 走廊中部人文关怀亚麻照片布告栏 + 双黄铜暖光壁灯 + 兰花高脚花架（隔玻璃尽收眼底！）
    const corrDecor = createSimsCorridorDecor({
      bulletinBoardTex: textures.bulletinBoardTex,
      healingPosterTex: textures.healingPosterTex,
      shadowTex: textures.shadowTex,
      isEvening,
    });
    corrDecor.position.set(roomW / 2 + corridorW - 0.15, 0, 0);
    fpEnclosureGroup.add(corrDecor);

    // 走廊地面柔和浅蓝灰引导饰带（提升现代医院建筑质感）
    const corrLane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, roomD - 0.4),
      new THREE.MeshStandardMaterial({ color: '#CFE0EB', roughness: 0.5 })
    );
    corrLane.rotation.x = -Math.PI / 2;
    corrLane.position.set(roomW / 2 + corridorW / 2, 0.005, 0);
    fpEnclosureGroup.add(corrLane);

    // 走廊尽头悬吊发光科室导视牌（严禁使用中圆点）
    const hangSign = new THREE.Group();
    const signBox = new THREE.Mesh(
      new RoundedBoxGeometry(1.12, 0.27, 0.05, 3, 0.014),
      new THREE.MeshStandardMaterial({ color: '#1B4B72', roughness: 0.35 })
    );
    const signFaceFront = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.24),
      new THREE.MeshStandardMaterial({
        map: createCorridorSignTexture(),
        emissive: '#FFFFFF',
        emissiveMap: createCorridorSignTexture(),
        emissiveIntensity: 0.28,
        roughness: 0.3,
      })
    );
    signFaceFront.position.z = 0.028;
    const signFaceBack = signFaceFront.clone();
    signFaceBack.rotation.y = Math.PI;
    signFaceBack.position.z = -0.028;
    [-0.36, 0.36].forEach((rx) => {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.56, 8), brushedAlum);
      rod.position.set(rx, 0.4, 0);
      hangSign.add(rod);
    });
    hangSign.add(signBox, signFaceFront, signFaceBack);
    hangSign.rotation.y = Math.PI / 2;
    hangSign.position.set(roomW / 2 + corridorW / 2, 2.86, 1.45);
    fpEnclosureGroup.add(hangSign);

    // 走廊角落大型陶瓷绿植盆栽 + 探视等候木长凳
    const corrPlant = createSimsPottedPlant('tall', textures.shadowTex);
    corrPlant.position.set(roomW / 2 + corridorW - 0.52, 0, 2.18);
    fpEnclosureGroup.add(corrPlant);

    const bench = new THREE.Group();
    addContactShadow(bench, textures.shadowTex, 0.52, 1.15, 0, 0, 0.46);
    const bSeat = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.055, 1.06, 3, 0.018), warmOak);
    bSeat.position.y = 0.44;
    bSeat.castShadow = true;
    const bPad = new THREE.Mesh(
      new RoundedBoxGeometry(0.38, 0.045, 0.96, 4, 0.02),
      new THREE.MeshStandardMaterial({ color: '#E2ECE8', roughness: 0.85 })
    );
    bPad.position.y = 0.485;
    [-0.42, 0.42].forEach((bz) => {
      const leg = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.42, 0.05, 2, 0.01), warmOak);
      leg.position.set(0, 0.21, bz);
      bench.add(leg);
    });
    bench.add(bSeat, bPad);
    bench.position.set(roomW / 2 + corridorW - 0.42, 0, -2.05);
    fpEnclosureGroup.add(bench);
  } else {
    // 普通 12 床（第 7 天）：右侧温馨墙面装饰（疗愈水彩壁画 + 原木换鞋凳/边柜）
    const wardArtGroup = new THREE.Group();
    const frame = new THREE.Mesh(new RoundedBoxGeometry(0.06, 1.24, 0.94, 3, 0.018), warmOak);
    const matB = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 1.12),
      new THREE.MeshStandardMaterial({ color: '#FCFBF8', roughness: 0.85 })
    );
    matB.rotation.y = -Math.PI / 2;
    matB.position.x = -0.032;
    const artP = new THREE.Mesh(
      new THREE.PlaneGeometry(0.74, 1.0),
      new THREE.MeshStandardMaterial({ map: textures.healingArtTex, roughness: 0.62 })
    );
    artP.rotation.y = -Math.PI / 2;
    artP.position.x = -0.036;
    wardArtGroup.add(frame, matB, artP);
    wardArtGroup.position.set(roomW / 2 - 0.14, 1.96, 0.45);
    fpEnclosureGroup.add(wardArtGroup);
  }

  fpEnclosureGroup.visible = fpVisible;
  scene.add(fpEnclosureGroup);

  // === 6. ICU 透明玻璃探视隔断墙（常驻，降低半墙至 0.76m + 温润橡木窗台，8 岁小宝全身表情清晰无遮挡！） ===
  if (!isWard) {
    const glassWallGroup = new THREE.Group();
    const lowWallH = 0.76;

    const lowWall = new THREE.Mesh(new THREE.BoxGeometry(0.15, lowWallH, roomD - 0.16), [
      wallInnerMat,
      wallInnerMat,
      trimWhite,
      trimWhite,
      trimWhite,
      trimWhite,
    ]);
    lowWall.position.y = lowWallH / 2;
    lowWall.receiveShadow = true;
    lowWall.castShadow = true;
    glassWallGroup.add(lowWall);

    // 矮墙两侧踢脚线
    [-0.082, 0.082].forEach((bx) => {
      const base = new THREE.Mesh(new RoundedBoxGeometry(0.024, 0.12, roomD - 0.2, 2, 0.006), trimWhite);
      base.position.set(bx, 0.06, 0);
      glassWallGroup.add(base);
    });

    // 矮墙顶部宽厚温润北欧橡木窗台（Sims 4 标志性温暖材质收口）
    const oakSill = new THREE.Mesh(
      new RoundedBoxGeometry(0.24, 0.052, roomD - 0.12, 4, 0.016),
      warmOak
    );
    oakSill.position.y = lowWallH + 0.024;
    oakSill.castShadow = true;
    oakSill.receiveShadow = true;
    glassWallGroup.add(oakSill);

    // 橡木窗台精致生活点缀：迷你多肉 + 免洗手消泵瓶 + 暖木小摆件
    const sillSucculent = createSimsPottedPlant('mini');
    sillSucculent.scale.setScalar(0.55);
    sillSucculent.position.set(0, lowWallH + 0.05, 1.72);
    glassWallGroup.add(sillSucculent);

    const sillGel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.12, 14),
      new THREE.MeshStandardMaterial({ color: '#CBEBF7', roughness: 0.22 })
    );
    sillGel.position.set(0, lowWallH + 0.11, -1.78);
    const sillPump = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.036, 8), trimWhite);
    sillPump.position.set(0, lowWallH + 0.185, -1.78);
    glassWallGroup.add(sillGel, sillPump);

    // 晶莹钢化探视玻璃（仅在 2.28m 高处设细磨砂防撞装饰条，绝不挡大人与小宝面部）
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#E6F5FF',
      roughness: 0.05,
      metalness: 0.1,
      transparent: true,
      opacity: 0.14,
      clearcoat: 1.0,
      depthWrite: false,
    });
    const glassH = wallH - lowWallH - 0.22;
    const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.03, glassH, roomD - 0.34), glassMat);
    glassPane.position.y = lowWallH + 0.05 + glassH / 2;
    glassPane.renderOrder = 10;
    glassWallGroup.add(glassPane);

    // 高位极简磨砂防撞标识细条（y = 2.26m，柔和通透）
    const frostBand = new THREE.Mesh(
      new THREE.PlaneGeometry(roomD - 0.4, 0.08),
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    frostBand.rotation.y = Math.PI / 2;
    frostBand.position.set(-0.018, 2.26, 0);
    frostBand.renderOrder = 11;
    glassWallGroup.add(frostBand);

    // 精致香槟银立柱与横框
    const frameAlum = new THREE.MeshStandardMaterial({ color: '#8FA0B2', metalness: 0.62, roughness: 0.28 });
    [-2.74, -0.92, 0.92, 2.74].forEach((zPost) => {
      const post = new THREE.Mesh(new RoundedBoxGeometry(0.06, glassH + 0.06, 0.06, 2, 0.01), frameAlum);
      post.position.set(0, lowWallH + 0.05 + glassH / 2, zPost);
      post.castShadow = true;
      glassWallGroup.add(post);
    });
    const transom = new THREE.Mesh(new RoundedBoxGeometry(0.065, 0.05, roomD - 0.14, 2, 0.01), frameAlum);
    transom.position.y = 2.76;
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, roomD), [
      frameAlum,
      frameAlum,
      cutawayCapMat,
      frameAlum,
      frameAlum,
      frameAlum,
    ]);
    topBeam.position.y = wallH - 0.16;
    glassWallGroup.add(transom, topBeam);

    glassWallGroup.position.set(roomW / 2 - 0.05, 0, 0);
    scene.add(glassWallGroup);
  }

  return {
    fpEnclosureGroup,
    panelLampMat,
    sconceLampMat,
    floorLampLight,
    corridorLight,
  };
}
