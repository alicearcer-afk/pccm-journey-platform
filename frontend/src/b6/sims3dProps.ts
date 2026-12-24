import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DayScript, HotspotId } from './dayScripts';
import {
  createStickyNoteTexture,
  createVentilatorScreenTexture,
  createWhiteboardTexture,
} from './sims3dTextures';

/**
 * Sims 4 Alpha CC 风格高精度 3D 医疗与生活道具复合建模库
 * 全部采用 RoundedBoxGeometry / TubeGeometry / LatheGeometry + PBR 材质 + Contact Shadow
 */

export function tagInteractive(obj: THREE.Object3D, id: HotspotId) {
  obj.userData.hotspotId = id;
  obj.traverse((child) => {
    child.userData.hotspotId = id;
  });
}

export function addContactShadow(
  parent: THREE.Object3D,
  shadowTex: THREE.Texture,
  width: number,
  depth: number,
  x = 0,
  z = 0,
  opacity = 0.72
) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity,
      depthWrite: false,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.008, z);
  parent.add(mesh);
  return mesh;
}

function createMedicalCaster(): THREE.Group {
  const g = new THREE.Group();
  const chrome = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.78, roughness: 0.24 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 10), chrome);
  stem.position.y = 0.085;
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.032, 14), rubber);
  wheel.rotation.z = Math.PI / 2;
  wheel.position.y = 0.042;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.038, 10), chrome);
  hub.rotation.z = Math.PI / 2;
  hub.position.y = 0.042;
  g.add(stem, wheel, hub);
  return g;
}

