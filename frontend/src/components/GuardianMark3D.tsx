import React, { useEffect, useRef } from 'react';

interface GuardianMark3DProps {
  /** 画布展示尺寸（CSS px） */
  size?: number;
  /** brand: 白底上医疗蓝金属半哑光渐变；inverted: 蓝底上冰白立体质感 */
  variant?: 'brand' | 'inverted';
  /** 是否持续立体自转（不可见时自动停帧省电） */
  active?: boolean;
  /** 鼠标悬停时轻微加速 */
  boosted?: boolean;
}

type Vec2 = [number, number];
type Vec3 = [number, number, number];

interface QuadFace {
  verts: Vec3[];
  normal: Vec3;
  kind: 'side' | 'bevel';
}

const normalize = (v: Vec3): Vec3 => {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * 依据 Nano Banana 3D 设计稿（respiratory_3d_star_emblem_v2）校准的
 * 无缝 18 顶点六向星芒外轮廓：6 条饱满挺拔的方头星臂 + 平滑中心过渡。
 * 逆时针排列，保证挤出法线全部朝外。
 */
function buildStarContour2D(armHalfWidth: number, armLength: number): Vec2[] {
  const pts: Vec2[] = [];
  // 相邻两臂（夹角 60°）在中心谷底的交点半径 = halfWidth / sin(30°) = 2 * halfWidth
  const valleyR = armHalfWidth / Math.sin(Math.PI / 6);

  for (let i = 0; i < 6; i += 1) {
    const theta = ((i * 60 - 90) * Math.PI) / 180;
    const ux = Math.cos(theta);
    const uy = Math.sin(theta);
    // 逆时针法向（左向）
    const vx = -uy;
    const vy = ux;

    // 臂右端角 -> 臂左端角 -> 下一个谷底交点（按 CCW 绕序）
    const pRight: Vec2 = [
      armLength * ux - armHalfWidth * vx,
      armLength * uy - armHalfWidth * vy,
    ];
    const pLeft: Vec2 = [
      armLength * ux + armHalfWidth * vx,
      armLength * uy + armHalfWidth * vy,
    ];
    const valleyTheta = theta + Math.PI / 6;
    const pValley: Vec2 = [
      valleyR * Math.cos(valleyTheta),
      valleyR * Math.sin(valleyTheta),
    ];

    pts.push(pRight, pLeft, pValley);
  }
  return pts;
}

interface StarSolidMesh {
  frontCap: Vec3[];
  backCap: Vec3[];
  sideFaces: QuadFace[];
  frontBevels: QuadFace[];
  backBevels: QuadFace[];
}

/** 构建真实 3D 倒角挤出星芒网格（无缝前/后大面 + 18 个厚侧壁 + 36 个 45° 高光倒角面） */
function buildBeveledStarSolid(): StarSolidMesh {
  const halfDepth = 0.21;  // 饱满立体厚度（对齐 Nano Banana 设计稿）
  const bevelZ = 0.036;    // 倒角厚度
  const outerContour = buildStarContour2D(0.155, 0.96);
  const innerContour = buildStarContour2D(0.128, 0.925);

  const zBody = halfDepth - bevelZ;
  const frontCap: Vec3[] = innerContour.map(([x, y]) => [x, y, halfDepth]);
  const backCap: Vec3[] = [...innerContour].reverse().map(([x, y]) => [x, y, -halfDepth]);

  const sideFaces: QuadFace[] = [];
  const frontBevels: QuadFace[] = [];
  const backBevels: QuadFace[] = [];

  const n = outerContour.length;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const o0 = outerContour[i];
    const o1 = outerContour[j];
    const in0 = innerContour[i];
    const in1 = innerContour[j];

    // 1. 垂直厚侧壁（朝外绕序）
    const s0: Vec3 = [o0[0], o0[1], -zBody];
    const s1: Vec3 = [o1[0], o1[1], -zBody];
    const s2: Vec3 = [o1[0], o1[1], zBody];
    const s3: Vec3 = [o0[0], o0[1], zBody];
    const sn = normalize(cross(sub(s1, s0), sub(s2, s0)));
    sideFaces.push({ verts: [s0, s1, s2, s3], normal: sn, kind: 'side' });

    // 2. 前方 45° 高光倒角斜边
    const fb0: Vec3 = [o0[0], o0[1], zBody];
    const fb1: Vec3 = [o1[0], o1[1], zBody];
    const fb2: Vec3 = [in1[0], in1[1], halfDepth];
    const fb3: Vec3 = [in0[0], in0[1], halfDepth];
    const fbn = normalize(cross(sub(fb1, fb0), sub(fb2, fb0)));
    frontBevels.push({ verts: [fb0, fb1, fb2, fb3], normal: fbn, kind: 'bevel' });

    // 3. 后方 45° 高光倒角斜边
    const bb0: Vec3 = [in0[0], in0[1], -halfDepth];
    const bb1: Vec3 = [in1[0], in1[1], -halfDepth];
    const bb2: Vec3 = [o1[0], o1[1], -zBody];
    const bb3: Vec3 = [o0[0], o0[1], -zBody];
    const bbn = normalize(cross(sub(bb1, bb0), sub(bb2, bb0)));
    backBevels.push({ verts: [bb0, bb1, bb2, bb3], normal: bbn, kind: 'bevel' });
  }

  return { frontCap, backCap, sideFaces, frontBevels, backBevels };
}

