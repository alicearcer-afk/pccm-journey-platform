import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { addContactShadow, createSimsPottedPlant } from './sims3dProps';

/**
 * Sims 4 Alpha CC 级别高密度医疗专业器械与温馨生活微杂物库
 * 涵盖：
 * 1. 床旁移动餐饮阅读桌（玻璃水壶+吸管水杯+果盘红苹果蜜橘+老花镜+翻开的健康手册）
 * 2. 编织床边防滑垫 + 成对软绒住院拖鞋（极强生活叙事感）
 * 3. 前墙北欧竖纹橡木低矮护理边柜（花瓶郁金香+桌面相框+香薰加湿器+精装书+编织收纳筐）
 * 4. 挂壁原木衣帽钩（挂帆布托特包 + 软糯针织围巾）
 * 5. 高精度三甲医院床头设备带（双色木纹面板+氧气流量计湿化瓶+负压吸引表+彩色气体接口+呼叫拉绳）
 * 6. 壁挂血压计与盘绕气囊袖带 + 悬挂式多关节医疗检查灯臂
 * 7. 嵌入式不锈钢医用洗手池护理台（感应龙头+洗手液+擦手纸箱+护理笔记本电脑+盘绕听诊器+防滑蓝地垫）
 * 8. 吊挂垂蔓常春藤搁板 + 走廊人文关怀布告栏 + 走廊护墙灯与欢迎台
 * 9. 窗外体积感斜射晨光束（Soft Volumetric Sunbeam）
 */

export interface Sims3DClutterTextures {
  runnerRugTex: THREE.Texture;
  healingPosterTex: THREE.Texture;
  bulletinBoardTex: THREE.Texture;
  flutedOakTex: THREE.Texture;
  kiteTex: THREE.Texture;
  shadowTex: THREE.Texture;
}

