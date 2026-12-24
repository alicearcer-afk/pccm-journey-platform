import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CharacterId } from './dayScripts';

/**
 * 真正的 3D 雕塑级《模拟人生 4》风格角色建模与骨骼动画系统
 * - 64x48 高细分 3D 解剖雕塑头颅网格（立体眉骨、眼窝、鼻梁、苹果肌、下颌线、双耳、颈部）
 * - 精准正面保形 UV 映射，无缝贴合 Nano Banana 3 生成的 6 位角色面部皮肤贴图
 * - 多缕立体 3D TubeGeometry 分层发型 + 真实分层 3D 服饰（白大褂/病号服/针织开衫/百褶裙/马甲）
 * - 完整层级骨骼关节（根部/骨盆/躯干/头部转头注视/双臂屈肘/双腿迈步）
 */

export interface Sims3DCharacterRig {
  id: CharacterId;
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  headGroup: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  basePelvisY: number;
  isLying: boolean;
  /** 每帧调用：驱动自然呼吸、行走步伐、挥手、说话手势与 3D 真实转头注视（不盯镜头） */
  update: (params: {
    time: number;
    dt: number;
    walkingSpeed: number;
    waving?: boolean;
    talking?: boolean;
    lookAtWorld?: THREE.Vector3 | null;
  }) => void;
}

interface CharacterStyleSpec {
  heightScale: number;
  headScale: [number, number, number];
  jawTaper: number; // 越大下巴越圆润，越小越清秀
  cheekPlump: number;
  skinFallback: string;
  hairColor: string;
  hairSpec: 'chen' | 'doctor' | 'nurse' | 'wife' | 'daughter' | 'grandson';
  bodyType: 'male' | 'female' | 'elder_female' | 'child';
  faceUvUrl: string;
}

export const CHARACTER_3D_SPECS: Record<CharacterId, CharacterStyleSpec> = {
  chen: {
    heightScale: 1.0,
    headScale: [1.0, 1.06, 1.02],
    jawTaper: 0.24,
    cheekPlump: 0.04,
    skinFallback: '#D7A284',
    hairColor: '#9A9EA6',
    hairSpec: 'chen',
    bodyType: 'male',
    faceUvUrl: '/assets/sims3d/face_uv_chen.jpg',
  },
  doctor: {
    heightScale: 1.06,
    headScale: [0.98, 1.08, 1.02],
    jawTaper: 0.21,
    cheekPlump: 0.02,
    skinFallback: '#DDA784',
    hairColor: '#2B2523',
    hairSpec: 'doctor',
    bodyType: 'male',
    faceUvUrl: '/assets/sims3d/face_uv_doctor.jpg',
  },
  nurse: {
    heightScale: 0.96,
    headScale: [0.97, 1.05, 1.0],
    jawTaper: 0.16,
    cheekPlump: 0.045,
    skinFallback: '#E2B493',
    hairColor: '#3B2B24',
    hairSpec: 'nurse',
    bodyType: 'female',
    faceUvUrl: '/assets/sims3d/face_uv_nurse.jpg',
  },
  wife: {
    heightScale: 0.94,
    headScale: [0.98, 1.05, 1.0],
    jawTaper: 0.22,
    cheekPlump: 0.05,
    skinFallback: '#E1A580',
    hairColor: '#A1A5AC',
    hairSpec: 'wife',
    bodyType: 'elder_female',
    faceUvUrl: '/assets/sims3d/face_uv_wife.jpg',
  },
  daughter: {
    heightScale: 0.98,
    headScale: [0.97, 1.06, 1.0],
    jawTaper: 0.16,
    cheekPlump: 0.04,
    skinFallback: '#E6BBA2',
    hairColor: '#56382A',
    hairSpec: 'daughter',
    bodyType: 'female',
    faceUvUrl: '/assets/sims3d/face_uv_daughter.jpg',
  },
  grandson: {
    heightScale: 0.68,
    headScale: [1.14, 1.12, 1.12],
    jawTaper: 0.34,
    cheekPlump: 0.09,
    skinFallback: '#EDC9B0',
    hairColor: '#33241D',
    hairSpec: 'grandson',
    bodyType: 'child',
    faceUvUrl: '/assets/sims3d/face_uv_grandson.jpg',
  },
};