/** 1. 高精度 Sims 4 级电动医疗病床（贴入 Nano Banana 3 褶皱棉被 + 针织搭毯 + 温润木纹床尾饰板） */
export function createSimsHospitalBed(opts: {
  day: number;
  isWard: boolean;
  canWalkFreely: boolean;
  bedChenTex: THREE.Texture | null;
  shadowTex: THREE.Texture;
  duvetTex?: THREE.Texture | null;
  knitThrowTex?: THREE.Texture | null;
}): {
  group: THREE.Group;
  duvet: THREE.Mesh;
  chenBedMesh: THREE.Mesh | null;
  emptyBedExtras: THREE.Group;
} {
  const { day, isWard, canWalkFreely, bedChenTex, shadowTex, duvetTex = null, knitThrowTex = null } = opts;
  const g = new THREE.Group();

  const whitePaint = new THREE.MeshStandardMaterial({ color: '#F6F8FA', roughness: 0.34, metalness: 0.06 });
  const slateFrame = new THREE.MeshStandardMaterial({ color: '#6E859E', roughness: 0.42, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#DCE3EC', metalness: 0.82, roughness: 0.2 });
  const oakAccent = new THREE.MeshStandardMaterial({ color: '#D6B792', roughness: 0.52 });
  const mattressMat = new THREE.MeshStandardMaterial({ color: '#FAFBFD', roughness: 0.86 });
  const duvetColor = isWard ? '#EEF5FA' : '#EBF4FA';
  const duvetMat = duvetTex
    ? new THREE.MeshStandardMaterial({
        map: duvetTex,
        bumpMap: duvetTex,
        bumpScale: 0.026,
        color: duvetColor,
        roughness: 0.86,
        metalness: 0.02,
      })
    : new THREE.MeshStandardMaterial({ color: isWard ? '#99C2E2' : '#8AB6DA', roughness: 0.78 });
  const accentBlueMat = new THREE.MeshStandardMaterial({ color: '#5D87B0', roughness: 0.44 });

  addContactShadow(g, shadowTex, 2.25, 3.05, 0, 0, 0.78);

  // 四角医用万向脚轮 + 下层金属底框
  const wheelPts: [number, number][] = [
    [-0.66, -1.04],
    [0.66, -1.04],
    [-0.66, 1.04],
    [0.66, 1.04],
  ];
  wheelPts.forEach(([wx, wz]) => {
    const c = createMedicalCaster();
    c.position.set(wx, 0, wz);
    g.add(c);
  });

  const lowerChassis = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.08, 2.24, 3, 0.025), slateFrame);
  lowerChassis.position.y = 0.16;
  lowerChassis.castShadow = true;
  g.add(lowerChassis);

  // 液压升降双立柱
  [-0.58, 0.58].forEach((zPos) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.34, 16), whitePaint);
    col.position.set(0, 0.34, zPos);
    col.castShadow = true;
    g.add(col);
  });

  // 上层主床架平台
  const deck = new THREE.Mesh(new RoundedBoxGeometry(1.64, 0.14, 2.52, 4, 0.04), whitePaint);
  deck.position.y = 0.52;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // 蓝色医疗防撞边条（参考图 1/2 病床两侧蓝边）
  [-0.81, 0.81].forEach((xSide) => {
    const strip = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.08, 2.42, 2, 0.015), accentBlueMat);
    strip.position.set(xSide, 0.53, 0);
    g.add(strip);
  });

  // 柔软圆角主体床垫
  const mattress = new THREE.Mesh(new RoundedBoxGeometry(1.48, 0.21, 2.34, 5, 0.075), mattressMat);
  mattress.position.y = 0.68;
  mattress.castShadow = true;
  mattress.receiveShadow = true;
  g.add(mattress);

  // 抬起靠背垫（ICU 期间半卧位，第 6 天更高，第 7 天平整）
  const backrestAngle = canWalkFreely ? 0.08 : day >= 6 ? 0.56 : 0.32;
  const backrestGroup = new THREE.Group();
  backrestGroup.position.set(0, 0.72, -0.35);
  backrestGroup.rotation.x = backrestAngle;
  const backPad = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.14, 0.86, 4, 0.05), mattressMat);
  backPad.position.set(0, 0.05, -0.4);
  backPad.castShadow = true;
  backrestGroup.add(backPad);

  g.add(backrestGroup);

  // 空床时才显示的 3D 立体枕头与白被折边（卧床时隐藏避免穿模老陈卧床 CG，下床后立即显现）
  const emptyBedExtras = new THREE.Group();
  const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.98, 0.22, 0.48, 5, 0.095), mattressMat);
  pillow.position.set(0, 0.96, -0.82);
  pillow.rotation.x = backrestAngle;
  pillow.castShadow = true;
  emptyBedExtras.add(pillow);

  const duvetFold = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.09, 0.26, 4, 0.04), mattressMat);
  duvetFold.position.set(0, 0.90, -0.26);
  duvetFold.castShadow = true;
  emptyBedExtras.add(duvetFold);
  emptyBedExtras.visible = canWalkFreely || !bedChenTex;
  g.add(emptyBedExtras);

  // 柔和 3D 羽绒被（Nano Banana 3 褶皱棉被 + 双侧自然垂摆 + 床尾温暖华夫格针织搭毯）
  const duvet = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.2, 1.5, 6, 0.085), duvetMat);
  duvet.position.set(0, 0.83, 0.4);
  duvet.castShadow = true;
  duvet.receiveShadow = true;
  duvet.name = 'duvet';
  g.add(duvet);

  // 被褥两侧柔和包边垂坠（打破硬盒感）
  [-0.77, 0.77].forEach((xSide) => {
    const drape = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.22, 1.44, 4, 0.036), duvetMat);
    drape.position.set(xSide, 0.74, 0.4);
    drape.castShadow = true;
    g.add(drape);
  });

  // 床尾横搭的温暖奶油燕麦华夫格针织毛毯（圆润贴合棉被弧面，柔和垂坠不生硬）
  const throwMat = knitThrowTex
    ? new THREE.MeshStandardMaterial({
        map: knitThrowTex,
        bumpMap: knitThrowTex,
        bumpScale: 0.02,
        roughness: 0.92,
      })
    : new THREE.MeshStandardMaterial({ color: '#EFE5D6', roughness: 0.9 });
  const bedThrowTop = new THREE.Mesh(new RoundedBoxGeometry(1.58, 0.034, 0.46, 6, 0.016), throwMat);
  bedThrowTop.position.set(0, 0.922, 0.86);
  bedThrowTop.castShadow = true;
  bedThrowTop.receiveShadow = true;
  g.add(bedThrowTop);
  [-0.785, 0.785].forEach((xSide) => {
    const throwDrop = new THREE.Mesh(new RoundedBoxGeometry(0.044, 0.22, 0.44, 5, 0.02), throwMat);
    throwDrop.position.set(xSide, 0.815, 0.86);
    throwDrop.castShadow = true;
    g.add(throwDrop);
  });

  // 镂空弧形现代注塑床头板 & 床尾板（融入温润浅橡木饰条 + 柔光圆角，告别塑料白盒）
  const buildBoard = (zPos: number, height: number) => {
    const bg = new THREE.Group();
    const main = new THREE.Mesh(new RoundedBoxGeometry(1.62, height, 0.09, 5, 0.04), whitePaint);
    main.position.y = height / 2 + 0.52;
    main.castShadow = true;
    bg.add(main);
    const woodInlay = new THREE.Mesh(
      new RoundedBoxGeometry(1.32, height * 0.52, 0.102, 4, 0.028),
      oakAccent
    );
    woodInlay.position.y = height * 0.54 + 0.52;
    bg.add(woodInlay);
    const accent = new THREE.Mesh(new RoundedBoxGeometry(1.16, height * 0.14, 0.108, 3, 0.015), accentBlueMat);
    accent.position.y = height * 0.82 + 0.52;
    bg.add(accent);
    // 顶栏圆弧金属握杆
    const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.48, 12), chromeMat);
    topRail.rotation.z = Math.PI / 2;
    topRail.position.y = height + 0.55;
    bg.add(topRail);
    bg.position.z = zPos;
    return bg;
  };
  g.add(buildBoard(-1.26, 0.68));
  g.add(buildBoard(1.26, 0.48));

  // 流线型双段医用侧护栏（TubeGeometry 弯曲管材，参考图 3）
  const buildSideRail = (xSide: number, zStart: number, zEnd: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xSide, 0.58, zStart),
      new THREE.Vector3(xSide, 0.98, zStart + 0.08),
      new THREE.Vector3(xSide, 0.98, zEnd - 0.08),
      new THREE.Vector3(xSide, 0.58, zEnd),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.026, 10, false), whitePaint);
    tube.castShadow = true;
    g.add(tube);

    const midBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, Math.abs(zEnd - zStart) - 0.16, 10),
      chromeMat
    );
    midBar.rotation.x = Math.PI / 2;
    midBar.position.set(xSide, 0.79, (zStart + zEnd) / 2);
    g.add(midBar);
  };
  [-0.84, 0.84].forEach((xSide) => {
    buildSideRail(xSide, -0.96, -0.14);
    buildSideRail(xSide, 0.04, 0.88);
  });

  // 自然侧望床旁休养的卧床老陈 CG（绝不直盯镜头，下床时自动隐藏）
  let chenBedMesh: THREE.Mesh | null = null;
  if (bedChenTex) {
    const mat = new THREE.MeshBasicMaterial({
      map: bedChenTex,
      transparent: true,
      alphaTest: 0.12,
      side: THREE.DoubleSide,
    });
    chenBedMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.04), mat);
    chenBedMesh.position.set(0, day >= 6 ? 1.24 : 1.18, -0.52);
    chenBedMesh.rotation.x = -0.46;
    chenBedMesh.renderOrder = 3;
    chenBedMesh.visible = !canWalkFreely;
    g.add(chenBedMesh);
  }

  return { group: g, duvet, chenBedMesh, emptyBedExtras };
}