/** 1. 精致床旁 C 型移动护理餐桌（玻璃水壶、水杯、果盘、老花镜、翻开的宣教手册） */
export function createSimsOverbedTable(shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const chrome = new THREE.MeshStandardMaterial({ color: '#D8E1EB', metalness: 0.78, roughness: 0.22 });
  const warmOak = new THREE.MeshStandardMaterial({ color: '#DFC5A4', roughness: 0.48 });
  const whiteTrim = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.36 });

  addContactShadow(g, shadowTex, 0.86, 0.56, 0, 0, 0.52);

  // H/C 型底座与万向小轮
  const baseSpine = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.04, 0.42, 2, 0.012), chrome);
  baseSpine.position.set(-0.28, 0.05, 0);
  const footF = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.036, 0.05, 2, 0.012), chrome);
  footF.position.set(0.02, 0.05, 0.19);
  const footB = footF.clone();
  footB.position.z = -0.19;
  g.add(baseSpine, footF, footB);

  [
    [-0.28, -0.19],
    [-0.28, 0.19],
    [0.31, -0.19],
    [0.31, 0.19],
  ].forEach(([wx, wz]) => {
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.02, 10),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 })
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.022, wz);
    g.add(wheel);
  });

  // 升降立柱
  const col = new THREE.Mesh(new RoundedBoxGeometry(0.068, 0.84, 0.068, 3, 0.016), whiteTrim);
  col.position.set(-0.28, 0.48, 0);
  col.castShadow = true;
  g.add(col);

  // 圆润防溢边桌面
  const tableTop = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.034, 0.44, 4, 0.014), warmOak);
  tableTop.position.set(0.04, 0.91, 0);
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  g.add(tableTop);

  // 桌面微接触阴影辅助（让水壶、果盘、书本稳稳贴合桌面，绝不浮空！）
  const addTableShadow = (w: number, d: number, x: number, z: number, op = 0.42) => {
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: op, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(x, 0.9285, z);
    g.add(sh);
  };

  // 透明玻璃凉水壶 + 紧嵌软木塞 + 带吸管水杯（降透明穿插，稳固贴桌）
  const carafeGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#DDF2FD',
    roughness: 0.1,
    metalness: 0.06,
    transparent: true,
    opacity: 0.56,
    clearcoat: 1.0,
  });
  addTableShadow(0.15, 0.15, -0.19, -0.08, 0.46);
  const carafePts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.058, 0),
    new THREE.Vector2(0.062, 0.075),
    new THREE.Vector2(0.032, 0.145),
    new THREE.Vector2(0.038, 0.175),
  ];
  const carafe = new THREE.Mesh(new THREE.LatheGeometry(carafePts, 22), carafeGlassMat);
  carafe.position.set(-0.19, 0.927, -0.08);
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.054, 0.082, 16),
    new THREE.MeshStandardMaterial({ color: '#A5DDF7', transparent: true, opacity: 0.58, roughness: 0.15 })
  );
  water.position.set(-0.19, 0.97, -0.08);
  const cork = new THREE.Mesh(
    new THREE.SphereGeometry(0.029, 14, 12),
    new THREE.MeshStandardMaterial({ color: '#C6996A', roughness: 0.85 })
  );
  cork.position.set(-0.19, 1.096, -0.08);

  addTableShadow(0.095, 0.095, -0.07, -0.02, 0.4);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.029, 0.092, 16), carafeGlassMat);
  cup.position.set(-0.07, 0.973, -0.02);
  const straw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.135, 6),
    new THREE.MeshStandardMaterial({ color: '#38BDF8', roughness: 0.4 })
  );
  straw.position.set(-0.065, 1.005, -0.02);
  straw.rotation.z = -0.2;
  g.add(carafe, water, cork, cup, straw);

  // 陶瓷浅果盘（带实底圈足与桌面柔和接触阴影，果子稳稳坐落盘底不浮空！）
  addTableShadow(0.24, 0.24, 0.14, -0.06, 0.52);
  const bowlPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.078, 0),
    new THREE.Vector2(0.084, 0.009),
    new THREE.Vector2(0.118, 0.036),
    new THREE.Vector2(0.122, 0.052),
    new THREE.Vector2(0.112, 0.052),
    new THREE.Vector2(0.072, 0.011),
    new THREE.Vector2(0, 0.011),
  ];
  const fruitBowl = new THREE.Mesh(
    new THREE.LatheGeometry(bowlPts, 26),
    new THREE.MeshStandardMaterial({ color: '#F6F3EC', roughness: 0.26 })
  );
  fruitBowl.position.set(0.14, 0.927, -0.06);
  fruitBowl.castShadow = true;
  fruitBowl.receiveShadow = true;

  const stemMat = new THREE.MeshStandardMaterial({ color: '#6E4A2B', roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#4E8F5B', roughness: 0.55 });

  // 红苹果（半径 0.036，稳坐盘底 y = 0.938 + 0.033 = 0.971，配果蒂与绿叶）
  const apple1 = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 16, 14),
    new THREE.MeshStandardMaterial({ color: '#D9534F', roughness: 0.3 })
  );
  apple1.scale.set(1, 0.92, 1);
  apple1.position.set(0.112, 0.967, -0.055);
  apple1.castShadow = true;
  const appleStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.003, 0.016, 6), stemMat);
  appleStem.position.set(0.112, 1.004, -0.055);
  const appleLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), leafMat);
  appleLeaf.scale.set(1.4, 0.25, 0.7);
  appleLeaf.position.set(0.122, 1.005, -0.055);
  appleLeaf.rotation.z = 0.35;

  // 蜜橘（微扁，稳坐盘底）
  const apple2 = new THREE.Mesh(
    new THREE.SphereGeometry(0.033, 16, 14),
    new THREE.MeshStandardMaterial({ color: '#E88B44', roughness: 0.44 })
  );
  apple2.scale.set(1.06, 0.84, 1.06);
  apple2.position.set(0.175, 0.963, -0.048);
  apple2.castShadow = true;

  // 青苹果（稳坐盘底后侧）
  const apple3 = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 16, 14),
    new THREE.MeshStandardMaterial({ color: '#8BBF5B', roughness: 0.34 })
  );
  apple3.scale.set(1, 0.92, 1);
  apple3.position.set(0.145, 0.964, -0.1);
  apple3.castShadow = true;
  g.add(fruitBowl, apple1, appleStem, appleLeaf, apple2, apple3);

  // 翻开的康复宣教小册子（整体打组旋转，左右页与中缝精准对齐）
  addTableShadow(0.28, 0.2, 0.12, 0.11, 0.36);
  const bookGroup = new THREE.Group();
  const bookCover = new THREE.Mesh(
    new RoundedBoxGeometry(0.24, 0.008, 0.16, 2, 0.003),
    new THREE.MeshStandardMaterial({ color: '#5D87B0', roughness: 0.62 })
  );
  bookCover.position.y = 0.004;
  const pageMat = new THREE.MeshStandardMaterial({ color: '#FFFDF7', roughness: 0.85 });
  const pageL = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.011, 0.148, 2, 0.003), pageMat);
  pageL.position.set(-0.056, 0.011, 0);
  pageL.rotation.z = 0.035;
  const pageR = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.011, 0.148, 2, 0.003), pageMat);
  pageR.position.set(0.056, 0.011, 0);
  pageR.rotation.z = -0.035;
  const spineCrease = new THREE.Mesh(
    new THREE.BoxGeometry(0.006, 0.012, 0.146),
    new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.8 })
  );
  spineCrease.position.set(0, 0.011, 0);
  bookGroup.add(bookCover, pageL, pageR, spineCrease);
  bookGroup.position.set(0.12, 0.927, 0.11);
  bookGroup.rotation.y = -0.18;
  g.add(bookGroup);

  // 完整金丝折叠老花镜（镜框 + 鼻梁横杆 + 双侧折叠镜腿）
  const glassesGroup = new THREE.Group();
  const goldFrame = new THREE.MeshStandardMaterial({ color: '#C8A46E', metalness: 0.82, roughness: 0.24 });
  [-0.024, 0.024].forEach((gx) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0028, 8, 18), goldFrame);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(gx, 0.004, 0);
    glassesGroup.add(rim);
  });
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.014, 8), goldFrame);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, 0.005, -0.003);
  [-0.042, 0.042].forEach((tx, idx) => {
    const temple = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.072, 8), goldFrame);
    temple.rotation.z = Math.PI / 2;
    temple.rotation.y = idx === 0 ? -0.18 : 0.18;
    temple.position.set(idx === 0 ? -0.008 : 0.008, 0.005, idx === 0 ? 0.016 : 0.022);
    glassesGroup.add(temple);
  });
  glassesGroup.add(bridge);
  glassesGroup.position.set(-0.12, 0.928, 0.12);
  glassesGroup.rotation.y = 0.28;
  g.add(glassesGroup);

  return g;
}

