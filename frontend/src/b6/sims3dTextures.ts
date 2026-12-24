import * as THREE from 'three';
import { DayScript } from './dayScripts';

/**
 * Sims 4 Alpha CC 风格高精度程序化 PBR 纹理与动态仪器屏幕绘制模块
 */

export function createMedicalTileTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d')!;

  // 参考图 1/2/3：清透莫兰迪浅雾灰蓝医疗大砖
  ctx.fillStyle = '#E4EAEF';
  ctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#707070'; // 中低粗糙度，带柔和釉面反光
  rctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  const palettes = ['#E5EBF0', '#E1E8EE', '#E8EDF2', '#DFE6EC'];

  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const x = col * step;
      const y = row * step;
      ctx.fillStyle = palettes[(row * 3 + col * 5) % palettes.length];
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);

      // 细腻石材柔光云纹
      const grad = ctx.createLinearGradient(x, y, x + step, y + step);
      grad.addColorStop(0, 'rgba(255,255,255,0.22)');
      grad.addColorStop(0.55, 'rgba(220,230,240,0.04)');
      grad.addColorStop(1, 'rgba(182,196,210,0.14)');
      ctx.fillStyle = grad;
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);

      // 砖缝（清晰柔和灰白缝）
      ctx.strokeStyle = '#C9D3DC';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 1.5, y + 1.5, step - 3, step - 3);

      // 砖缝粗糙度高（哑光）
      rctx.strokeStyle = '#E2E2E2';
      rctx.lineWidth = 5;
      rctx.strokeRect(x + 1.5, y + 1.5, step - 3, step - 3);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.5, 2.2);
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2.5, 2.2);

  return { map, roughnessMap };
}

export function createWarmWoodFloorTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#D5B289';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#909090';
  rctx.fillRect(0, 0, size, size);

  const plankH = 128;
  const tones = ['#D8B78E', '#CFA97E', '#DEC09A', '#CAA276', '#D4B086'];

  for (let row = 0; row < size / plankH; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 256 + (row % 3) * 90;
    for (let seg = -1; seg <= 2; seg++) {
      const x = seg * 512 + (offset % 512);
      const tone = tones[(row * 7 + seg + 10) % tones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(x, y, 512, plankH);

      // 细腻原木年轮纤维纹理
      for (let g = 0; g < 18; g++) {
        const gy = y + 5 + (g / 18) * (plankH - 10);
        ctx.strokeStyle = g % 3 === 0 ? 'rgba(155, 114, 72, 0.13)' : 'rgba(255, 245, 232, 0.14)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(x + 170, gy + Math.sin(g + row) * 3.5, x + 340, gy - Math.cos(g) * 3.5, x + 512, gy);
        ctx.stroke();
      }

      // 木板微暗接缝
      ctx.strokeStyle = 'rgba(148, 112, 76, 0.34)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 1, y + 1, 510, plankH - 2);

      rctx.strokeStyle = '#DCDCDC';
      rctx.lineWidth = 4;
      rctx.strokeRect(x + 1, y + 1, 510, plankH - 2);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 2.0);
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2.2, 2.0);

  return { map, roughnessMap };
}