/** 2. 高精度不锈钢五爪滚轮输液架 + 透明输液袋（参考图 1/2/3） */
export function createSimsIVStand(shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const chrome = new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.86, roughness: 0.18 });
  const plastic = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.4 });
  const bagMat = new THREE.MeshPhysicalMaterial({
    color: '#DDF2FF',
    roughness: 0.15,
    metalness: 0.0,
    transmission: 0.55,
    transparent: true,
    opacity: 0.88,
  });

  addContactShadow(g, shadowTex, 0.72, 0.72, 0, 0, 0.52);

  // 五爪星形底架 + 5 迷你脚轮
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.028, 0.28, 2, 0.008), chrome);
    arm.position.set(Math.sin(a) * 0.14, 0.08, Math.cos(a) * 0.14);
    arm.rotation.y = a;
    arm.castShadow = true;
    g.add(arm);

    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.022, 10),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 })
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(Math.sin(a) * 0.26, 0.026, Math.cos(a) * 0.26);
    g.add(wheel);
  }

  // 主伸缩杆 + 中段旋钮
  const lowerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.05, 14), chrome);
  lowerPole.position.y = 0.6;
  lowerPole.castShadow = true;
  const upperPole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 1.1, 12), chrome);
  upperPole.position.y = 1.62;
  upperPole.castShadow = true;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.06, 14), plastic);
  collar.position.y = 1.12;
  g.add(lowerPole, upperPole, collar);

  // 顶部弯曲挂钩（双钩 TubeGeometry）
  [-1, 1].forEach((dir) => {
    const hookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 2.16, 0),
      new THREE.Vector3(dir * 0.14, 2.21, 0),
      new THREE.Vector3(dir * 0.21, 2.13, 0),
      new THREE.Vector3(dir * 0.19, 2.09, 0),
    ]);
    const hook = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 16, 0.009, 8, false), chrome);
    g.add(hook);
  });

  // 透明输液袋 + 液面 + 软管
  const bag = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.24, 0.055, 4, 0.022), bagMat);
  bag.position.set(0.18, 1.94, 0);
  bag.castShadow = true;
  const liquid = new THREE.Mesh(
    new RoundedBoxGeometry(0.115, 0.15, 0.042, 3, 0.015),
    new THREE.MeshStandardMaterial({ color: '#9BD7F7', transparent: true, opacity: 0.72, roughness: 0.2 })
  );
  liquid.position.set(0.18, 1.90, 0);
  const dripTubeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.18, 1.81, 0),
    new THREE.Vector3(0.19, 1.48, 0.04),
    new THREE.Vector3(0.14, 1.15, 0.08),
    new THREE.Vector3(0.06, 0.95, 0.03),
  ]);
  const dripTube = new THREE.Mesh(
    new THREE.TubeGeometry(dripTubeCurve, 18, 0.0055, 6, false),
    new THREE.MeshStandardMaterial({ color: '#E0F2FE', transparent: true, opacity: 0.75 })
  );
  g.add(bag, liquid, dripTube);

  return g;
}

