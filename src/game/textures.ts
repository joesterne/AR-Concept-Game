import * as THREE from 'three';

export interface ProceduralTextures {
  islandDeckMap: THREE.CanvasTexture;
  islandDeckBump: THREE.CanvasTexture;
  oceanGridMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy = 4): ProceduralTextures {
  // 1. Tactical Bastion Island Deck (hex + radial command rings + coastal sand edge)
  const deckCanvas = document.createElement('canvas');
  deckCanvas.width = 512;
  deckCanvas.height = 512;
  const dCtx = deckCanvas.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  // Base metallic basalt stone gradient
  const grad = dCtx.createRadialGradient(cx, cy, 24, cx, cy, 256);
  grad.addColorStop(0, '#1e293b');
  grad.addColorStop(0.55, '#27364a');
  grad.addColorStop(0.84, '#364659');
  grad.addColorStop(0.92, '#7d6e54');
  grad.addColorStop(1, '#584e3c');
  dCtx.fillStyle = grad;
  dCtx.fillRect(0, 0, 512, 512);

  // Subtle hex grid lines
  dCtx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
  dCtx.lineWidth = 1.5;
  const step = 32;
  for (let y = 0; y <= 512; y += step) {
    for (let x = 0; x <= 512; x += step) {
      const ox = (Math.floor(y / step) % 2) * (step * 0.5);
      dCtx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i + Math.PI / 6;
        const px = x + ox + Math.cos(ang) * 16;
        const py = y + Math.sin(ang) * 16;
        if (i === 0) dCtx.moveTo(px, py);
        else dCtx.lineTo(px, py);
      }
      dCtx.closePath();
      dCtx.stroke();
    }
  }

  // Radial causeway lanes (6 tactical corridors)
  dCtx.save();
  dCtx.translate(cx, cy);
  for (let i = 0; i < 6; i++) {
    dCtx.rotate(Math.PI / 3);
    dCtx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    dCtx.fillRect(-10, 62, 20, 175);
    dCtx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    dCtx.lineWidth = 2;
    dCtx.strokeRect(-10, 62, 20, 175);
  }
  dCtx.restore();

  // Concentric defense rings
  [74, 140, 206].forEach((r, idx) => {
    dCtx.beginPath();
    dCtx.arc(cx, cy, r, 0, Math.PI * 2);
    dCtx.strokeStyle =
      idx === 0 ? 'rgba(56, 189, 248, 0.45)' : 'rgba(148, 163, 184, 0.28)';
    dCtx.lineWidth = idx === 0 ? 3 : 2;
    dCtx.stroke();
  });

  const islandDeckMap = new THREE.CanvasTexture(deckCanvas);
  islandDeckMap.colorSpace = THREE.SRGBColorSpace;
  islandDeckMap.anisotropy = maxAnisotropy;

  // 2. Island Bump Map (panel seams & surface grain)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    const shade = 110 + ((i * 37) % 45);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect((i * 53) % 256, (i * 97) % 256, 3, 3);
  }
  bCtx.strokeStyle = '#404040';
  bCtx.lineWidth = 2;
  [37, 70, 103].forEach((r) => {
    bCtx.beginPath();
    bCtx.arc(128, 128, r, 0, Math.PI * 2);
    bCtx.stroke();
  });
  const islandDeckBump = new THREE.CanvasTexture(bumpCanvas);
  islandDeckBump.anisotropy = maxAnisotropy;

  // 3. Ocean Tactical Wave Grid Texture
  const oceanCanvas = document.createElement('canvas');
  oceanCanvas.width = 256;
  oceanCanvas.height = 256;
  const oCtx = oceanCanvas.getContext('2d')!;
  oCtx.fillStyle = '#07243d';
  oCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    oCtx.strokeStyle = y % 32 === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(14, 116, 144, 0.25)';
    oCtx.lineWidth = 1.5;
    oCtx.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const wy = y + Math.sin((x / 256) * Math.PI * 4) * 3;
      if (x === 0) oCtx.moveTo(x, wy);
      else oCtx.lineTo(x, wy);
    }
    oCtx.stroke();
  }
  const oceanGridMap = new THREE.CanvasTexture(oceanCanvas);
  oceanGridMap.colorSpace = THREE.SRGBColorSpace;
  oceanGridMap.wrapS = THREE.RepeatWrapping;
  oceanGridMap.wrapT = THREE.RepeatWrapping;
  oceanGridMap.repeat.set(4, 4);
  oceanGridMap.anisotropy = maxAnisotropy;

  // 4. Radial Contact Shadow Disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sCtx = shadowCanvas.getContext('2d')!;
  const sGrad = sCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  sGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  sGrad.addColorStop(0.6, 'rgba(0, 0, 0, 0.3)');
  sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 64, 64);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);

  return {
    islandDeckMap,
    islandDeckBump,
    oceanGridMap,
    contactShadowMap,
    dispose: () => {
      islandDeckMap.dispose();
      islandDeckBump.dispose();
      oceanGridMap.dispose();
      contactShadowMap.dispose();
    },
  };
}