const STAR_MESH = buildBeveledStarSolid();
// 主光源（右上前方清透棚拍光）+ 辅助补光（左下侧轮廓反光）
const KEY_LIGHT = normalize([0.42, -0.64, 0.82]);
const RIM_LIGHT = normalize([-0.72, 0.45, 0.52]);

function rotateVec(v: Vec3, rx: number, ry: number, rz: number): Vec3 {
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = v[0] * cz - v[1] * sz;
  const y1 = v[0] * sz + v[1] * cz;
  const z1 = v[2];

  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;
  const x2 = x1;

  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x3 = x2 * cy + z2 * sy;
  const z3 = -x2 * sy + z2 * cy;
  return [x3, y2, z3];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function shadeSideOrBevel(
  variant: 'brand' | 'inverted',
  normal: Vec3,
  centerY: number,
  kind: 'side' | 'bevel'
): string {
  const key = Math.max(0, dot(normal, KEY_LIGHT));
  const rim = Math.max(0, dot(normal, RIM_LIGHT));
  const halfVec = normalize([KEY_LIGHT[0], KEY_LIGHT[1], KEY_LIGHT[2] + 1]);
  const spec = Math.pow(Math.max(0, dot(normal, halfVec)), kind === 'bevel' ? 6 : 12);
  const gradT = Math.max(0, Math.min(1, (centerY + 0.95) / 1.9));

  if (variant === 'inverted') {
    const baseR = lerp(246, 178, gradT);
    const baseG = lerp(252, 224, gradT);
    const baseB = lerp(255, 250, gradT);
    const k = kind === 'bevel' ? 0.88 + 0.24 * key : 0.62 + 0.34 * key + 0.12 * rim;
    const s = spec * (kind === 'bevel' ? 56 : 24);
    return `rgb(${Math.min(255, Math.round(baseR * k + s))}, ${Math.min(255, Math.round(baseG * k + s))}, ${Math.min(255, Math.round(baseB * k + s))})`;
  }

  // 对齐 Nano Banana 设计稿：厚壁深邃金属蓝 (#0e4e85 -> #1b78b3)，倒角棱边清透高光冰蓝
  const baseR = kind === 'bevel' ? lerp(110, 44, gradT) : lerp(34, 14, gradT);
  const baseG = kind === 'bevel' ? lerp(204, 144, gradT) : lerp(136, 78, gradT);
  const baseB = kind === 'bevel' ? lerp(242, 198, gradT) : lerp(196, 142, gradT);

  const lit = kind === 'bevel'
    ? 0.72 + 0.42 * key + 0.16 * rim
    : 0.52 + 0.56 * key + 0.18 * rim;
  const specBoost = spec * (kind === 'bevel' ? 92 : 42);

  const r = Math.min(255, Math.round(baseR * lit + specBoost));
  const g = Math.min(255, Math.round(baseG * lit + specBoost));
  const b = Math.min(255, Math.round(baseB * lit + specBoost));
  return `rgb(${r}, ${g}, ${b})`;
}

export const GuardianMark3D: React.FC<GuardianMark3DProps> = ({
  size = 44,
  variant = 'brand',
  active = true,
  boosted = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boostedRef = useRef(boosted);
  boostedRef.current = boosted;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(3, window.devicePixelRatio || 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTs = 0;
    let phase = 0.52;

    const drawFrame = (rx: number, ry: number, rz: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const camDist = 4.4;
      const scale = size * 0.41;

      const project = (v: Vec3): [number, number] => {
        const persp = camDist / (camDist - v[2]);
        return [cx + v[0] * scale * persp, cy + v[1] * scale * persp];
      };

      // 判断前大面还是背大面朝向相机
      const frontNormal = rotateVec([0, 0, 1], rx, ry, rz);
      const frontCenter = rotateVec([0, 0, 0.21], rx, ry, rz);
      const frontFacing = dot(frontNormal, [-frontCenter[0], -frontCenter[1], camDist - frontCenter[2]]) > 0;

      // 1. 先收集所有可见侧壁与倒角面，按深度从远到近排序
      const drawList: Array<{
        pts: Array<[number, number]>;
        depth: number;
        fill: string;
      }> = [];

      const collectQuads = (quads: QuadFace[]) => {
        for (let i = 0; i < quads.length; i += 1) {
          const q = quads[i];
          const rn = rotateVec(q.normal, rx, ry, rz);
          const rv = q.verts.map((v) => rotateVec(v, rx, ry, rz));
          const c: Vec3 = [
            (rv[0][0] + rv[1][0] + rv[2][0] + rv[3][0]) * 0.25,
            (rv[0][1] + rv[1][1] + rv[2][1] + rv[3][1]) * 0.25,
            (rv[0][2] + rv[1][2] + rv[2][2] + rv[3][2]) * 0.25,
          ];
          const viewDir: Vec3 = [-c[0], -c[1], camDist - c[2]];
          if (dot(rn, viewDir) <= -0.02) continue;
          drawList.push({
            pts: rv.map(project),
            depth: c[2],
            fill: shadeSideOrBevel(variant, rn, c[1], q.kind),
          });
        }
      };

      collectQuads(STAR_MESH.sideFaces);
      collectQuads(frontFacing ? STAR_MESH.backBevels : STAR_MESH.frontBevels);
      drawList.sort((a, b) => a.depth - b.depth);

      ctx.lineJoin = 'round';
      for (let i = 0; i < drawList.length; i += 1) {
        const item = drawList[i];
        ctx.beginPath();
        ctx.moveTo(item.pts[0][0], item.pts[0][1]);
        for (let j = 1; j < item.pts.length; j += 1) {
          ctx.lineTo(item.pts[j][0], item.pts[j][1]);
        }
        ctx.closePath();
        ctx.fillStyle = item.fill;
        ctx.fill();
        ctx.strokeStyle = item.fill;
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }

      // 2. 再画朝向相机一侧的 45° 高光倒角环（确保清晰勾勒出立体棱边）
      const nearBevels: Array<{ pts: Array<[number, number]>; depth: number; fill: string }> = [];
      const nearBevelSrc = frontFacing ? STAR_MESH.frontBevels : STAR_MESH.backBevels;
      for (let i = 0; i < nearBevelSrc.length; i += 1) {
        const q = nearBevelSrc[i];
        const rn = rotateVec(q.normal, rx, ry, rz);
        const rv = q.verts.map((v) => rotateVec(v, rx, ry, rz));
        const c: Vec3 = [
          (rv[0][0] + rv[1][0] + rv[2][0] + rv[3][0]) * 0.25,
          (rv[0][1] + rv[1][1] + rv[2][1] + rv[3][1]) * 0.25,
          (rv[0][2] + rv[1][2] + rv[2][2] + rv[3][2]) * 0.25,
        ];
        nearBevels.push({
          pts: rv.map(project),
          depth: c[2],
          fill: shadeSideOrBevel(variant, rn, c[1], 'bevel'),
        });
      }
      nearBevels.sort((a, b) => a.depth - b.depth);
      for (let i = 0; i < nearBevels.length; i += 1) {
        const item = nearBevels[i];
        ctx.beginPath();
        ctx.moveTo(item.pts[0][0], item.pts[0][1]);
        for (let j = 1; j < item.pts.length; j += 1) {
          ctx.lineTo(item.pts[j][0], item.pts[j][1]);
        }
        ctx.closePath();
        ctx.fillStyle = item.fill;
        ctx.fill();
        ctx.strokeStyle = item.fill;
        ctx.lineWidth = 0.4;
        ctx.stroke();
      }

      // 3. 最后绘制无缝一整块朝向相机的星形大面（完全无接缝 + Nano Banana 棚拍级渐变）
      const capSrc = frontFacing ? STAR_MESH.frontCap : STAR_MESH.backCap;
      const capNormal = frontFacing ? frontNormal : ([-frontNormal[0], -frontNormal[1], -frontNormal[2]] as Vec3);
      const capPts = capSrc.map((v) => project(rotateVec(v, rx, ry, rz)));
      const capKey = Math.max(0, dot(capNormal, KEY_LIGHT));

      ctx.beginPath();
      ctx.moveTo(capPts[0][0], capPts[0][1]);
      for (let i = 1; i < capPts.length; i += 1) {
        ctx.lineTo(capPts[i][0], capPts[i][1]);
      }
      ctx.closePath();

      const grad = ctx.createLinearGradient(size * 0.22, size * 0.08, size * 0.78, size * 0.94);
      if (variant === 'inverted') {
        const lift = 0.88 + 0.12 * capKey;
        grad.addColorStop(0, `rgb(${Math.round(255 * lift)}, ${Math.round(255 * lift)}, 255)`);
        grad.addColorStop(0.55, `rgb(${Math.round(234 * lift)}, ${Math.round(247 * lift)}, 255)`);
        grad.addColorStop(1, `rgb(${Math.round(196 * lift)}, ${Math.round(232 * lift)}, 252)`);
      } else {
        // 复刻 Nano Banana 设计稿半哑光医疗蓝表面渐变：亮天青蓝 -> 清透医院蓝 -> 沉稳深蓝
        const bright = 0.82 + 0.24 * capKey;
        const c0 = [Math.min(255, Math.round(112 * bright)), Math.min(255, Math.round(206 * bright)), Math.min(255, Math.round(242 * bright))];
        const c1 = [Math.min(255, Math.round(52 * bright)), Math.min(255, Math.round(166 * bright)), Math.min(255, Math.round(218 * bright))];
        const c2 = [Math.min(255, Math.round(20 * bright)), Math.min(255, Math.round(116 * bright)), Math.min(255, Math.round(176 * bright))];
        grad.addColorStop(0, `rgb(${c0[0]}, ${c0[1]}, ${c0[2]})`);
        grad.addColorStop(0.52, `rgb(${c1[0]}, ${c1[1]}, ${c1[2]})`);
        grad.addColorStop(1, `rgb(${c2[0]}, ${c2[1]}, ${c2[2]})`);
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // 细腻倒角内高光棱线
      ctx.strokeStyle = variant === 'inverted'
        ? 'rgba(255, 255, 255, 0.72)'
        : 'rgba(196, 238, 255, 0.55)';
      ctx.lineWidth = Math.max(0.65, size * 0.014);
      ctx.stroke();
    };

    if (reducedMotion || !active) {
      drawFrame(0.32, -0.52, 0.14);
      return;
    }

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const speed = boostedRef.current ? 1.8 : 1.0;
      phase += dt * speed;

      // 丝滑复合 3D 自转：立体翻面展现饱满厚壁与高光倒角
      const ry = phase * 0.88;
      const rx = 0.3 + Math.sin(phase * 0.68) * 0.3;
      const rz = phase * 0.24;

      drawFrame(rx, ry, rz);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [size, variant, active]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        display: 'block',
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    />
  );
};