/** 3. 高精度呼吸机 / NIV 移动推车（带双螺纹管与实时波形触屏） */
export function createSimsVentilatorCart(dayScript: DayScript, shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.38, metalness: 0.06 });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#5A89B5', roughness: 0.45 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.8, roughness: 0.22 });
  const tubeBlue = new THREE.MeshStandardMaterial({ color: '#8CC9EC', roughness: 0.5 });

  addContactShadow(g, shadowTex, 0.95, 0.88, 0, 0, 0.62);

  // 四轮星座
  const pts: [number, number][] = [
    [-0.26, -0.24],
    [0.26, -0.24],
    [-0.26, 0.24],
    [0.26, 0.24],
  ];
  pts.forEach(([x, z]) => {
    const caster = createMedicalCaster();
    caster.scale.setScalar(0.76);
    caster.position.set(x, 0, z);
    g.add(caster);
  });

  const base = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.07, 0.56, 3, 0.025), whiteMat);
  base.position.y = 0.11;
  base.castShadow = true;
  g.add(base);

  // 中柱 + 托盘
  const post = new THREE.Mesh(new RoundedBoxGeometry(0.12, 1.02, 0.1, 3, 0.03), chrome);
  post.position.set(0, 0.64, -0.08);
  post.castShadow = true;
  const shelf = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.055, 0.48, 3, 0.02), whiteMat);
  shelf.position.set(0, 0.84, 0);
  shelf.castShadow = true;
  g.add(post, shelf);

  // 呼吸机主机箱 + 倾斜触摸屏
  const mainUnit = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.34, 0.34, 4, 0.04), whiteMat);
  mainUnit.position.set(0, 1.04, -0.02);
  mainUnit.castShadow = true;
  const topTrim = new THREE.Mesh(new RoundedBoxGeometry(0.47, 0.04, 0.35, 3, 0.015), accentMat);
  topTrim.position.set(0, 1.21, -0.02);
  g.add(mainUnit, topTrim);

  const screenBezel = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.33, 0.05, 4, 0.02), whiteMat);
  screenBezel.position.set(0, 1.44, -0.03);
  screenBezel.rotation.x = -0.18;
  screenBezel.castShadow = true;
  const ventTex = createVentilatorScreenTexture(dayScript);
  const screenFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.39, 0.26),
    new THREE.MeshBasicMaterial({ map: ventTex })
  );
  screenFace.position.set(0, 1.44, -0.002);
  screenFace.rotation.x = -0.18;
  g.add(screenBezel, screenFace);

  // 透明湿化水罐
  const humidifier = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.072, 0.14, 16),
    new THREE.MeshPhysicalMaterial({ color: '#CBEBFA', transmission: 0.6, transparent: true, opacity: 0.85, roughness: 0.15 })
  );
  humidifier.position.set(0.24, 0.94, 0.11);
  g.add(humidifier);

  // 呼吸机双弧形管路（优雅弯向病床方向）
  const hose1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, 1.01, 0.11),
    new THREE.Vector3(0.42, 1.18, 0.16),
    new THREE.Vector3(0.68, 1.04, 0.24),
    new THREE.Vector3(0.84, 0.88, 0.18),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(hose1, 22, 0.017, 10, false), tubeBlue));

  const hose2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.18, 0.98, 0.16),
    new THREE.Vector3(0.38, 1.12, 0.24),
    new THREE.Vector3(0.64, 0.96, 0.30),
    new THREE.Vector3(0.82, 0.85, 0.22),
  ]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(hose2, 22, 0.015, 10, false), tubeBlue));

  return g;
}