/** 2. 编织床边防滑垫 + 成对居家软绒住院拖鞋（极具生活叙事感！） */
export function createSimsBedsideRugAndSlippers(runnerTex: THREE.Texture, shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();

  const rug = new THREE.Mesh(
    new RoundedBoxGeometry(0.76, 0.018, 1.62, 3, 0.008),
    new THREE.MeshStandardMaterial({
      map: runnerTex,
      bumpMap: runnerTex,
      bumpScale: 0.012,
      roughness: 0.94,
    })
  );
  rug.position.y = 0.01;
  rug.receiveShadow = true;
  rug.userData.isWalkableFloor = true;
  g.add(rug);

  // 成对微斜摆放的软绒蓝灰棉拖鞋
  const buildSlipper = (x: number, z: number, rotY: number) => {
    const sg = new THREE.Group();
    addContactShadow(sg, shadowTex, 0.18, 0.34, 0, 0, 0.38);
    const sole = new THREE.Mesh(
      new RoundedBoxGeometry(0.105, 0.022, 0.26, 4, 0.01),
      new THREE.MeshStandardMaterial({ color: '#E8E3DA', roughness: 0.85 })
    );
    sole.position.y = 0.02;
    const strap = new THREE.Mesh(
      new RoundedBoxGeometry(0.11, 0.052, 0.12, 4, 0.024),
      new THREE.MeshStandardMaterial({ color: '#82A8C9', roughness: 0.9 })
    );
    strap.position.set(0, 0.044, 0.025);
    strap.castShadow = true;
    sg.add(sole, strap);
    sg.position.set(x, 0.012, z);
    sg.rotation.y = rotY;
    return sg;
  };

  g.add(buildSlipper(-0.18, -0.32, 0.24));
  g.add(buildSlipper(-0.04, -0.36, 0.12));

  return g;
}

