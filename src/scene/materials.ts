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
  plinthColor: number;
  houseWallColor: number;
  houseRoofColor: number;
  houseLawnColor: number;
  serverChassisColor: number;
  skyscraperGlassColor: number;
  trimMetalColor: number;
  arcPrimary: number;
  arcSecondary: number;
  rejectTint: number;
  atmosphereColor: number;
}

/**
 * Cohesive architectural blue-grey (slate-steel) palette.
 * Zero garish emerald/amber/terracotta clashes.
 */
export const SLATE_BLUE_PALETTE: SceneThemePalette = {
  background: 0x0b1220,
  fogColor: 0x0b1220,
  fogDensity: 0.0072,
  hemiSky: 0x9ab4d6,
  hemiGround: 0x111c2d,
  hemiIntensity: 0.96,
  keyColor: 0xe6f0fc,
  keyIntensity: 2.25,
  rimColor: 0x60a5fa,
  rimIntensity: 0.92,
  plinthColor: 0x1e2c40,
  houseWallColor: 0xd6e1ee,
  houseRoofColor: 0x4b6382,
  houseLawnColor: 0x2b3e54,
  serverChassisColor: 0x27374d,
  skyscraperGlassColor: 0x283e58,
  trimMetalColor: 0x94aec9,
  arcPrimary: 0x60a5fa,
  arcSecondary: 0xdbeafe,
  rejectTint: 0x94a3b8,
  atmosphereColor: 0x5c82b5,
};

export interface ProceduralTextureBundle {
  brushedBump: THREE.CanvasTexture;
  skyscraperWindows: THREE.CanvasTexture;
  serverRackFront: THREE.CanvasTexture;
  dispose: () => void;
}

function createBrushedBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const v = 114 + Math.floor(((Math.sin(y * 1.73) + Math.cos(y * 0.41)) * 0.5 + 0.5) * 26);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
    ctx.fillStyle = 'rgba(40,40,40,0.32)';
    ctx.fillRect(0, 32, size, 1);
    ctx.fillRect(0, 96, size, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createSkyscraperWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b2b40';
    ctx.fillRect(0, 0, w, h);

    const cols = 6;
    const rows = 14;
    const padX = 3;
    const padY = 4;
    const cellW = w / cols;
    const cellH = h / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const hash = (r * 31 + c * 17) % 11;
        if (hash < 4) {
          ctx.fillStyle = '#dbeafe';
        } else if (hash < 7) {
          ctx.fillStyle = '#93c5fd';
        } else if (hash < 9) {
          ctx.fillStyle = '#64748b';
        } else {
          ctx.fillStyle = '#243852';
        }
        ctx.fillRect(c * cellW + padX, r * cellH + padY, cellW - padX * 2, cellH - padY * 1.6);
      }
      ctx.fillStyle = '#334a66';
      ctx.fillRect(0, r * cellH, w, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createServerRackTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#101a28';
    ctx.fillRect(0, 0, w, h);

    const bays = 3;
    const bayW = (w - 12) / bays;
    for (let b = 0; b < bays; b++) {
      const bx = 4 + b * (bayW + 2);
      ctx.fillStyle = '#1b283b';
      ctx.fillRect(bx, 5, bayW - 2, h - 10);
      for (let u = 0; u < 10; u++) {
        const uy = 8 + u * 11;
        ctx.fillStyle = '#0f1826';
        ctx.fillRect(bx + 2, uy, bayW - 6, 8);
        ctx.fillStyle = '#33465e';
        ctx.fillRect(bx + 4, uy + 2.5, bayW - 17, 2.5);
        ctx.fillStyle = (u + b) % 3 === 0 ? '#bfdbfe' : '#60a5fa';
        ctx.fillRect(bx + bayW - 11, uy + 2.5, 2.5, 2.5);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(bx + bayW - 7.5, uy + 2.5, 2, 2.5);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureBundle {
  const brushedBump = createBrushedBumpTexture(maxAnisotropy);
  const skyscraperWindows = createSkyscraperWindowTexture(maxAnisotropy);
  const serverRackFront = createServerRackTexture(maxAnisotropy);

  return {
    brushedBump,
    skyscraperWindows,
    serverRackFront,
    dispose: () => {
      brushedBump.dispose();
      skyscraperWindows.dispose();
      serverRackFront.dispose();
    },
  };
}