/** 4. 高精医疗壁挂药柜 + 下层多抽屉护理台（参考图 2/3，贴入 Nano Banana 3 药柜贴图） */
export function createSimsMedicalCabinet(
  medShelfTex: THREE.Texture,
  shadowTex: THREE.Texture
): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#F7F8FA', roughness: 0.42 });
  const topWood = new THREE.MeshStandardMaterial({ color: '#EAE1D5', roughness: 0.52 });
  const brassHandle = new THREE.MeshStandardMaterial({ color: '#C9A87C', metalness: 0.72, roughness: 0.3 });

  addContactShadow(g, shadowTex, 0.92, 2.25, 0.08, 0, 0.58);

  // 下层白色抽屉护理台
  const baseCab = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.84, 1.98, 4, 0.03), whiteMat);
  baseCab.position.y = 0.42;
  baseCab.castShadow = true;
  baseCab.receiveShadow = true;
  g.add(baseCab);

  const counterTop = new THREE.Mesh(new RoundedBoxGeometry(0.74, 0.05, 2.06, 3, 0.02), topWood);
  counterTop.position.y = 0.855;
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  g.add(counterTop);

  // 6 格精致抽屉面板 + 香槟金细拉手
  for (let col = 0; col < 2; col++) {
    const zc = col === 0 ? -0.47 : 0.47;
    for (let row = 0; row < 3; row++) {
      const yc = 0.18 + row * 0.24;
      const face = new THREE.Mesh(new RoundedBoxGeometry(0.028, 0.21, 0.88, 2, 0.01), whiteMat);
      face.position.set(0.345, yc, zc);
      g.add(face);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 8), brassHandle);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0.372, yc + 0.03, zc);
      g.add(handle);
    }
  }

  // 上层壁挂开放药柜（嵌 Nano Banana 3 高精模拟人生药架立面！）
  const upperBox = new THREE.Mesh(new RoundedBoxGeometry(0.34, 1.05, 1.72, 4, 0.025), whiteMat);
  upperBox.position.set(-0.15, 2.12, -0.02);
  upperBox.castShadow = true;
  g.add(upperBox);

  const shelfFront = new THREE.Mesh(
    new THREE.PlaneGeometry(1.62, 0.96),
    new THREE.MeshStandardMaterial({ map: medShelfTex, roughness: 0.62 })
  );
  shelfFront.rotation.y = Math.PI / 2;
  shelfFront.position.set(0.026, 2.12, -0.02);
  g.add(shelfFront);

  // 药柜实景 3D 凸出隔板 + 错落彩色药瓶与病历盒（打破纯平面贴图感，近看也有立体视差！）
  [1.72, 2.08, 2.42].forEach((sy) => {
    const ledge = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.024, 1.62, 2, 0.006), topWood);
    ledge.position.set(0.055, sy, -0.02);
    ledge.castShadow = true;
    g.add(ledge);
  });
  const propBottles: { y: number; z: number; h: number; r: number; col: string }[] = [
    { y: 1.73, z: -0.64, h: 0.13, r: 0.028, col: '#8AD0F0' },
    { y: 1.73, z: -0.54, h: 0.1, r: 0.024, col: '#D28C4E' },
    { y: 1.73, z: -0.45, h: 0.11, r: 0.026, col: '#F8FAFC' },
    { y: 2.09, z: 0.34, h: 0.12, r: 0.028, col: '#7AC7B3' },
    { y: 2.09, z: 0.44, h: 0.095, r: 0.024, col: '#F4CE74' },
    { y: 2.43, z: -0.22, h: 0.11, r: 0.026, col: '#B5D6EC' },
  ];
  propBottles.forEach((b) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r, b.r, b.h, 12),
      new THREE.MeshStandardMaterial({ color: b.col, roughness: 0.28 })
    );
    mesh.position.set(0.062, b.y + b.h / 2, b.z);
    g.add(mesh);
  });
  // 中层彩色立式医疗档案盒
  ['#5D87B0', '#4A9C84', '#E2A679'].forEach((col, i) => {
    const binder = new THREE.Mesh(
      new RoundedBoxGeometry(0.095, 0.24, 0.068, 2, 0.008),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.65 })
    );
    binder.position.set(0.055, 2.22, -0.62 + i * 0.085);
    g.add(binder);
  });

  // 药柜底边暖白 LED 工作灯带
  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.02, 1.48),
    new THREE.MeshStandardMaterial({ color: '#FFFDF5', emissive: '#FFEFC7', emissiveIntensity: 0.9 })
  );
  ledStrip.position.set(-0.08, 1.59, -0.02);
  g.add(ledStrip);

  return g;
}

/** 5. 高精度滚轮医用圆凳（参考图 2/3） */
export function createSimsRollingStool(shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const chrome = new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.85, roughness: 0.18 });
  const cushion = new THREE.MeshStandardMaterial({ color: '#F5F2EC', roughness: 0.62 });

  addContactShadow(g, shadowTex, 0.64, 0.64, 0, 0, 0.5);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.026, 0.24, 2, 0.008), chrome);
    leg.position.set(Math.sin(a) * 0.12, 0.075, Math.cos(a) * 0.12);
    leg.rotation.y = a;
    g.add(leg);
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.02, 10),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 })
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(Math.sin(a) * 0.23, 0.024, Math.cos(a) * 0.23);
    g.add(wheel);
  }

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.44, 14), chrome);
  stem.position.y = 0.29;
  const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.012, 10, 28), chrome);
  footRing.rotation.x = Math.PI / 2;
  footRing.position.y = 0.22;
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.095, 24), cushion);
  seat.position.y = 0.54;
  seat.castShadow = true;
  const seatCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.215, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.35),
    cushion
  );
  seatCap.scale.y = 0.25;
  seatCap.position.y = 0.575;
  g.add(stem, footRing, seat, seatCap);

  return g;
}

