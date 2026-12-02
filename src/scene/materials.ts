import * as THREE from 'three';

export interface SceneThemePalette {
  background: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  rimColor: number;
  rimIntensity: number;
  floorBase: number;
  plinthColor: number;
  armorColor: number;
  trimMetalColor: number;
  monolithColor: number;
  emerald: number;
  sky: number;
  amber: number;
  crimson: number;
  conduitIdle: number;
}

export const DARK_PALETTE: SceneThemePalette = {
  background: 0x070d17,
  fogColor: 0x070d17,
  fogDensity: 0.021,
  hemiSky: 0x6ba6e8,
  hemiGround: 0x101826,
  hemiIntensity: 0.85,
  keyColor: 0xffe5c8,
  keyIntensity: 2.35,
  rimColor: 0x38bdf8,
  rimIntensity: 0.9,
  floorBase: 0x121b2b,
  plinthColor: 0x1b2638,
  armorColor: 0x2a3952,
  trimMetalColor: 0x8da4c2,
  monolithColor: 0x111a29,
  emerald: 0x10b981,
  sky: 0x38bdf8,
  amber: 0xf59e0b,
  crimson: 0xf43f5e,
  conduitIdle: 0x24344c,
};

export const LIGHT_PALETTE: SceneThemePalette = {
  background: 0xdbe4ef,
  fogColor: 0xdbe4ef,
  fogDensity: 0.017,
  hemiSky: 0xdbeafe,
  hemiGround: 0x94a3b8,
  hemiIntensity: 1.1,
  keyColor: 0xfff4e0,
  keyIntensity: 2.15,
  rimColor: 0x60a5fa,
  rimIntensity: 0.65,
  floorBase: 0xcbd5e1,
  plinthColor: 0xe2e8f0,
  armorColor: 0x64748b,
  trimMetalColor: 0x334155,
  monolithColor: 0xb8c5d6,
  emerald: 0x059669,
  sky: 0x0284c7,
  amber: 0xd97706,
  crimson: 0xe11d48,
  conduitIdle: 0x94a3b8,
};

export interface ProceduralTextureBundle {
  deckDark: THREE.CanvasTexture;
  deckLight: THREE.CanvasTexture;
  brushedBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function createDeckTexture(dark: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = dark ? '#0e1624' : '#d5dfe9';
    ctx.fillRect(0, 0, size, size);

    // Subtle secondary precision grid
    ctx.strokeStyle = dark ? 'rgba(100, 145, 200, 0.08)' : 'rgba(51, 65, 85, 0.09)';
    ctx.lineWidth = 1;
    const minor = size / 8;
    for (let i = 0; i <= 8; i++) {
      const p = i * minor + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Major architectural slab seam
    ctx.strokeStyle = dark ? 'rgba(148, 195, 245, 0.16)' : 'rgba(30, 41, 59, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    // Precision tactical crosshairs at slab intersections
    ctx.strokeStyle = dark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(2, 132, 199, 0.25)';
    ctx.lineWidth = 1.5;
    const cross = 10;
    const pts = [
      [0, 0],
      [size / 2, size / 2],
    ];
    for (const [cx, cy] of pts) {
      ctx.beginPath();
      ctx.moveTo(cx - cross, cy);
      ctx.lineTo(cx + cross, cy);
      ctx.moveTo(cx, cy - cross);
      ctx.lineTo(cx, cy + cross);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createBrushedBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const v = 114 + Math.floor(((Math.sin(y * 1.73) + Math.cos(y * 0.41)) * 0.5 + 0.5) * 28);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
    // Subtle machined groove lines
    ctx.fillStyle = 'rgba(40,40,40,0.35)';
    ctx.fillRect(0, 64, size, 2);
    ctx.fillRect(0, 192, size, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  // Linear data texture — do NOT set SRGBColorSpace on bump/roughness maps
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
    grad.addColorStop(0, 'rgba(2, 6, 14, 0.72)');
    grad.addColorStop(0.55, 'rgba(2, 6, 14, 0.28)');
    grad.addColorStop(1, 'rgba(2, 6, 14, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureBundle {
  const deckDark = createDeckTexture(true, maxAnisotropy);
  const deckLight = createDeckTexture(false, maxAnisotropy);
  const brushedBump = createBrushedBumpTexture(maxAnisotropy);
  const contactShadow = createContactShadowTexture();

  return {
    deckDark,
    deckLight,
    brushedBump,
    contactShadow,
    dispose: () => {
      deckDark.dispose();
      deckLight.dispose();
      brushedBump.dispose();
      contactShadow.dispose();
    },
  };
}