/** 3. 前墙北欧竖纹橡木低矮护理边柜（花瓶郁金香+相框+暖光加湿器+精装书+编织筐） */
export function createSimsWardCredenza(opts: {
  flutedOakTex: THREE.Texture;
  kiteTex: THREE.Texture;
  shadowTex: THREE.Texture;
}): THREE.Group {
  const { flutedOakTex, kiteTex, shadowTex } = opts;
  const g = new THREE.Group();

  const whiteBody = new THREE.MeshStandardMaterial({ color: '#FAF9F6', roughness: 0.42 });
  const warmOak = new THREE.MeshStandardMaterial({ color: '#D8B992', roughness: 0.52 });
  const flutedMat = new THREE.MeshStandardMaterial({
    map: flutedOakTex,
    bumpMap: flutedOakTex,
    bumpScale: 0.02,
    roughness: 0.52,
  });
  const brass = new THREE.MeshStandardMaterial({ color: '#CEAC7E', metalness: 0.78, roughness: 0.26 });

  addContactShadow(g, shadowTex, 1.18, 0.52, 0, 0, 0.58);

  // 4 只斜锥北欧实木柜脚
  [
    [-0.42, -0.12],
    [0.42, -0.12],
    [-0.42, 0.12],
    [0.42, 0.12],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.015, 0.14, 10), warmOak);
    leg.position.set(lx, 0.07, lz);
    g.add(leg);
  });

  // 柜体框架 + 橡木顶板
  const cabinet = new THREE.Mesh(new RoundedBoxGeometry(0.98, 0.52, 0.34, 4, 0.022), whiteBody);
  cabinet.position.y = 0.4;
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  const topSlab = new THREE.Mesh(new RoundedBoxGeometry(1.02, 0.036, 0.38, 3, 0.014), warmOak);
  topSlab.position.y = 0.678;
  topSlab.castShadow = true;
  topSlab.receiveShadow = true;
  g.add(cabinet, topSlab);

  // 左侧两扇长虹竖纹橡木门板（面向 -Z 房间内部）
  [-0.31, -0.02].forEach((dx) => {
    const door = new THREE.Mesh(new RoundedBoxGeometry(0.27, 0.45, 0.022, 2, 0.008), flutedMat);
    door.position.set(dx, 0.4, -0.172);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), brass);
    knob.position.set(dx + (dx < -0.15 ? 0.095 : -0.095), 0.44, -0.19);
    g.add(door, knob);
  });

  // 右侧开放式格口 + 编织收纳筐 + 叠放精装书
  const cubbyBack = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.44),
    new THREE.MeshStandardMaterial({ color: '#E8E1D6', roughness: 0.85 })
  );
  cubbyBack.rotation.y = Math.PI;
  cubbyBack.position.set(0.3, 0.4, -0.168);
  const midShelf = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.022, 0.3, 2, 0.006), warmOak);
  midShelf.position.set(0.3, 0.41, -0.01);
  const basket = new THREE.Mesh(
    new RoundedBoxGeometry(0.26, 0.16, 0.25, 3, 0.022),
    new THREE.MeshStandardMaterial({ color: '#D4B690', roughness: 0.9 })
  );
  basket.position.set(0.3, 0.26, -0.02);
  g.add(cubbyBack, midShelf, basket);

  // 台面陈设 1：陶瓷花瓶 + 鲜嫩暖黄与奶油白郁金香花束
  const vasePts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.055, 0),
    new THREE.Vector2(0.075, 0.08),
    new THREE.Vector2(0.058, 0.16),
    new THREE.Vector2(0.042, 0.21),
    new THREE.Vector2(0.048, 0.23),
  ];
  const vase = new THREE.Mesh(
    new THREE.LatheGeometry(vasePts, 20),
    new THREE.MeshStandardMaterial({ color: '#F6F3EC', roughness: 0.28 })
  );
  vase.position.set(-0.34, 0.696, -0.02);
  vase.castShadow = true;
  g.add(vase);

  const stemMat = new THREE.MeshStandardMaterial({ color: '#4E8B60', roughness: 0.6 });
  const tulipColors = ['#F5C45E', '#FFF6E3', '#F29A7E', '#F8D47C', '#FAF3E6'];
  tulipColors.forEach((col, i) => {
    const ang = (i / tulipColors.length) * Math.PI * 2 + 0.3;
    const spread = 0.055 + (i % 2) * 0.025;
    const h = 0.32 + (i % 3) * 0.035;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.88, -0.02),
      new THREE.Vector3(-0.34 + Math.cos(ang) * spread * 0.6, 0.7 + h * 0.65, -0.02 + Math.sin(ang) * spread * 0.6),
      new THREE.Vector3(-0.34 + Math.cos(ang) * spread, 0.7 + h, -0.02 + Math.sin(ang) * spread),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.006, 6, false), stemMat));

    const bloom = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 12, 10),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 })
    );
    bloom.scale.set(0.85, 1.32, 0.85);
    bloom.position.set(-0.34 + Math.cos(ang) * spread, 0.715 + h, -0.02 + Math.sin(ang) * spread);
    bloom.castShadow = true;
    g.add(bloom);
  });

  // 台面陈设 2：温馨桌面实木相框（斜摆面向病床）
  const deskFrame = new THREE.Group();
  const fBorder = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.21, 0.02, 2, 0.006), warmOak);
  const fPhoto = new THREE.Mesh(
    new THREE.PlaneGeometry(0.13, 0.175),
    new THREE.MeshStandardMaterial({ map: kiteTex, roughness: 0.55 })
  );
  fPhoto.rotation.y = Math.PI;
  fPhoto.position.z = -0.011;
  deskFrame.add(fBorder, fPhoto);
  deskFrame.position.set(-0.04, 0.80, 0.02);
  deskFrame.rotation.set(0.12, 0.24, 0);
  g.add(deskFrame);

  // 台面陈设 3：暖光桌面微雾加湿器（白瓷穹顶 + 柔光环）
  const diffBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.074, 0.11, 20),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.26 })
  );
  diffBase.position.set(0.32, 0.752, -0.02);
  diffBase.castShadow = true;
  const diffRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.006, 8, 22),
    new THREE.MeshStandardMaterial({ color: '#FFE099', emissive: '#FFCC66', emissiveIntensity: 1.1 })
  );
  diffRing.rotation.x = Math.PI / 2;
  diffRing.position.set(0.32, 0.72, -0.02);
  const diffCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.068, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#FFFDF9', roughness: 0.28 })
  );
  diffCap.position.set(0.32, 0.805, -0.02);
  g.add(diffBase, diffRing, diffCap);

  // 台面陈设 4：两本错落平放的温馨书册
  const b1 = new THREE.Mesh(
    new RoundedBoxGeometry(0.22, 0.026, 0.16, 2, 0.006),
    new THREE.MeshStandardMaterial({ color: '#7FA89B', roughness: 0.72 })
  );
  b1.position.set(0.14, 0.709, -0.05);
  b1.rotation.y = 0.08;
  const b2 = new THREE.Mesh(
    new RoundedBoxGeometry(0.2, 0.022, 0.145, 2, 0.006),
    new THREE.MeshStandardMaterial({ color: '#E8D9C5', roughness: 0.75 })
  );
  b2.position.set(0.145, 0.733, -0.048);
  b2.rotation.y = -0.06;
  g.add(b1, b2);

  return g;
}