/** 6. 高精度床头柜 + 女儿便利贴（Day 3+）+ 保温桶小米粥（Day 5+） */
export function createSimsNightstand(day: number, shadowTex: THREE.Texture): {
  group: THREE.Group;
  thermosGroup: THREE.Group | null;
  steamParticles: THREE.Mesh[];
} {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#F8F7F4', roughness: 0.45 });
  const oakTop = new THREE.MeshStandardMaterial({ color: '#DFC6A7', roughness: 0.55 });
  const brass = new THREE.MeshStandardMaterial({ color: '#C9A87C', metalness: 0.72, roughness: 0.32 });

  addContactShadow(g, shadowTex, 0.85, 0.78, 0, 0, 0.56);

  // 四个细短原木柜脚
  [
    [-0.24, -0.2],
    [0.24, -0.2],
    [-0.24, 0.2],
    [0.24, 0.2],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.1, 10), oakTop);
    leg.position.set(lx, 0.05, lz);
    g.add(leg);
  });

  const body = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.62, 0.54, 4, 0.03), whiteMat);
  body.position.y = 0.41;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const top = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.045, 0.58, 3, 0.018), oakTop);
  top.position.y = 0.735;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  // 两个抽屉把手
  [0.28, 0.54].forEach((hy) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8), brass);
    h.rotation.z = Math.PI / 2;
    h.position.set(0, hy, 0.285);
    g.add(h);
  });

  // 女儿黄色暖心手写便利贴（Day 3+）
  if (day >= 3) {
    const noteTex = createStickyNoteTexture();
    const note = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.85 })
    );
    note.rotation.x = -Math.PI / 2;
    note.rotation.z = 0.22;
    note.position.set(0.16, 0.761, 0.1);
    g.add(note);
  }

  let thermosGroup: THREE.Group | null = null;
  const steamParticles: THREE.Mesh[] = [];

  if (day >= 5) {
    thermosGroup = new THREE.Group();
    const flaskMat = new THREE.MeshStandardMaterial({ color: '#DE7F3C', metalness: 0.28, roughness: 0.3 });
    const lidMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.3 });
    const ceramicMat = new THREE.MeshStandardMaterial({ color: '#FFFDF9', roughness: 0.24 });

    // 保温桶主体（LatheGeometry 圆润瓶身）
    const flask = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.32, 20), flaskMat);
    flask.position.set(-0.13, 0.16, -0.05);
    flask.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.088, 0.07, 20), lidMat);
    cap.position.set(-0.13, 0.34, -0.05);
    thermosGroup.add(flask, cap);

    // 柔和白瓷粥碗（LatheGeometry 曲线碗）
    const bowlPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.075, 0.0),
      new THREE.Vector2(0.125, 0.055),
      new THREE.Vector2(0.135, 0.105),
      new THREE.Vector2(0.122, 0.105),
      new THREE.Vector2(0.068, 0.015),
    ];
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 24), ceramicMat);
    bowl.position.set(0.13, 0.0, -0.06);
    bowl.castShadow = true;
    const porridge = new THREE.Mesh(
      new THREE.CircleGeometry(0.118, 22),
      new THREE.MeshStandardMaterial({ color: '#F3C85A', roughness: 0.52 })
    );
    porridge.rotation.x = -Math.PI / 2;
    porridge.position.set(0.13, 0.088, -0.06);
    thermosGroup.add(bowl, porridge);

    // 3 缕柔和热气小云团
    for (let k = 0; k < 3; k++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.028, 10, 10),
        new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.42 })
      );
      puff.position.set(0.11 + (k - 1) * 0.035, 0.15 + k * 0.06, -0.06);
      puff.userData.phase = k * 2.1;
      thermosGroup.add(puff);
      steamParticles.push(puff);
    }

    thermosGroup.position.set(0, 0.758, 0);
    tagInteractive(thermosGroup, 'thermos');
    g.add(thermosGroup);
  }

  return { group: g, thermosGroup, steamParticles };
}

/** 7. 优雅便携沟通白板（Day 4-6） */
export function createSimsWhiteboard(shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const chrome = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.75, roughness: 0.25 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.4 });
  addContactShadow(g, shadowTex, 0.65, 0.55, 0, 0, 0.45);

  const standFoot = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.035, 0.42, 3, 0.012), chrome);
  standFoot.position.y = 0.025;
  const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.05, 10), chrome);
  poleL.position.set(-0.24, 0.55, 0);
  const poleR = poleL.clone();
  poleR.position.x = 0.24;
  g.add(standFoot, poleL, poleR);

  const boardBack = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.64, 0.045, 4, 0.018), frameMat);
  boardBack.position.y = 1.18;
  boardBack.castShadow = true;
  const boardFront = new THREE.Mesh(
    new THREE.PlaneGeometry(0.79, 0.57),
    new THREE.MeshStandardMaterial({ map: createWhiteboardTexture(), roughness: 0.32 })
  );
  boardFront.position.set(0, 1.18, 0.026);
  // 底部笔槽与白板笔
  const tray = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.025, 0.06, 2, 0.008), chrome);
  tray.position.set(0, 0.85, 0.04);
  const marker = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.14, 8),
    new THREE.MeshStandardMaterial({ color: '#1E876C', roughness: 0.4 })
  );
  marker.rotation.z = Math.PI / 2;
  marker.position.set(0.08, 0.87, 0.05);
  g.add(boardBack, boardFront, tray, marker);

  return g;
}