export function createWainscotingWallTexture(isWard: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // 上半墙：参考图 1/2/3 柔和莫兰迪奶油白或淡雾灰蓝
  const upperGrad = ctx.createLinearGradient(0, 0, 0, h * 0.64);
  if (isWard) {
    upperGrad.addColorStop(0, '#F1E8D9');
    upperGrad.addColorStop(1, '#E6DAC6');
  } else {
    upperGrad.addColorStop(0, '#D0DCE7');
    upperGrad.addColorStop(1, '#C1D0DF');
  }
  ctx.fillStyle = upperGrad;
  ctx.fillRect(0, 0, w, h * 0.64);

  // 顶角微妙环境光遮蔽（AO）
  const topAO = ctx.createLinearGradient(0, 0, 0, 42);
  topAO.addColorStop(0, 'rgba(65, 82, 104, 0.14)');
  topAO.addColorStop(1, 'rgba(65, 82, 104, 0)');
  ctx.fillStyle = topAO;
  ctx.fillRect(0, 0, w, 42);

  // 下半护墙板（Wainscoting）
  const splitY = Math.round(h * 0.62);
  ctx.fillStyle = isWard ? '#FAF7F0' : '#EEF2F6';
  ctx.fillRect(0, splitY, w, h - splitY);

  // 护墙板垂直装饰槽线（参考图 1/2）
  const slatW = 32;
  for (let x = 0; x < w; x += slatW) {
    ctx.fillStyle = 'rgba(130, 145, 162, 0.15)';
    ctx.fillRect(x, splitY + 12, 2, h - splitY - 34);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(x + 2, splitY + 12, 2, h - splitY - 34);
  }

  // 护墙板腰线立体高光与投影
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, splitY - 4, w, 9);
  ctx.fillStyle = 'rgba(105, 122, 142, 0.22)';
  ctx.fillRect(0, splitY + 5, w, 7);

  // 底部踢脚线 + 地面接触 AO
  ctx.fillStyle = '#F7F8FA';
  ctx.fillRect(0, h - 28, w, 28);
  const botAO = ctx.createLinearGradient(0, h - 38, 0, h);
  botAO.addColorStop(0, 'rgba(55, 70, 90, 0)');
  botAO.addColorStop(1, 'rgba(55, 70, 90, 0.18)');
  ctx.fillStyle = botAO;
  ctx.fillRect(0, h - 38, w, 38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createContactShadowTexture(alphaMax = 0.34): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(s / 2, s / 2, 12, s / 2, s / 2, s / 2);
  grad.addColorStop(0, `rgba(28, 38, 54, ${alphaMax})`);
  grad.addColorStop(0.55, `rgba(28, 38, 54, ${alphaMax * 0.48})`);
  grad.addColorStop(1, 'rgba(28, 38, 54, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export function createWindowSunbeamTexture(warmHex = '#FFF5D6'): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // 4 格柔和窗格阳光投影（参考图 1 地板光斑）
  const panes = [
    [40, 40, 200, 200],
    [272, 40, 200, 200],
    [40, 272, 200, 200],
    [272, 272, 200, 200],
  ];
  ctx.filter = 'blur(14px)';
  ctx.fillStyle = warmHex;
  for (const [x, y, pw, ph] of panes) {
    ctx.fillRect(x, y, pw, ph);
  }
  ctx.filter = 'none';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createClockTexture(timeStr: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FCFBF8';
  ctx.beginPath();
  ctx.arc(128, 128, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9BA7B8';
  ctx.lineWidth = 10;
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = i % 3 === 0 ? '#243447' : '#64748B';
    ctx.lineWidth = i % 3 === 0 ? 5.5 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 90, 128 + Math.sin(a) * 90);
    ctx.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
    ctx.stroke();
  }

  const [hh, mm] = timeStr.split(':').map((n) => parseInt(n, 10) || 0);
  const ha = (((hh % 12) + mm / 60) / 12) * Math.PI * 2 - Math.PI / 2;
  const ma = (mm / 60) * Math.PI * 2 - Math.PI / 2;

  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 7.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + Math.cos(ha) * 56, 128 + Math.sin(ha) * 56);
  ctx.stroke();

  ctx.strokeStyle = '#3B526B';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128 + Math.cos(ma) * 82, 128 + Math.sin(ma) * 82);
  ctx.stroke();

  ctx.fillStyle = '#D96B4F';
  ctx.beginPath();
  ctx.arc(128, 128, 7.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWhiteboardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FCFDFF';
  ctx.fillRect(0, 0, 512, 384);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 374);

  // 顶部淡蓝装饰栏
  ctx.fillStyle = '#EAF4FB';
  ctx.fillRect(10, 10, 492, 54);
  ctx.fillStyle = '#2B6CA3';
  ctx.font = 'bold 26px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('床旁沟通写字板', 32, 46);

  ctx.fillStyle = '#1B7B65';
  ctx.font = 'bold 44px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('不疼，谢谢大家', 44, 146);

  ctx.fillStyle = '#2C6A98';
  ctx.font = 'bold 40px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('小宝画得真好！', 44, 226);

  // 暖心绿色微笑简笔画
  ctx.strokeStyle = '#22A06B';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(410, 296, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#22A06B';
  ctx.beginPath();
  ctx.arc(397, 286, 4.5, 0, Math.PI * 2);
  ctx.arc(423, 286, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(410, 296, 18, 0.2, Math.PI - 0.2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStickyNoteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFF0A8';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#F8DC75';
  ctx.fillRect(0, 0, 256, 34);
  ctx.fillStyle = '#6B481F';
  ctx.font = 'bold 30px "PingFang SC", sans-serif';
  ctx.fillText('爸，别着急', 34, 98);
  ctx.fillText('我们都在外头', 26, 152);
  ctx.fillText('等您一起回家', 26, 206);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createVentilatorScreenTexture(dayScript: DayScript): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 220;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0F2233';
  ctx.fillRect(0, 0, 320, 220);

  // 医疗网格
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x < 320; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 220);
    ctx.stroke();
  }
  for (let y = 0; y < 220; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(320, y);
    ctx.stroke();
  }

  // 压力波与流量波
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 12; x < 210; x += 4) {
    const p = ((x - 12) % 68) / 68;
    const y = p < 0.35 ? 62 - Math.sin((p / 0.35) * Math.PI) * 32 : 62;
    if (x === 12) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.strokeStyle = '#34D399';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let x = 12; x < 210; x += 4) {
    const p = ((x - 12) % 68) / 68;
    const y = 136 - Math.sin(p * Math.PI * 2) * 22;
    if (x === 12) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.fillStyle = '#7DD3FC';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(`FiO2`, 224, 54);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px monospace';
  ctx.fillText(`${dayScript.day <= 3 ? 50 : dayScript.day <= 5 ? 35 : 28}%`, 224, 88);

  ctx.fillStyle = '#6EE7B7';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(`RR ${dayScript.rr}`, 224, 146);

  ctx.fillStyle = '#BAE6FD';
  ctx.font = 'bold 16px "PingFang SC", sans-serif';
  ctx.fillText(dayScript.day >= 6 ? '自主呼吸锻炼' : '通气支持中', 14, 196);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function drawLiveEcgMonitor(
  ctx: CanvasRenderingContext2D,
  dayScript: DayScript,
  tick: number
) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.fillStyle = '#0A1922';
  ctx.fillRect(0, 0, w, h);

  // 顶部状态条
  ctx.fillStyle = '#122938';
  ctx.fillRect(0, 0, w, 34);
  ctx.fillStyle = '#93C5FD';
  ctx.font = 'bold 16px "PingFang SC", monospace';
  const bedTag = dayScript.roomType === 'ward' ? '普通 12 床' : '监 8 床';
  ctx.fillText(`${bedTag}  ${dayScript.dateLabel}`, 14, 23);

  // 精细暗格
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx, 34);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 34; gy < h; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  const waveCol = dayScript.spo2 < 90 ? '#F59E0B' : '#34E89E';

  // ECG 导联波形
  ctx.strokeStyle = waveCol;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  for (let x = 0; x < 244; x += 3) {
    const ph = (x + tick * 2.4) % 58;
    let y = 92;
    if (ph > 18 && ph < 22) y = 52;
    else if (ph >= 22 && ph < 26) y = 114;
    else if (ph >= 26 && ph < 31) y = 76;
    if (x === 0) ctx.moveTo(x + 12, y);
    else ctx.lineTo(x + 12, y);
  }
  ctx.stroke();

  // SpO2 容积波
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let x = 0; x < 244; x += 4) {
    const ph = ((x + tick * 1.9) % 58) / 58;
    const y = 176 - Math.pow(Math.sin(ph * Math.PI), 2) * 32;
    if (x === 0) ctx.moveTo(x + 12, y);
    else ctx.lineTo(x + 12, y);
  }
  ctx.stroke();

  // 右侧大数字读数
  ctx.fillStyle = waveCol;
  ctx.font = 'bold 16px monospace';
  ctx.fillText('HR bpm', 274, 62);
  ctx.font = 'bold 40px monospace';
  ctx.fillText(`${dayScript.hr}`, 274, 104);

  ctx.fillStyle = '#38BDF8';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('SpO2 %', 274, 144);
  ctx.font = 'bold 40px monospace';
  ctx.fillText(`${dayScript.spo2}`, 274, 186);

  ctx.fillStyle = '#FCD34D';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(`RR ${dayScript.rr} /min`, 14, 224);
  ctx.fillStyle = '#A7F3D0';
  ctx.font = 'bold 16px "PingFang SC", sans-serif';
  ctx.fillText(dayScript.oxygenMode.slice(0, 12), 146, 224);
}