/** 4. 原木挂壁衣帽钩 + 帆布陪护托特包 + 软糯针织围巾 */
export function createSimsWallCoatRack(): THREE.Group {
  const g = new THREE.Group();
  const oak = new THREE.MeshStandardMaterial({ color: '#D4B38B', roughness: 0.52 });
  const bar = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.075, 0.028, 2, 0.008), oak);
  g.add(bar);

  [-0.14, 0, 0.14].forEach((px) => {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.065, 10), oak);
    peg.rotation.x = Math.PI / 2;
    peg.position.set(px, 0, -0.04);
    g.add(peg);
  });

  // 挂在左侧木钩上的米白帆布手提袋
  const tote = new THREE.Mesh(
    new RoundedBoxGeometry(0.22, 0.28, 0.06, 4, 0.022),
    new THREE.MeshStandardMaterial({ color: '#F2EAE0', roughness: 0.88 })
  );
  tote.position.set(-0.14, -0.24, -0.06);
  tote.rotation.z = 0.06;
  tote.castShadow = true;
  const strapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.2, -0.11, -0.055),
    new THREE.Vector3(-0.14, 0.01, -0.05),
    new THREE.Vector3(-0.08, -0.11, -0.055),
  ]);
  const toteStrap = new THREE.Mesh(
    new THREE.TubeGeometry(strapCurve, 12, 0.008, 6, false),
    new THREE.MeshStandardMaterial({ color: '#C7A984', roughness: 0.85 })
  );

  // 挂在右侧木钩上的温柔鼠尾草绿针织围巾
  const scarf = new THREE.Mesh(
    new RoundedBoxGeometry(0.09, 0.44, 0.045, 4, 0.02),
    new THREE.MeshStandardMaterial({ color: '#9ABAA9', roughness: 0.92 })
  );
  scarf.position.set(0.14, -0.23, -0.055);
  scarf.rotation.z = -0.04;
  scarf.castShadow = true;

  g.add(tote, toteStrap, scarf);
  return g;
}