/** 8. 复古胡桃木戏曲收音机（Day 6+） */
export function createSimsOperaRadio(): THREE.Group {
  const g = new THREE.Group();
  const walnut = new THREE.MeshStandardMaterial({ color: '#8F5632', roughness: 0.46 });
  const creamCloth = new THREE.MeshStandardMaterial({ color: '#F3EAD8', roughness: 0.85 });
  const brass = new THREE.MeshStandardMaterial({ color: '#D7B270', metalness: 0.78, roughness: 0.28 });

  const body = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.28, 0.22, 4, 0.03), walnut);
  body.position.y = 0.14;
  body.castShadow = true;
  const grill = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.18, 0.02, 2, 0.008), creamCloth);
  grill.position.set(-0.08, 0.14, 0.106);
  const dial = new THREE.Mesh(
    new THREE.PlaneGeometry(0.15, 0.075),
    new THREE.MeshStandardMaterial({ color: '#FFF2B8', emissive: '#F5B841', emissiveIntensity: 0.72 })
  );
  dial.position.set(0.11, 0.17, 0.112);
  const knob1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.025, 14), brass);
  knob1.rotation.x = Math.PI / 2;
  knob1.position.set(0.08, 0.085, 0.115);
  const knob2 = knob1.clone();
  knob2.position.x = 0.15;
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.42, 8), brass);
  antenna.position.set(-0.16, 0.42, -0.06);
  antenna.rotation.z = 0.35;
  g.add(body, grill, dial, knob1, knob2, antenna);
  return g;
}

/** 9. 轻量化铝管康复助行器（Day 7） */
export function createSimsRehabWalker(shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const alu = new THREE.MeshStandardMaterial({ color: '#DCE3EC', metalness: 0.82, roughness: 0.22 });
  const gripMat = new THREE.MeshStandardMaterial({ color: '#1F8B70', roughness: 0.65 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85 });

  addContactShadow(g, shadowTex, 0.85, 0.72, 0, 0, 0.48);

  // 左右对称弧形铝管架（TubeGeometry）
  [-0.31, 0.31].forEach((xSide) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xSide, 0.04, 0.24),
      new THREE.Vector3(xSide, 0.88, 0.22),
      new THREE.Vector3(xSide, 0.90, -0.22),
      new THREE.Vector3(xSide, 0.04, -0.24),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.02, 10, false), alu);
    tube.castShadow = true;
    g.add(tube);

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.36, 12), gripMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(xSide, 0.90, 0);
    g.add(grip);

    [0.24, -0.24].forEach((zTip) => {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.05, 10), rubber);
      tip.position.set(xSide, 0.025, zTip);
      g.add(tip);
    });
  });

  // 前横连杆
  [0.52, 0.82].forEach((yBar) => {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.62, 10), alu);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, yBar, -0.23);
    g.add(bar);
  });

  return g;
}