/** 精细针织/条纹/碎花布料纹理生成器 */
function createFabricTexture(kind: 'pajama' | 'knit_oat' | 'knit_peach' | 'knit_yellow' | 'floral'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (kind === 'pajama') {
    ctx.fillStyle = '#B8D4E8';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      ctx.fillStyle = '#E8F2F9';
      ctx.fillRect(x, 0, 5, 256);
      ctx.fillStyle = '#97BBD6';
      ctx.fillRect(x + 7, 0, 2, 256);
    }
  } else if (kind === 'knit_oat' || kind === 'knit_peach' || kind === 'knit_yellow') {
    const base = kind === 'knit_oat' ? '#CEAE8E' : kind === 'knit_peach' ? '#DC8B72' : '#F0D37D';
    const hi = kind === 'knit_oat' ? '#DEC3A7' : kind === 'knit_peach' ? '#EBA189' : '#F8E3A0';
    const lo = kind === 'knit_oat' ? '#B39170' : kind === 'knit_peach' ? '#C07058' : '#D5B55C';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 12) {
      ctx.fillStyle = lo;
      ctx.fillRect(x, 0, 2, 256);
      ctx.fillStyle = hi;
      ctx.fillRect(x + 5, 0, 3, 256);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.2;
    for (let y = 0; y < 256; y += 8) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 12) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + 6, y + 4);
        ctx.lineTo(x + 12, y);
      }
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#F6EFE3';
    ctx.fillRect(0, 0, 256, 256);
    const cols = ['#E8B4A0', '#A7C4A8', '#DFC08B'];
    for (let i = 0; i < 42; i++) {
      const fx = (i * 53) % 246 + 5;
      const fy = (i * 89) % 246 + 5;
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.arc(fx, fy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * 构建高精度 3D 雕塑头颅网格（立体眉骨/眼窝/鼻梁/苹果肌/下颌 + 无缝正面保形 UV）
 */
function createSculptedHeadGeometry(spec: CharacterStyleSpec): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.142, 52, 40);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  const [sx, sy, sz] = spec.headScale;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // 归一化坐标用于解剖雕塑（头朝 +Z 方向）
    const r = v.length() || 1;
    const nx = v.x / r;
    const ny = v.y / r;
    const nz = v.z / r;

    let x = v.x * sx;
    let y = v.y * sy;
    let z = v.z * sz;

    // 1. 柔和下颌与下巴收窄（告别正圆乒乓球头）
    if (ny < 0.05) {
      const t = Math.min(1, (0.05 - ny) / 1.05);
      const jawFactor = 1.0 - (0.36 - spec.jawTaper) * Math.pow(t, 1.35);
      x *= jawFactor;
      // 柔和微翘下巴前倾
      if (nz > 0.25 && ny < -0.45) {
        const chin = Math.exp(-Math.pow(nx / 0.34, 2) - Math.pow((ny + 0.78) / 0.24, 2));
        z += chin * 0.014;
        y -= chin * 0.008;
      }
    }

    // 2. 颅骨后脑勺微拉长、额头微柔平
    if (nz < -0.15) {
      z *= 1.05;
    }

    // 3. 正面解剖雕塑（仅作用于脸部前半球 nz > 0.2）
    if (nz > 0.2) {
      const frontMask = Math.min(1, (nz - 0.2) / 0.55);

      // 立体鼻梁与柔和鼻尖
      const noseRidge =
        Math.exp(-Math.pow(nx / 0.145, 2)) *
        Math.exp(-Math.pow((ny + 0.06) / 0.26, 2)) *
        frontMask;
      const noseTip =
        Math.exp(-Math.pow(nx / 0.13, 2)) *
        Math.exp(-Math.pow((ny + 0.15) / 0.11, 2)) *
        frontMask;
      z += noseRidge * 0.014 + noseTip * 0.016;

      // 轻微柔和眼窝凹陷（让立体眼部更有神韵）
      const eyeL = Math.exp(-Math.pow((nx + 0.30) / 0.16, 2) - Math.pow((ny - 0.06) / 0.11, 2));
      const eyeR = Math.exp(-Math.pow((nx - 0.30) / 0.16, 2) - Math.pow((ny - 0.06) / 0.11, 2));
      z -= (eyeL + eyeR) * 0.0075 * frontMask;

      // 柔和苹果肌与脸颊饱满度
      const cheekL = Math.exp(-Math.pow((nx + 0.40) / 0.22, 2) - Math.pow((ny + 0.15) / 0.20, 2));
      const cheekR = Math.exp(-Math.pow((nx - 0.40) / 0.22, 2) - Math.pow((ny + 0.15) / 0.20, 2));
      z += (cheekL + cheekR) * (0.006 + spec.cheekPlump * 0.09) * frontMask;
      x += (cheekR - cheekL) * (spec.cheekPlump * 0.05) * frontMask;

      // 温柔嘴唇微凸
      const mouth = Math.exp(-Math.pow(nx / 0.22, 2) - Math.pow((ny + 0.36) / 0.10, 2)) * frontMask;
      z += mouth * 0.0085;
    }

    pos.setXYZ(i, x, y, z);

    // 4. 精准正面保形 UV 映射（把 Nano Banana 3 面部皮肤贴图无拉伸贴到正脸，侧面与后脑勺无缝采样边缘纯肤色）
    let u: number;
    let vCoord: number;
    if (nz >= 0) {
      // 正脸区：将 nx ∈ [-0.88, 0.88] 平滑映射到 u ∈ [0.06, 0.94]
      const angleX = Math.asin(Math.max(-1, Math.min(1, nx))) / (Math.PI / 2); // -1..1
      u = 0.5 + angleX * 0.44;
      vCoord = 0.52 + ny * 0.43;
    } else {
      // 后脑勺平滑钳制在最外侧纯肤色边带，零接缝
      const edgeU = nx >= 0 ? 0.94 : 0.06;
      u = edgeU + (nx >= 0 ? 0.03 : -0.03) * Math.min(1, -nz);
      vCoord = 0.52 + ny * 0.40;
    }
    uv.setXY(i, Math.max(0.02, Math.min(0.98, u)), Math.max(0.02, Math.min(0.98, vCoord)));
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建 3D 立体分层发型（饱满发冠 + 弯曲发束 + 刘海 + 发髻/披肩波浪长发）
 */
function createSculptedHair(spec: CharacterStyleSpec): THREE.Group {
  const g = new THREE.Group();
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: spec.hairColor,
    roughness: 0.48,
    metalness: 0.04,
    sheen: 0.45,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#FFFFFF'),
  });

  const [sx, sy, sz] = spec.headScale;

  // 1. 贴合后脑勺与头顶的立体饱满发冠
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.153, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  cap.scale.set(sx * 1.03, sy * 1.03, sz * 1.06);
  cap.position.set(0, 0.012, -0.015);
  cap.rotation.x = -0.34;
  cap.castShadow = true;
  g.add(cap);

  // 后脑饱满承托层
  const backCap = new THREE.Mesh(new THREE.SphereGeometry(0.146, 24, 18), hairMat);
  backCap.scale.set(sx * 1.01, sy * 0.94, sz * 0.98);
  backCap.position.set(0, -0.005, -0.036);
  backCap.castShadow = true;
  g.add(backCap);

  const addStrand = (pts: [number, number, number][], radius: number) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x * sx, y * sy, z * sz)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, radius, 8, false), hairMat);
    mesh.castShadow = true;
    g.add(mesh);
  };

  if (spec.hairSpec === 'chen' || spec.hairSpec === 'doctor') {
    // 男士精致偏分立体发缕（多束流畅向侧后方梳拢）
    const fuller = spec.hairSpec === 'doctor' ? 1.15 : 0.96;
    for (let i = -3; i <= 3; i++) {
      const side = i * 0.032;
      addStrand(
        [
          [side - 0.02, 0.135, 0.085],
          [side + 0.018, 0.156, 0.02],
          [side + 0.028, 0.125, -0.085],
          [side + 0.015, 0.02, -0.145],
        ],
        0.026 * fuller
      );
    }
    // 两侧精致鬓角
    [-1, 1].forEach((dir) => {
      addStrand(
        [
          [dir * 0.135, 0.06, 0.04],
          [dir * 0.142, -0.01, 0.02],
          [dir * 0.132, -0.065, -0.005],
        ],
        0.018
      );
    });
  } else if (spec.hairSpec === 'nurse' || spec.hairSpec === 'wife') {
    // 柔和斜刘海 + 两侧温柔贴耳发束 + 脑后圆润低丸子发髻
    for (let i = -2; i <= 2; i++) {
      addStrand(
        [
          [i * 0.036, 0.148, 0.04],
          [i * 0.042 + 0.015, 0.115, 0.118],
          [i * 0.048 + 0.025, 0.065, 0.128],
        ],
        0.022
      );
    }
    [-1, 1].forEach((dir) => {
      addStrand(
        [
          [dir * 0.11, 0.11, 0.08],
          [dir * 0.145, 0.02, 0.045],
          [dir * 0.135, -0.06, -0.055],
          [dir * 0.05, -0.05, -0.15],
        ],
        0.028
      );
    });
    // 脑后优雅圆润发髻
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.078, 22, 18), hairMat);
    bun.scale.set(1.08, 0.92, 0.88);
    bun.position.set(0, -0.015, -0.168 * sz);
    bun.castShadow = true;
    g.add(bun);

    // 护士发髻浅薄荷发圈 / 老伴暖米色发簪饰圈
    const tie = new THREE.Mesh(
      new THREE.TorusGeometry(0.055, 0.012, 10, 20),
      new THREE.MeshStandardMaterial({
        color: spec.hairSpec === 'nurse' ? '#8ED0CE' : '#C9A87C',
        roughness: 0.4,
      })
    );
    tie.position.set(0, -0.015, -0.142 * sz);
    g.add(tie);
  } else if (spec.hairSpec === 'daughter') {
    // 柔美栗棕齐肩大波浪披发（12 缕自然垂落肩背的 3D 曲线发束！）
    for (let i = -5; i <= 5; i++) {
      const angle = (i / 5.5) * Math.PI * 0.88;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const wave = (i % 2 === 0 ? 1 : -1) * 0.018;
      addStrand(
        [
          [sinA * 0.09, 0.148, -cosA * 0.08],
          [sinA * 0.155, 0.04, -cosA * 0.14],
          [sinA * 0.168 + wave, -0.09, -cosA * 0.148],
          [sinA * 0.155 - wave * 0.6, -0.22, -cosA * 0.132],
        ],
        0.032
      );
    }
    // 前额温柔八字斜刘海
    [-1, 1].forEach((dir) => {
      addStrand(
        [
          [dir * 0.02, 0.148, 0.09],
          [dir * 0.095, 0.105, 0.128],
          [dir * 0.142, 0.01, 0.105],
          [dir * 0.145, -0.10, 0.075],
        ],
        0.026
      );
    });
  } else {
    // 外孙小宝：蓬松柔软齐刘海童发
    for (let i = -3; i <= 3; i++) {
      addStrand(
        [
          [i * 0.03, 0.152, 0.02],
          [i * 0.035, 0.125, 0.115],
          [i * 0.038, 0.072, 0.132],
        ],
        0.025
      );
    }
    [-1, 1].forEach((dir) => {
      addStrand(
        [
          [dir * 0.125, 0.09, 0.05],
          [dir * 0.146, 0.0, 0.02],
          [dir * 0.132, -0.06, -0.03],
        ],
        0.024
      );
    });
  }

  return g;
}