/** 5. 现代三甲医院高精度床头医疗设备带（双色橡木+乳白铝型材 + 氧气湿化流量计 + 负压吸引瓶 + 上下洗墙暖光灯带） */
export function createSimsMedicalHeadwall(isEvening: boolean): THREE.Group {
  const g = new THREE.Group();
  const panelWhite = new THREE.MeshStandardMaterial({ color: '#F3F6FA', roughness: 0.36, metalness: 0.08 });
  const warmOak = new THREE.MeshStandardMaterial({ color: '#D8BA94', roughness: 0.52 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.8, roughness: 0.22 });

  // 宽幅流线型双层医疗设备带本体
  const mainBody = new THREE.Mesh(new RoundedBoxGeometry(2.38, 0.32, 0.13, 4, 0.03), panelWhite);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  const oakBand = new THREE.Mesh(new RoundedBoxGeometry(2.34, 0.1, 0.142, 3, 0.02), warmOak);
  oakBand.position.y = 0.07;

  // 顶部与底部柔和间接床头灯带
  const lampGlow = new THREE.MeshStandardMaterial({
    color: '#FFFDF5',
    emissive: '#FFE6A8',
    emissiveIntensity: isEvening ? 1.55 : 0.72,
  });
  const topLight = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.04, 0.08, 2, 0.012), lampGlow);
  topLight.position.set(0.05, 0.17, 0.03);
  const botLight = new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.028, 0.06, 2, 0.01), lampGlow);
  botLight.position.set(0.05, -0.165, 0.03);
  g.add(mainBody, oakBand, topLight, botLight);

  // 彩色医用气体接口（氧气绿 / 吸引黄 / 压缩空气蓝）+ 电源插座
  ['#22C55E', '#F59E0B', '#38BDF8'].forEach((col, i) => {
    const port = new THREE.Mesh(
      new RoundedBoxGeometry(0.085, 0.085, 0.032, 2, 0.01),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.38 })
    );
    port.position.set(-0.92 + i * 0.15, -0.05, 0.072);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.022, 12), chrome);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-0.92 + i * 0.15, -0.05, 0.088);
    g.add(port, ring);
  });

  // 透明壁挂氧气湿化瓶 + 绿色浮标流量计（极高医疗还原度！）
  const flowTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.16, 12),
    new THREE.MeshPhysicalMaterial({ color: '#E0F7FA', transmission: 0.6, transparent: true, opacity: 0.85, roughness: 0.15 })
  );
  flowTube.position.set(-0.92, -0.15, 0.13);
  const flowKnob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.025, 12),
    new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.4 })
  );
  flowKnob.rotation.z = Math.PI / 2;
  flowKnob.position.set(-0.885, -0.19, 0.13);
  const humidJar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.04, 0.13, 16),
    new THREE.MeshPhysicalMaterial({ color: '#CBEBFA', transmission: 0.65, transparent: true, opacity: 0.82, roughness: 0.14 })
  );
  humidJar.position.set(-0.92, -0.29, 0.13);
  g.add(flowTube, flowKnob, humidJar);

  // 右侧壁挂红色护士呼叫器按钮面板 + 卷曲螺旋电话线
  const callPanel = new THREE.Mesh(
    new RoundedBoxGeometry(0.14, 0.1, 0.025, 2, 0.008),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.35 })
  );
  callPanel.position.set(0.86, -0.05, 0.072);
  const callBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.018, 16),
    new THREE.MeshStandardMaterial({ color: '#EF4444', emissive: '#EF4444', emissiveIntensity: 0.35 })
  );
  callBtn.rotation.x = Math.PI / 2;
  callBtn.position.set(0.86, -0.05, 0.086);
  g.add(callPanel, callBtn);

  // 挂壁血压计表盘与网篮（位于设备带左侧上方，参考图 6f48ce4f）
  const bpDial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.082, 0.036, 20),
    new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.35 })
  );
  bpDial.rotation.x = Math.PI / 2;
  bpDial.position.set(-1.02, 0.34, 0.04);
  const bpFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.068, 20),
    new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.4 })
  );
  bpFace.position.set(-1.02, 0.34, 0.06);
  const cuffBasket = new THREE.Mesh(
    new RoundedBoxGeometry(0.16, 0.12, 0.1, 3, 0.016),
    new THREE.MeshStandardMaterial({ color: '#3B6E9C', roughness: 0.78 })
  );
  cuffBasket.position.set(-1.02, 0.18, 0.1);
  g.add(bpDial, bpFace, cuffBasket);

  return g;
}

/** 6. 悬挂式多关节现代医疗无影检查灯臂（参考 Sims 4 图 a6355d82，高位优雅收折不挡视线） */
export function createSimsCeilingExamLamp(isEvening: boolean): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#F6F8FA', roughness: 0.32, metalness: 0.12 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.82, roughness: 0.2 });

  const mountHub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.1, 20), whiteMat);
  mountHub.position.y = -0.05;
  const downStem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 14), chrome);
  downStem.position.y = -0.28;

  const arm1 = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.045, 0.045, 3, 0.014), whiteMat);
  arm1.position.set(0.32, -0.52, 0.12);
  arm1.rotation.set(0.08, -0.32, -0.14);

  const joint = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 12), chrome);
  joint.position.set(0.64, -0.58, 0.24);

  const lampHead = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.07, 26), whiteMat);
  lampHead.position.set(0.76, -0.74, 0.28);
  lampHead.rotation.set(0.22, 0, 0.18);
  const lampLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 24),
    new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#FFF5DB',
      emissiveIntensity: isEvening ? 1.15 : 0.72,
    })
  );
  lampLens.rotation.x = Math.PI / 2;
  lampLens.position.set(0.76, -0.778, 0.28);
  lampLens.rotation.y = 0;

  // 中心无菌绿色调节把手
  const centerGrip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.018, 0.085, 10),
    new THREE.MeshStandardMaterial({ color: '#1E876C', roughness: 0.4 })
  );
  centerGrip.position.set(0.76, -0.82, 0.28);

  g.add(mountHub, downStem, arm1, joint, lampHead, lampLens, centerGrip);
  return g;
}