/** 10. Sims 4 柔和风格陶瓷盆栽与花卉（告别圆锥体树叶） */
export function createSimsPottedPlant(
  variant: 'tall' | 'orchid' | 'mini',
  shadowTex?: THREE.Texture
): THREE.Group {
  const g = new THREE.Group();
  const potMat = new THREE.MeshStandardMaterial({
    color: variant === 'orchid' ? '#FBF9F5' : '#EFEBE4',
    roughness: 0.32,
  });
  const soilMat = new THREE.MeshStandardMaterial({ color: '#5A4638', roughness: 0.95 });
  const leafDark = new THREE.MeshStandardMaterial({ color: '#4F8F63', roughness: 0.58 });
  const leafLight = new THREE.MeshStandardMaterial({ color: '#6FB080', roughness: 0.55 });

  const potScale = variant === 'tall' ? 1.35 : variant === 'orchid' ? 0.92 : 0.72;
  if (shadowTex && variant === 'tall') {
    addContactShadow(g, shadowTex, 0.72, 0.72, 0, 0, 0.45);
  }

  // 圆润曲线陶瓷花盆（LatheGeometry）
  const potPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11 * potScale, 0.0),
    new THREE.Vector2(0.16 * potScale, 0.14 * potScale),
    new THREE.Vector2(0.15 * potScale, 0.28 * potScale),
    new THREE.Vector2(0.13 * potScale, 0.28 * potScale),
    new THREE.Vector2(0.12 * potScale, 0.22 * potScale),
  ];
  const pot = new THREE.Mesh(new THREE.LatheGeometry(potPts, 20), potMat);
  pot.castShadow = true;
  pot.receiveShadow = true;
  g.add(pot);

  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.128 * potScale, 16), soilMat);
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 0.23 * potScale;
  g.add(soil);

  // 优雅曲面阔叶（压扁的椭圆球体叶片 + 柔和弧茎）
  const leafCount = variant === 'tall' ? 11 : variant === 'orchid' ? 5 : 7;
  for (let i = 0; i < leafCount; i++) {
    const a = (i / leafCount) * Math.PI * 2 + (i % 2) * 0.2;
    const h = variant === 'tall' ? 0.45 + (i % 4) * 0.16 : 0.22 + (i % 3) * 0.08;
    const spread = variant === 'tall' ? 0.18 + (i % 3) * 0.08 : 0.11;

    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.22 * potScale, 0),
      new THREE.Vector3(Math.cos(a) * spread * 0.55, 0.22 * potScale + h * 0.6, Math.sin(a) * spread * 0.55),
      new THREE.Vector3(Math.cos(a) * spread, 0.22 * potScale + h, Math.sin(a) * spread),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 8, 0.009, 6, false), leafDark));

    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(variant === 'tall' ? 0.13 : 0.075, 12, 10),
      i % 2 === 0 ? leafLight : leafDark
    );
    leaf.scale.set(1.25, 0.18, 0.72);
    leaf.position.set(Math.cos(a) * (spread + 0.04), 0.22 * potScale + h, Math.sin(a) * (spread + 0.04));
    leaf.rotation.y = -a;
    leaf.rotation.z = -0.35;
    leaf.castShadow = true;
    g.add(leaf);
  }

  if (variant === 'orchid') {
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.22, 0),
      new THREE.Vector3(-0.04, 0.52, 0.02),
      new THREE.Vector3(0.05, 0.72, 0.04),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 12, 0.008, 6, false), leafDark));

    const petalMat = new THREE.MeshStandardMaterial({ color: '#F6D1DF', roughness: 0.42 });
    const coreMat = new THREE.MeshStandardMaterial({ color: '#E285A8', roughness: 0.4 });
    [0.52, 0.62, 0.71].forEach((fy, idx) => {
      const fx = -0.02 + idx * 0.032;
      const fl = new THREE.Group();
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        const pet = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), petalMat);
        pet.scale.set(1.1, 0.85, 0.25);
        pet.position.set(Math.cos(pa) * 0.028, Math.sin(pa) * 0.028, 0);
        fl.add(pet);
      }
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), coreMat);
      fl.add(center);
      fl.position.set(fx, fy, 0.045);
      g.add(fl);
    });
  }

  return g;
}

/** 11. 模拟人生 4 双层玻璃折射 Plumbob 情绪水晶 */
export function createSimsPlumbob(hexColor: string): THREE.Group {
  const g = new THREE.Group();
  const outerMat = new THREE.MeshPhysicalMaterial({
    color: hexColor,
    emissive: hexColor,
    emissiveIntensity: 0.36,
    roughness: 0.08,
    metalness: 0.08,
    transmission: 0.45,
    thickness: 0.4,
    transparent: true,
    opacity: 0.92,
    flatShading: true,
    clearcoat: 1.0,
  });
  const topCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 6), outerMat);
  topCone.position.y = 0.14;
  const botCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 6), outerMat);
  botCone.rotation.x = Math.PI;
  botCone.position.y = -0.14;

  // 内层柔光晶体核
  const innerMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.45 });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), innerMat);

  g.add(topCone, botCone, core);
  return g;
}

/** 12. 高精 Sims 4 Alpha CC 人物立体呈现组件（无缝融入 3D 空间 + 地面柔和投影） */
export function createSimsCharacterStandee(opts: {
  tex: THREE.Texture;
  height: number;
  shadowTex: THREE.Texture;
  flipX?: boolean;
}): { group: THREE.Group; billboard: THREE.Mesh } {
  const { tex, height, shadowTex, flipX = false } = opts;
  const g = new THREE.Group();

  const img = tex.image as HTMLImageElement | undefined;
  const aspect = img && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0.33;
  const width = height * aspect;

  // 柔和地面 Contact Shadow（贴合鞋底，稳稳落地！）
  addContactShadow(g, shadowTex, Math.max(0.56, width * 1.15), Math.max(0.42, width * 0.78), 0, 0, 0.65);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.14,
    side: THREE.DoubleSide,
  });

  const billboard = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  if (flipX) {
    billboard.scale.x = -1;
  }
  billboard.position.y = height / 2 - 0.015;
  billboard.renderOrder = 3;
  g.add(billboard);

  return { group: g, billboard };
}