/**
 * 构建真实 3D 雕塑人体角色模型 + 完整层级骨骼动画
 */
export function createSims3DCharacter(opts: {
  id: CharacterId;
  texLoader: THREE.TextureLoader;
  lying?: boolean;
  propped?: boolean;
}): Sims3DCharacterRig {
  const { id, texLoader, lying = false, propped = false } = opts;
  const spec = CHARACTER_3D_SPECS[id];
  const s = spec.heightScale;

  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  const basePelvisY = lying ? 0.0 : 0.86 * s;
  pelvis.position.y = basePelvisY;
  root.add(pelvis);

  // 加载 Nano Banana 3 生成的高清面部皮肤 UV 贴图
  const faceTex = texLoader.load(spec.faceUvUrl);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 4;

  const skinMat = new THREE.MeshStandardMaterial({
    color: spec.skinFallback,
    roughness: 0.56,
    metalness: 0.02,
  });

  const headMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.54,
    metalness: 0.02,
  });

  // === 1. 分层服饰材质 ===
  let torsoMat: THREE.MeshStandardMaterial;
  let sleeveMat: THREE.MeshStandardMaterial;
  let pantsMat: THREE.MeshStandardMaterial;
  let shoeMat: THREE.MeshStandardMaterial;

  if (id === 'chen') {
    const pajamaTex = createFabricTexture('pajama');
    torsoMat = new THREE.MeshStandardMaterial({ map: pajamaTex, roughness: 0.78 });
    sleeveMat = torsoMat;
    pantsMat = new THREE.MeshStandardMaterial({ color: '#6E7C8D', roughness: 0.82 });
    shoeMat = new THREE.MeshStandardMaterial({ color: '#8E969E', roughness: 0.85 });
  } else if (id === 'doctor') {
    torsoMat = new THREE.MeshStandardMaterial({ color: '#F6F8FB', roughness: 0.56 });
    sleeveMat = torsoMat;
    pantsMat = new THREE.MeshStandardMaterial({ color: '#2F3F57', roughness: 0.72 });
    shoeMat = new THREE.MeshStandardMaterial({ color: '#3B2F2B', roughness: 0.42 });
  } else if (id === 'nurse') {
    torsoMat = new THREE.MeshStandardMaterial({ color: '#88CFCB', roughness: 0.65 });
    sleeveMat = torsoMat;
    pantsMat = new THREE.MeshStandardMaterial({ color: '#F6F8FA', roughness: 0.68 });
    shoeMat = new THREE.MeshStandardMaterial({ color: '#EEF2F6', roughness: 0.6 });
  } else if (id === 'wife') {
    const knitOat = createFabricTexture('knit_oat');
    torsoMat = new THREE.MeshStandardMaterial({ map: knitOat, roughness: 0.86 });
    sleeveMat = torsoMat;
    pantsMat = new THREE.MeshStandardMaterial({ color: '#CBB89D', roughness: 0.82 });
    shoeMat = new THREE.MeshStandardMaterial({ color: '#8C6245', roughness: 0.55 });
  } else if (id === 'daughter') {
    const knitPeach = createFabricTexture('knit_peach');
    torsoMat = new THREE.MeshStandardMaterial({ map: knitPeach, roughness: 0.82 });
    sleeveMat = new THREE.MeshStandardMaterial({ color: '#F8F2E7', roughness: 0.72 });
    pantsMat = new THREE.MeshStandardMaterial({ color: '#D2C2A8', roughness: 0.78 });
    shoeMat = new THREE.MeshStandardMaterial({ color: '#8F6A52', roughness: 0.52 });
  } else {
    const knitYellow = createFabricTexture('knit_yellow');
    torsoMat = new THREE.MeshStandardMaterial({ map: knitYellow, roughness: 0.82 });
    sleeveMat = new THREE.MeshStandardMaterial({ color: '#A5CBE6', roughness: 0.72 });
    pantsMat = new THREE.MeshStandardMaterial({ color: '#CBB99B', roughness: 0.8 });
    shoeMat = new THREE.MeshStandardMaterial({ color: '#F7F8FA', roughness: 0.62 });
  }

  // === 2. 解剖车削躯干（LatheGeometry 流畅肩-胸-腰-臀轮廓） ===
  const torso = new THREE.Group();
  pelvis.add(torso);

  const isFem = spec.bodyType === 'female' || spec.bodyType === 'elder_female';
  const isChild = spec.bodyType === 'child';

  const torsoProfile = isChild
    ? [
        new THREE.Vector2(0.01, -0.04),
        new THREE.Vector2(0.125, 0.02),
        new THREE.Vector2(0.118, 0.18),
        new THREE.Vector2(0.128, 0.34),
        new THREE.Vector2(0.088, 0.42),
        new THREE.Vector2(0.055, 0.44),
      ]
    : isFem
      ? [
          new THREE.Vector2(0.01, -0.05),
          new THREE.Vector2(0.148, 0.02),
          new THREE.Vector2(0.112, 0.21),
          new THREE.Vector2(0.142, 0.38),
          new THREE.Vector2(0.132, 0.49),
          new THREE.Vector2(0.062, 0.54),
        ]
      : [
          new THREE.Vector2(0.01, -0.05),
          new THREE.Vector2(0.145, 0.02),
          new THREE.Vector2(0.138, 0.22),
          new THREE.Vector2(0.165, 0.44),
          new THREE.Vector2(0.148, 0.52),
          new THREE.Vector2(0.068, 0.56),
        ];

  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 26);
  torsoGeo.scale(1.12 * s, s, 0.72 * s);
  const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  // 服饰精细 3D 细节层
  if (id === 'doctor') {
    // 浅蓝衬衫内搭 + 翻领 + 白色白大褂下摆 + 3D 听诊器
    const innerShirt = new THREE.Mesh(
      new RoundedBoxGeometry(0.12 * s, 0.44 * s, 0.06 * s, 3, 0.02),
      new THREE.MeshStandardMaterial({ color: '#A3CBEB', roughness: 0.65 })
    );
    innerShirt.position.set(0, 0.31 * s, 0.10 * s);
    torso.add(innerShirt);

    // 白大褂下摆裙片（过臀至大腿中部）
    const coatSkirtPts = [
      new THREE.Vector2(0.18 * s, -0.34 * s),
      new THREE.Vector2(0.16 * s, 0.02 * s),
    ];
    const coatSkirt = new THREE.Mesh(new THREE.LatheGeometry(coatSkirtPts, 24, 0.32, Math.PI * 1.82), torsoMat);
    coatSkirt.scale.set(1.12, 1, 0.76);
    coatSkirt.rotation.y = Math.PI * 0.58;
    coatSkirt.castShadow = true;
    torso.add(coatSkirt);

    // 真实 3D 挂脖听诊器（TubeGeometry + 听诊圆头）
    const stethCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08 * s, 0.28 * s, 0.125 * s),
      new THREE.Vector3(-0.095 * s, 0.48 * s, 0.105 * s),
      new THREE.Vector3(0, 0.55 * s, -0.05 * s),
      new THREE.Vector3(0.095 * s, 0.48 * s, 0.105 * s),
      new THREE.Vector3(0.085 * s, 0.24 * s, 0.125 * s),
    ]);
    const stethMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.42 });
    const chrome = new THREE.MeshStandardMaterial({ color: '#DCE3EC', metalness: 0.85, roughness: 0.2 });
    torso.add(new THREE.Mesh(new THREE.TubeGeometry(stethCurve, 26, 0.011 * s, 8, false), stethMat));
    const chestPiece = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * s, 0.022 * s, 0.014 * s, 14), chrome);
    chestPiece.rotation.x = Math.PI / 2;
    chestPiece.position.set(0.085 * s, 0.23 * s, 0.132 * s);
    torso.add(chestPiece);
  } else if (id === 'nurse') {
    // 护士胸前精致工牌 + V 领白内衬
    const badge = new THREE.Mesh(
      new RoundedBoxGeometry(0.056 * s, 0.036 * s, 0.012 * s, 2, 0.004),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.35 })
    );
    badge.position.set(0.075 * s, 0.39 * s, 0.105 * s);
    torso.add(badge);
  } else if (id === 'chen') {
    // 老陈白色圆领内搭 + 病号服衣领翻边
    const tee = new THREE.Mesh(
      new RoundedBoxGeometry(0.095 * s, 0.36 * s, 0.05 * s, 3, 0.02),
      new THREE.MeshStandardMaterial({ color: '#F6F4EF', roughness: 0.8 })
    );
    tee.position.set(0, 0.33 * s, 0.098 * s);
    torso.add(tee);
  } else if (id === 'wife') {
    // 老伴内搭奶油碎花衣 + 温暖百褶长裙
    const floralTex = createFabricTexture('floral');
    const blouse = new THREE.Mesh(
      new RoundedBoxGeometry(0.105 * s, 0.42 * s, 0.05 * s, 3, 0.02),
      new THREE.MeshStandardMaterial({ map: floralTex, roughness: 0.78 })
    );
    blouse.position.set(0, 0.30 * s, 0.092 * s);
    torso.add(blouse);

    const skirtPts = [
      new THREE.Vector2(0.245 * s, -0.56 * s),
      new THREE.Vector2(0.205 * s, -0.26 * s),
      new THREE.Vector2(0.148 * s, 0.03 * s),
    ];
    const skirt = new THREE.Mesh(new THREE.LatheGeometry(skirtPts, 28), pantsMat);
    skirt.scale.set(1.06, 1, 0.84);
    skirt.castShadow = true;
    pelvis.add(skirt);
  } else if (id === 'daughter' || id === 'grandson') {
    // 奶油白 / 天蓝衬衫翻领
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.072 * s, 0.018 * s, 10, 22),
      sleeveMat
    );
    collar.rotation.x = Math.PI / 2 + 0.25;
    collar.position.set(0, (isChild ? 0.42 : 0.51) * s, 0.01 * s);
    torso.add(collar);
  }

  // === 3. 脖子 + 立体雕塑头颅 + 双耳 + 立体分层发型 ===
  const neckY = (isChild ? 0.45 : isFem ? 0.54 : 0.56) * s;
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048 * s, 0.058 * s, 0.11 * s, 18),
    skinMat
  );
  neck.position.set(0, neckY + 0.03 * s, 0);
  torso.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, neckY + 0.165 * s, 0.008 * s);
  torso.add(headGroup);

  const headGeo = createSculptedHeadGeometry(spec);
  headGeo.scale(s, s, s);
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // 双侧立体耳廓
  [-1, 1].forEach((dir) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026 * s, 12, 10), skinMat);
    ear.scale.set(0.45, 1.15, 0.72);
    ear.position.set(dir * 0.138 * spec.headScale[0] * s, -0.01 * s, -0.01 * s);
    headGroup.add(ear);
  });

  // 立体分层 3D 发型
  const hair = createSculptedHair(spec);
  hair.scale.setScalar(s);
  headGroup.add(hair);

  // 李明远医生专属细框银边 3D 眼镜
  if (id === 'doctor') {
    const rimMat = new THREE.MeshStandardMaterial({ color: '#64748B', metalness: 0.82, roughness: 0.22 });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      clearcoat: 1.0,
    });
    const glasses = new THREE.Group();
    [-0.043, 0.043].forEach((gx) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.029 * s, 0.0032 * s, 8, 22), rimMat);
      rim.position.set(gx * s, 0.008 * s, 0.148 * s);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.027 * s, 18), lensMat);
      lens.position.set(gx * s, 0.008 * s, 0.147 * s);
      glasses.add(rim, lens);
    });
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0025 * s, 0.0025 * s, 0.026 * s, 8), rimMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.012 * s, 0.15 * s);
    glasses.add(bridge);
    headGroup.add(glasses);
  }

  // === 4. 双臂（肩关节 + 上臂 + 肘关节 + 前臂 + 立体手掌 + 专属手持 3D 道具） ===
  const shoulderX = (isChild ? 0.145 : isFem ? 0.165 : 0.195) * s;
  const shoulderY = (isChild ? 0.36 : isFem ? 0.45 : 0.47) * s;

  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * shoulderX, shoulderY, 0);
    torso.add(arm);

    const upperLen = (isChild ? 0.17 : 0.24) * s;
    const lowerLen = (isChild ? 0.16 : 0.22) * s;
    const isShortSleeve = id === 'nurse';

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.052 * s, 14, 12), sleeveMat);
    arm.add(shoulderCap);

    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044 * s, 0.038 * s, upperLen, 14),
      sleeveMat
    );
    upper.position.y = -upperLen / 2;
    upper.castShadow = true;
    arm.add(upper);

    const forearm = new THREE.Group();
    forearm.position.y = -upperLen;
    arm.add(forearm);

    const lower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036 * s, 0.028 * s, lowerLen, 14),
      isShortSleeve ? skinMat : sleeveMat
    );
    lower.position.y = -lowerLen / 2;
    lower.castShadow = true;
    forearm.add(lower);

    // 柔和圆润手掌
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034 * s, 14, 12), skinMat);
    hand.scale.set(0.85, 1.15, 0.65);
    hand.position.y = -lowerLen - 0.022 * s;
    forearm.add(hand);

    return { arm, forearm };
  };

  const leftArmRig = buildArm(-1);
  const rightArmRig = buildArm(1);

  // 角色专属 3D 手持小物件
  if (id === 'doctor') {
    const tablet = new THREE.Mesh(
      new RoundedBoxGeometry(0.16 * s, 0.21 * s, 0.015 * s, 3, 0.005),
      new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.35 })
    );
    tablet.position.set(0.02 * s, -0.22 * s, 0.05 * s);
    tablet.rotation.x = -0.35;
    rightArmRig.forearm.add(tablet);
    rightArmRig.forearm.rotation.x = -0.55;
  } else if (id === 'nurse') {
    const board = new THREE.Mesh(
      new RoundedBoxGeometry(0.16 * s, 0.21 * s, 0.014 * s, 2, 0.004),
      new THREE.MeshStandardMaterial({ color: '#F3EFE6', roughness: 0.6 })
    );
    board.position.set(-0.02 * s, -0.22 * s, 0.06 * s);
    board.rotation.x = -0.4;
    leftArmRig.forearm.add(board);
    leftArmRig.forearm.rotation.x = -0.62;
  } else if (id === 'wife') {
    // 温暖橙棕色保温桶
    const flask = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048 * s, 0.052 * s, 0.17 * s, 16),
      new THREE.MeshStandardMaterial({ color: '#DC7D3B', metalness: 0.25, roughness: 0.32 })
    );
    flask.position.set(0.01 * s, -0.25 * s, 0.06 * s);
    rightArmRig.forearm.add(flask);
    rightArmRig.forearm.rotation.x = -0.78;
  }

  // === 5. 双腿与 3D 鞋子 ===
  const hipX = (isChild ? 0.072 : 0.088) * s;
  const legLen = (isChild ? 0.56 : 0.80) * s;

  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * hipX, 0.0, 0);
    pelvis.add(leg);

    if (id === 'grandson') {
      // 短裤 + 小腿肌肤 + 白袜 + 小白鞋
      const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.054 * s, 0.048 * s, 0.22 * s, 14), pantsMat);
      shortLeg.position.y = -0.11 * s;
      shortLeg.castShadow = true;
      const bareLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.042 * s, 0.036 * s, 0.24 * s, 14), skinMat);
      bareLeg.position.y = -0.33 * s;
      const sock = new THREE.Mesh(
        new THREE.CylinderGeometry(0.038 * s, 0.036 * s, 0.08 * s, 12),
        new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.7 })
      );
      sock.position.y = -0.47 * s;
      leg.add(shortLeg, bareLeg, sock);
    } else {
      const trouser = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062 * s, 0.044 * s, legLen - 0.06 * s, 16),
        pantsMat
      );
      trouser.position.y = -(legLen - 0.06 * s) / 2;
      trouser.castShadow = true;
      leg.add(trouser);
    }

    const shoe = new THREE.Mesh(new RoundedBoxGeometry(0.088 * s, 0.062 * s, 0.165 * s, 3, 0.022), shoeMat);
    shoe.position.set(0, -legLen + 0.01 * s, 0.035 * s);
    shoe.castShadow = true;
    leg.add(shoe);

    return leg;
  };

  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // 如果是卧床姿态（Days 1-6 老陈在病床上休养）
  if (lying) {
    // 隐藏下半身（已盖在羽绒被下），上半身真实 3D 半倚在枕头上，双臂自然轻放被面
    legL.visible = false;
    legR.visible = false;
    torso.rotation.x = propped ? -0.38 : -0.72;
    headGroup.rotation.x = propped ? 0.26 : 0.48;
    leftArmRig.arm.rotation.set(0.35, 0, 0.18);
    rightArmRig.arm.rotation.set(0.35, 0, -0.18);
    leftArmRig.forearm.rotation.x = -0.45;
    rightArmRig.forearm.rotation.x = -0.45;
  }

  // 平滑转头内部状态（确保绝不直盯镜头，只自然望向对话对象或环境）
  const curHeadYaw = { value: 0 };
  const curHeadPitch = { value: lying ? (propped ? 0.24 : 0.45) : 0 };
  const tmpLocal = new THREE.Vector3();
  const invRootQuat = new THREE.Quaternion();

  const update: Sims3DCharacterRig['update'] = ({
    time,
    dt,
    walkingSpeed,
    waving = false,
    talking = false,
    lookAtWorld = null,
  }) => {
    const smooth = Math.min(1, dt * 6.5);
    const breath = Math.sin(time * 2.1);

    if (!lying) {
      // 行走步伐动画 vs 静止呼吸
      if (walkingSpeed > 0.05) {
        const stride = Math.sin(time * 8.5) * Math.min(0.62, walkingSpeed * 0.42);
        legL.rotation.x = stride;
        legR.rotation.x = -stride;
        leftArmRig.arm.rotation.x = -stride * 0.65;
        rightArmRig.arm.rotation.x = stride * 0.65;
        leftArmRig.arm.rotation.z = 0.09;
        rightArmRig.arm.rotation.z = -0.09;
        pelvis.position.y = basePelvisY + Math.abs(Math.cos(time * 8.5)) * 0.028;
        torso.rotation.z = Math.sin(time * 8.5) * 0.025;
      } else {
        legL.rotation.x = THREE.MathUtils.lerp(legL.rotation.x, 0, smooth);
        legR.rotation.x = THREE.MathUtils.lerp(legR.rotation.x, 0, smooth);
        pelvis.position.y = basePelvisY + breath * 0.007;
        torso.rotation.z = THREE.MathUtils.lerp(torso.rotation.z, 0, smooth);

        // 挥手 / 说话手势 / 柔和待机
        if (waving) {
          rightArmRig.arm.rotation.z = THREE.MathUtils.lerp(rightArmRig.arm.rotation.z, -2.45, smooth);
          rightArmRig.arm.rotation.x = THREE.MathUtils.lerp(rightArmRig.arm.rotation.x, -0.25, smooth);
          rightArmRig.forearm.rotation.z = Math.sin(time * 7.2) * 0.34;
          leftArmRig.arm.rotation.z = THREE.MathUtils.lerp(leftArmRig.arm.rotation.z, 0.12, smooth);
        } else if (talking) {
          leftArmRig.arm.rotation.x = THREE.MathUtils.lerp(leftArmRig.arm.rotation.x, -0.42 + Math.sin(time * 4.5) * 0.16, smooth);
          leftArmRig.arm.rotation.z = THREE.MathUtils.lerp(leftArmRig.arm.rotation.z, 0.22, smooth);
          leftArmRig.forearm.rotation.x = THREE.MathUtils.lerp(leftArmRig.forearm.rotation.x, -0.55, smooth);
          rightArmRig.arm.rotation.x = THREE.MathUtils.lerp(rightArmRig.arm.rotation.x, -0.32 + Math.cos(time * 4.1) * 0.14, smooth);
          rightArmRig.arm.rotation.z = THREE.MathUtils.lerp(rightArmRig.arm.rotation.z, -0.2, smooth);
        } else {
          leftArmRig.arm.rotation.x = THREE.MathUtils.lerp(leftArmRig.arm.rotation.x, 0.04 + breath * 0.02, smooth);
          leftArmRig.arm.rotation.z = THREE.MathUtils.lerp(leftArmRig.arm.rotation.z, 0.11, smooth);
          rightArmRig.arm.rotation.x = THREE.MathUtils.lerp(rightArmRig.arm.rotation.x, 0.04 - breath * 0.02, smooth);
          rightArmRig.arm.rotation.z = THREE.MathUtils.lerp(rightArmRig.arm.rotation.z, -0.11, smooth);
          rightArmRig.forearm.rotation.z = THREE.MathUtils.lerp(rightArmRig.forearm.rotation.z, 0, smooth);
        }
      }
    } else {
      // 卧床老陈柔和呼吸起伏与温和点头
      pelvis.position.y = basePelvisY + breath * 0.008;
    }

    // 真实 3D 头部注视目标计算（严禁死盯屏幕镜头，只看向病床/对话对象！）
    let targetYaw = Math.sin(time * 0.55) * 0.09;
    let targetPitch = lying ? (propped ? 0.24 : 0.45) : 0.02;

    if (lookAtWorld) {
      root.getWorldQuaternion(invRootQuat).invert();
      const headWorldPos = new THREE.Vector3();
      headGroup.getWorldPosition(headWorldPos);
      tmpLocal.copy(lookAtWorld).sub(headWorldPos).applyQuaternion(invRootQuat);
      if (tmpLocal.lengthSq() > 0.01) {
        const rawYaw = Math.atan2(tmpLocal.x, Math.max(0.15, tmpLocal.z));
        const horiz = Math.hypot(tmpLocal.x, tmpLocal.z);
        const rawPitch = -Math.atan2(tmpLocal.y, Math.max(0.25, horiz));
        targetYaw = THREE.MathUtils.clamp(rawYaw, -0.68, 0.68);
        targetPitch = THREE.MathUtils.clamp(
          rawPitch + (lying ? (propped ? 0.22 : 0.42) : 0),
          -0.28,
          0.62
        );
      }
    }

    if (talking) {
      targetPitch += Math.sin(time * 5.2) * 0.055;
    }

    curHeadYaw.value = THREE.MathUtils.lerp(curHeadYaw.value, targetYaw, smooth);
    curHeadPitch.value = THREE.MathUtils.lerp(curHeadPitch.value, targetPitch, smooth);
    headGroup.rotation.y = curHeadYaw.value;
    headGroup.rotation.x = curHeadPitch.value;
  };

  return {
    id,
    root,
    pelvis,
    torso,
    headGroup,
    armL: leftArmRig.arm,
    armR: rightArmRig.arm,
    forearmL: leftArmRig.forearm,
    forearmR: rightArmRig.forearm,
    legL,
    legR,
    basePelvisY,
    isLying: lying,
    update,
  };
}