/** 7. 护理台微杂物套件（不锈钢洗手盆感应龙头 + 护理工作站笔记本电脑 + 盘绕听诊器 + 蓝白防滑垫） */
export function createSimsNurseCounterClutter(shadowTex: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#D8E2EC', metalness: 0.82, roughness: 0.2 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.38, metalness: 0.4 });

  // 嵌入式不锈钢医用洗手盆 + 天鹅颈感应水龙头（置于台面后段 z = -0.52）
  const sinkRim = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.025, 0.52, 3, 0.01), steel);
  sinkRim.position.set(0.02, 0.885, -0.55);
  const sinkBasin = new THREE.Mesh(
    new RoundedBoxGeometry(0.34, 0.015, 0.44, 2, 0.006),
    new THREE.MeshStandardMaterial({ color: '#9FB1C2', metalness: 0.72, roughness: 0.28 })
  );
  sinkBasin.position.set(0.02, 0.892, -0.55);

  const faucetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18, 0.89, -0.55),
    new THREE.Vector3(-0.18, 1.14, -0.55),
    new THREE.Vector3(-0.08, 1.19, -0.55),
    new THREE.Vector3(-0.02, 1.11, -0.55),
  ]);
  const faucet = new THREE.Mesh(new THREE.TubeGeometry(faucetCurve, 18, 0.011, 8, false), steel);

  // 洗手液泵瓶 + 白色擦手纸盒
  const soapBottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.04, 0.12, 14),
    new THREE.MeshStandardMaterial({ color: '#A5E3D2', roughness: 0.25 })
  );
  soapBottle.position.set(-0.18, 0.945, -0.26);
  const soapNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.04, 8), steel);
  soapNozzle.position.set(-0.18, 1.02, -0.26);

  // 护理工作台开放式银白笔记本电脑（置于台面中段 z = 0.08，模拟 Sims 4 诊室电脑！）
  const laptop = new THREE.Group();
  const lapBase = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.014, 0.34, 2, 0.005), steel);
  const lapScreen = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.22, 0.012, 2, 0.005), steel);
  lapScreen.rotation.y = Math.PI / 2;
  lapScreen.rotation.z = -0.22;
  lapScreen.position.set(-0.12, 0.11, 0);
  const lapGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.19),
    new THREE.MeshBasicMaterial({ color: '#DCEFFB' })
  );
  lapGlow.rotation.y = Math.PI / 2;
  lapGlow.rotation.z = -0.22;
  lapGlow.position.set(-0.112, 0.11, 0);
  laptop.add(lapBase, lapScreen, lapGlow);
  laptop.position.set(0.05, 0.892, 0.12);
  laptop.rotation.y = -0.18;

  // 台面上盘绕的医用听诊器 + 病历夹
  const stethRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.07, 0.008, 8, 22),
    new THREE.MeshStandardMaterial({ color: '#244A6E', roughness: 0.55 })
  );
  stethRing.rotation.x = Math.PI / 2;
  stethRing.position.set(0.14, 0.892, 0.55);
  const chestPiece = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 14), darkMetal);
  chestPiece.position.set(0.2, 0.894, 0.52);

  // 药柜前地面蓝白条纹防滑护理地垫（参考 Sims 4 图 a6355d82）
  const floorMat = new THREE.Mesh(
    new RoundedBoxGeometry(0.56, 0.014, 1.05, 3, 0.006),
    new THREE.MeshStandardMaterial({ color: '#9FC5DF', roughness: 0.9 })
  );
  floorMat.position.set(0.72, 0.008, -0.35);
  floorMat.receiveShadow = true;
  floorMat.userData.isWalkableFloor = true;
  addContactShadow(g, shadowTex, 0.62, 1.12, 0.72, -0.35, 0.25);

  g.add(sinkRim, sinkBasin, faucet, soapBottle, soapNozzle, laptop, stethRing, chestPiece, floorMat);
  return g;
}

/** 8. 垂吊常春藤橡木壁挂搁板（位于沙发上方一侧，参考图 64e173dd & 316d0788） */
export function createSimsTrailingIvyShelf(): THREE.Group {
  const g = new THREE.Group();
  const oak = new THREE.MeshStandardMaterial({ color: '#D6B792', roughness: 0.52 });
  const shelf = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.036, 0.18, 3, 0.01), oak);
  shelf.castShadow = true;
  g.add(shelf);

  // 白瓷花盆 + 5 条自然垂坠的常春藤绿叶藤蔓
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.056, 0.11, 16),
    new THREE.MeshStandardMaterial({ color: '#FAF8F4', roughness: 0.3 })
  );
  pot.position.set(-0.16, 0.072, -0.01);
  g.add(pot);

  const leafMat1 = new THREE.MeshStandardMaterial({ color: '#569A6B', roughness: 0.55 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: '#78B888', roughness: 0.55 });

  for (let v = 0; v < 5; v++) {
    const vx = -0.22 + v * 0.032;
    const len = 0.24 + (v % 3) * 0.11;
    const vineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(vx, 0.12, -0.01),
      new THREE.Vector3(vx + (v - 2) * 0.018, 0.04, -0.095),
      new THREE.Vector3(vx + (v - 2) * 0.028, -len * 0.55, -0.105),
      new THREE.Vector3(vx + (v - 2) * 0.02, -len, -0.098),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 10, 0.004, 5, false), leafMat1));

    for (let k = 1; k <= 5; k++) {
      const pt = vineCurve.getPoint(k / 5);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), k % 2 === 0 ? leafMat2 : leafMat1);
      leaf.scale.set(1.2, 0.25, 0.85);
      leaf.position.copy(pt);
      leaf.rotation.set(0.4, v + k, 0.3 * (k % 2 === 0 ? 1 : -1));
      g.add(leaf);
    }
  }

  // 搁板另一侧放两本竖放小书 + 迷你陶瓷小鸟摆件
  const miniBook = new THREE.Mesh(
    new RoundedBoxGeometry(0.032, 0.15, 0.12, 2, 0.005),
    new THREE.MeshStandardMaterial({ color: '#E3A482', roughness: 0.72 })
  );
  miniBook.position.set(0.18, 0.093, 0);
  const miniBook2 = new THREE.Mesh(
    new RoundedBoxGeometry(0.028, 0.135, 0.115, 2, 0.005),
    new THREE.MeshStandardMaterial({ color: '#9FC2B3', roughness: 0.72 })
  );
  miniBook2.position.set(0.142, 0.086, 0);
  miniBook2.rotation.z = 0.08;
  g.add(miniBook, miniBook2);

  return g;
}

