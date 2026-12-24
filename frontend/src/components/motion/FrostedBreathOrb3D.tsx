import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface FrostedBreathOrb3DProps {
  onClick: () => void;
}

/**
 * Spline / Thrine 风格交互式 3D 磨砂玻璃呼吸徽章（纯前端轻量 Three.js PBR 渲染）：
 * - 半透明医疗蓝磨砂玻璃呼吸环结（MeshPhysicalMaterial clearcoat + iridescence）
 * - 外圈温润暖金拉丝环（呼应厚道石秋叶与济生会暖琥珀圆章）
 * - 生理级缩唇呼吸节律（吸气 2 秒轻柔舒展 / 呼气 4 秒平稳回落）
 * - 鼠标悬停带柔和阻尼倾斜反馈，尊重 prefers-reduced-motion
 */
export const FrostedBreathOrb3D: React.FC<FrostedBreathOrb3DProps> = ({ onClick }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ tx: 0, ty: 0 });
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer: THREE.WebGLRenderer | null = null;
    let rafId = 0;

    try {
      const size = 148;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setSize(size, size);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
      camera.position.set(0, 0, 5.2);

      // 柔和棚拍医疗光影
      const ambient = new THREE.AmbientLight(0xffffff, 1.35);
      scene.add(ambient);

      const keyLight = new THREE.DirectionalLight(0xeef7ff, 2.2);
      keyLight.position.set(3.5, 4.5, 5);
      scene.add(keyLight);

      const warmRim = new THREE.PointLight(0xffcf70, 3.2, 14);
      warmRim.position.set(-3.2, -2.4, 3.2);
      scene.add(warmRim);

      const tealRim = new THREE.PointLight(0x3eadc4, 2.4, 14);
      tealRim.position.set(2.8, -1.8, 2.4);
      scene.add(tealRim);

      const root = new THREE.Group();
      scene.add(root);

      // 1. 中心半透明磨砂玻璃呼吸双叶结（Spline Glass PBR 质感）
      const knotGeo = new THREE.TorusKnotGeometry(0.74, 0.25, 110, 24, 2, 3);
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#2c8fd6'),
        emissive: new THREE.Color('#0a4d8c'),
        emissiveIntensity: 0.16,
        roughness: 0.16,
        metalness: 0.08,
        transmission: 0.58,
        thickness: 1.1,
        ior: 1.45,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
        iridescence: 0.55,
        iridescenceIOR: 1.32,
        transparent: true,
        opacity: 0.94,
      });
      const knotMesh = new THREE.Mesh(knotGeo, glassMat);
      root.add(knotMesh);

      // 2. 内部柔和呼吸光核
      const coreGeo = new THREE.SphereGeometry(0.36, 32, 32);
      const coreMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#b6e8f2'),
        emissive: new THREE.Color('#3eadc4'),
        emissiveIntensity: 0.52,
        roughness: 0.25,
        metalness: 0.05,
        transparent: true,
        opacity: 0.85,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      root.add(coreMesh);

      // 3. 外圈温润暖金拉丝护环（呼应厚道石秋叶与济生会暖金印章）
      const ringGeo = new THREE.TorusGeometry(1.26, 0.055, 20, 72);
      const ringMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#f4a825'),
        roughness: 0.28,
        metalness: 0.72,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = 0.28;
      ringMesh.rotation.y = -0.22;
      root.add(ringMesh);

      const clock = new THREE.Clock();
      let curX = 0;
      let curY = 0;

      const animate = () => {
        const t = clock.getElapsedTime();
        // 6 秒呼吸周期：前 2 秒吸气轻柔舒展，后 4 秒呼气平稳回落
        const cycle = t % 6;
        const breath =
          cycle < 2
            ? Math.sin((cycle / 2) * (Math.PI / 2))
            : Math.cos(((cycle - 2) / 4) * (Math.PI / 2));
        const scale = 1 + breath * 0.055;
        knotMesh.scale.setScalar(scale);
        coreMesh.scale.setScalar(0.94 + breath * 0.14);

        // 柔和阻尼跟随指针倾斜
        curX += (pointerRef.current.tx - curX) * 0.08;
        curY += (pointerRef.current.ty - curY) * 0.08;

        knotMesh.rotation.y = t * 0.36 + curX * 0.55;
        knotMesh.rotation.x = Math.sin(t * 0.28) * 0.2 + curY * 0.45;
        ringMesh.rotation.z = -t * 0.22;
        ringMesh.rotation.y = -0.22 + curX * 0.3;

        renderer?.render(scene, camera);
        if (!reduced) {
          rafId = window.requestAnimationFrame(animate);
        }
      };

      animate();

      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        knotGeo.dispose();
        glassMat.dispose();
        coreGeo.dispose();
        coreMat.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        renderer?.dispose();
      };
    } catch {
      setWebglFailed(true);
      return undefined;
    }
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerRef.current = { tx: nx, ty: ny };
  };

  const handlePointerLeave = () => {
    pointerRef.current = { tx: 0, ty: 0 };
  };

  return (
    <button
      type="button"
      className="sk-orb3d-btn"
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label="进入数字孪生 2D 与 3D 病房体验回放"
    >
      <div className="sk-orb3d-wrap" aria-hidden="true">
        {/* 复刻济生会官网右侧徽章外圈旋转文字光环 */}
        <svg className="sk-orb3d-ring" viewBox="0 0 184 184" width="184" height="184">
          <defs>
            <path
              id="orbTextCirclePath"
              d="M 92, 92 m -76, 0 a 76,76 0 1,1 152,0 a 76,76 0 1,1 -152,0"
            />
          </defs>
          <text className="sk-orb3d-ring-text">
            <textPath href="#orbTextCirclePath" startOffset="0%">
              DIGITAL TWIN WARD   /   2D &amp; 3D EXPERIENCE   /   PKU PCCM HUMANITIES   /
            </textPath>
          </text>
        </svg>
        <div className="sk-orb3d-stage">
          {webglFailed ? (
            <div className="sk-orb3d-fallback" />
          ) : (
            <div ref={mountRef} className="sk-orb3d-canvas-host" />
          )}
        </div>
      </div>
      <div className="sk-orb3d-label">
        <span>病房体验</span>
        <strong>数字孪生 2D / 3D 回放</strong>
      </div>
    </button>
  );
};
