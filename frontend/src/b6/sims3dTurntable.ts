import * as THREE from 'three';
import { CharacterId } from './dayScripts';
import { addContactShadow } from './sims3dProps';

/**
 * Sims 4 Alpha CC 360° 八方位多视角立体角色环绕引擎（0 元纯 Nano Banana 3 高画质方案）
 *
 * 每个角色使用 1 张 2100x760 的 5 帧脚底对齐透明精灵表（turntable_<id>.png）：
 *   Frame 0: 0°   正面 (Front)
 *   Frame 1: 45°  右前四分之三 (Front-Right)
 *   Frame 2: 90°  正右侧颜 (Right Profile)
 *   Frame 3: 135° 右后四分之三 (Back-Right)
 *   Frame 4: 180° 正背面 (Back)
 *
 * 实时计算角色真实世界朝向向量 F 与相机视线/屏幕右向量的夹角，结合精确水平镜像，
 * 实现完整 360° 八方位立体切换：背对你走看到真背影、侧身看到精致侧颜、绝不直盯镜头！
 */

export interface Sims3DTurntableRig {
  id: CharacterId;
  root: THREE.Group;
  billboard: THREE.Mesh;
  /** 角色在 3D 世界中的真实朝向角（0 表示面朝 +Z，Math.atan2(dx, dz)） */
  facingYaw: number;
  height: number;
  update: (params: {
    camera: THREE.Camera;
    time: number;
    dt: number;
    walkingSpeed: number;
    waving?: boolean;
    talking?: boolean;
  }) => void;
  dispose: () => void;
}

const CHARACTER_HEIGHTS: Record<CharacterId, number> = {
  chen: 1.72,
  doctor: 1.82,
  nurse: 1.66,
  wife: 1.63,
  daughter: 1.68,
  grandson: 1.12,
};

// 每帧画幅宽高比：420 / 760
const FRAME_ASPECT = 420 / 760;

export function createSims3DTurntableCharacter(opts: {
  id: CharacterId;
  texLoader: THREE.TextureLoader;
  shadowTex: THREE.Texture;
  initialYaw?: number;
}): Sims3DTurntableRig {
  const { id, texLoader, shadowTex, initialYaw = 0 } = opts;
  const height = CHARACTER_HEIGHTS[id];
  const width = height * FRAME_ASPECT;

  const root = new THREE.Group();

  // 柔和脚底地面接触阴影（稳固贴地，随脚步微动）
  const shadowSize = id === 'grandson' ? 0.56 : 0.72;
  const shadowMesh = addContactShadow(root, shadowTex, shadowSize, shadowSize * 0.76, 0, 0, 0.62);

  // 加载 5 视角转面精灵表（独立克隆纹理参数以便单角色切换 UV 偏移）
  const tex = texLoader.load(`/assets/sims3d/turntable_${id}.png`);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.repeat.set(0.2, 1);
  tex.offset.set(0, 0);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.14,
    side: THREE.DoubleSide,
  });

  const geo = new THREE.PlaneGeometry(width, height);
  const billboard = new THREE.Mesh(geo, mat);
  billboard.position.y = height / 2 - 0.015;
  billboard.renderOrder = 3;
  root.add(billboard);

  let currentFrame = -1;
  let currentFlip = false;
  const worldPos = new THREE.Vector3();

  const rig: Sims3DTurntableRig = {
    id,
    root,
    billboard,
    facingYaw: initialYaw,
    height,
    update: ({ camera, time, walkingSpeed, waving = false, talking = false }) => {
      root.getWorldPosition(worldPos);
      const camPos = camera.position;

      // 1. 平面仅绕 Y 轴朝向相机水平方向（永远保持垂直站立，零纸片侧边）
      const dx = camPos.x - worldPos.x;
      const dz = camPos.z - worldPos.z;
      const dist = Math.hypot(dx, dz) || 1;
      const cx = dx / dist; // 指向相机的水平单位向量 C
      const cz = dz / dist;
      billboard.rotation.y = Math.atan2(cx, cz);

      // 2. 精确计算角色真实朝向向量 F 与相机视线/屏幕右向量的夹角
      // 面向相机观察时，屏幕右方单位向量 R = (cz, -cx)
      const fx = Math.sin(rig.facingYaw);
      const fz = Math.cos(rig.facingYaw);
      const dotForward = fx * cx + fz * cz; // +1=正面对相机，-1=背对相机
      const dotRight = fx * cz - fz * cx;   // +1=面朝屏幕右侧，-1=面朝屏幕左侧

      const relAngle = Math.atan2(dotRight, dotForward); // [-PI, PI]
      const absDeg = Math.abs((relAngle * 180) / Math.PI);

      let frame = 0;
      let flip = false;
      if (absDeg < 22.5) {
        frame = 0;
        flip = false;
      } else if (absDeg < 67.5) {
        frame = 1;
        flip = relAngle < 0;
      } else if (absDeg < 112.5) {
        frame = 2;
        flip = relAngle < 0;
      } else if (absDeg < 157.5) {
        frame = 3;
        flip = relAngle < 0;
      } else {
        frame = 4;
        flip = false;
      }

      if (frame !== currentFrame || flip !== currentFlip) {
        currentFrame = frame;
        currentFlip = flip;
        if (flip) {
          tex.repeat.set(-0.2, 1);
          tex.offset.set((frame + 1) * 0.2, 0);
        } else {
          tex.repeat.set(0.2, 1);
          tex.offset.set(frame * 0.2, 0);
        }
      }

      // 3. 细腻流畅的步态、挥手、交谈与呼吸微动效
      if (walkingSpeed > 0.05) {
        const stride = Math.sin(time * 9.5);
        const hop = Math.abs(stride) * 0.044;
        billboard.position.y = height / 2 - 0.015 + hop;
        billboard.rotation.z = stride * 0.032;
        billboard.scale.set(1, 1 + Math.abs(stride) * 0.012, 1);
        shadowMesh.scale.setScalar(1 - hop * 2.2);
      } else if (waving) {
        const bob = Math.abs(Math.sin(time * 4.4)) * 0.026;
        billboard.position.y = height / 2 - 0.015 + bob;
        billboard.rotation.z = Math.sin(time * 4.4) * 0.028;
        billboard.scale.set(1, 1, 1);
        shadowMesh.scale.setScalar(1);
      } else if (talking) {
        const nod = Math.abs(Math.sin(time * 5.2)) * 0.016;
        billboard.position.y = height / 2 - 0.015 + nod;
        billboard.rotation.z = Math.sin(time * 3.1) * 0.016;
        billboard.scale.set(1, 1 + nod * 0.35, 1);
        shadowMesh.scale.setScalar(1);
      } else {
        const breath = Math.sin(time * 2.1) * 0.007;
        billboard.position.y = height / 2 - 0.015 + breath * 0.5;
        billboard.rotation.z = 0;
        billboard.scale.set(1, 1 + breath, 1);
        shadowMesh.scale.setScalar(1);
      }
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };

  return rig;
}