/** 9. 窗外斜射柔和体积晨光束（Soft Sun-shaft Volumetric Planes） */
export function createSimsSunShafts(warmHex = '#FFF6DC'): THREE.Group {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, 'rgba(255, 248, 224, 0.34)');
  grad.addColorStop(0.55, 'rgba(255, 245, 212, 0.12)');
  grad.addColorStop(1, 'rgba(255, 245, 212, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(24, 0, 208, 512);
  // 边缘柔和羽化
  ctx.globalCompositeOperation = 'destination-in';
  const sideGrad = ctx.createLinearGradient(0, 0, 256, 0);
  sideGrad.addColorStop(0, 'rgba(0,0,0,0)');
  sideGrad.addColorStop(0.2, 'rgba(0,0,0,1)');
  sideGrad.addColorStop(0.8, 'rgba(0,0,0,1)');
  sideGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, 256, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: warmHex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  [-0.32, 0.32].forEach((xOff) => {
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.85), mat);
    shaft.position.set(xOff, 1.38, 0.92);
    shaft.rotation.set(-0.56, 0.14, 0.12);
    g.add(shaft);
  });

  return g;
}

/** 10. 走廊人文关怀布告栏 + 暖光双壁灯 + 走廊接待小台 */
export function createSimsCorridorDecor(opts: {
  bulletinBoardTex: THREE.Texture;
  healingPosterTex: THREE.Texture;
  shadowTex: THREE.Texture;
  isEvening: boolean;
}): THREE.Group {
  const { bulletinBoardTex, shadowTex, isEvening } = opts;
  const g = new THREE.Group();
  const oak = new THREE.MeshStandardMaterial({ color: '#D6B792', roughness: 0.52 });
  const brass = new THREE.MeshStandardMaterial({ color: '#CEAC7E', metalness: 0.76, roughness: 0.28 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#FFFDF6',
    emissive: '#FFE1A2',
    emissiveIntensity: isEvening ? 1.45 : 0.95,
  });

  // 橡木框亚麻人文关怀照片布告栏（挂在走廊墙面中部 z = -0.05）
  const boardFrame = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.84, 1.12, 3, 0.014), oak);
  boardFrame.position.set(0, 1.88, -0.05);
  boardFrame.castShadow = true;
  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 0.74),
    new THREE.MeshStandardMaterial({ map: bulletinBoardTex, roughness: 0.82 })
  );
  boardFace.rotation.y = -Math.PI / 2;
  boardFace.position.set(-0.028, 1.88, -0.05);
  g.add(boardFrame, boardFace);

  // 走廊双盏精致黄铜圆柱暖光壁灯（大幅提升走廊层次与暖色反光）
  [-1.92, 1.82].forEach((sz) => {
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.16, 0.08, 2, 0.01), brass);
    base.position.set(-0.02, 2.08, sz);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.06, 0.24, 16), glowMat);
    shade.position.set(-0.08, 2.11, sz);
    g.add(base, shade);
  });

  // 走廊前端精致小花台（白色细腿花架 + 鲜嫩绿植盆栽）
  const stand = new THREE.Group();
  addContactShadow(stand, shadowTex, 0.42, 0.42, 0, 0, 0.44);
  const standTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.026, 20), oak);
  standTop.position.y = 0.62;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.62, 8), brass);
    leg.position.set(Math.cos(a) * 0.12, 0.31, Math.sin(a) * 0.12);
    stand.add(leg);
  }
  const orchid = createSimsPottedPlant('orchid');
  orchid.scale.setScalar(0.86);
  orchid.position.y = 0.63;
  stand.add(standTop, orchid);
  stand.position.set(-0.34, 0, 1.56);
  g.add(stand);

  return g;
}
