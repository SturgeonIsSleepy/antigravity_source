import * as THREE from 'three';

export interface EarthTextureBundle {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

type LonLat = [number, number];

const CONTINENT_POLYGONS: LonLat[][] = [
  // Eurasia
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [10, 58], [5, 61],
    [15, 69], [30, 71], [44, 67], [60, 70], [75, 73], [105, 77], [135, 72],
    [170, 66], [178, 65], [163, 60], [160, 53], [142, 54], [136, 45], [130, 42],
    [129, 35], [126, 35], [126, 39], [121, 39], [118, 39], [122, 37], [120, 35],
    [122, 31], [120, 27], [114, 22], [108, 21], [109, 12], [104, 10], [101, 13],
    [104, 1.3], [101, 3], [98, 12], [95, 16], [90, 22], [85, 19], [80, 8],
    [73, 18], [68, 24], [61, 25], [56, 26], [50, 30], [58, 22], [53, 16],
    [43, 13], [35, 29], [35, 36], [27, 37], [26, 41], [20, 39], [13, 45],
    [16, 40], [11, 43], [5, 43], [-1, 37], [-6, 36],
  ],
  // Japan
  [
    [130, 32], [133, 34], [137, 35], [141, 36], [142, 41], [145, 44], [141, 45],
    [140, 41], [137, 37], [132, 35], [129, 33],
  ],
  // Taiwan
  [[120.2, 22.1], [121.8, 22.7], [122.0, 25.2], [121.0, 25.1], [120.1, 23.4]],
  // Philippines
  [[120, 14], [122, 18], [124, 14], [126, 7], [122, 7], [120, 12]],
  // Maritime SE Asia
  [[95, 5], [100, 1], [105, -6], [114, -8], [105, -7], [97, 2]],
  [[109, 1], [117, 6], [119, 1], [115, -3], [110, -2]],
  // UK & Ireland
  [[-6, 50], [1.5, 51], [1.5, 53], [-2, 58], [-6, 57], [-5, 53]],
  // Africa
  [
    [-17, 15], [-13, 28], [-6, 36], [10, 37], [12, 33], [24, 32], [33, 31],
    [40, 19], [51, 12], [41, -1], [40, -15], [33, -26], [26, -34], [18, -34],
    [14, -22], [12, -6], [9, 4], [-5, 5], [-15, 11],
  ],
  // Madagascar
  [[44, -25], [47, -25], [50, -13], [47, -15], [44, -20]],
  // North America
  [
    [-166, 60], [-164, 68], [-155, 71], [-136, 69], [-110, 68], [-94, 63],
    [-82, 62], [-78, 53], [-64, 59], [-55, 52], [-60, 46], [-70, 42], [-75, 36],
    [-81, 31], [-80, 25], [-83, 29], [-90, 29], [-97, 26], [-96, 19], [-88, 21],
    [-83, 10], [-78, 8], [-85, 10], [-93, 15], [-105, 20], [-110, 24], [-114, 31],
    [-117, 32.5], [-121, 35], [-123, 38], [-124.5, 42], [-124.2, 46], [-124.5, 48.5],
    [-130, 54], [-138, 59], [-151, 60], [-162, 55],
  ],
  // Greenland
  [[-52, 60], [-42, 60], [-22, 70], [-18, 81], [-45, 83], [-68, 77], [-54, 68]],
  // South America
  [
    [-78, 9], [-71, 11], [-61, 10], [-50, 1], [-35, -6], [-38, -14], [-42, -23],
    [-53, -34], [-65, -42], [-68, -54], [-73, -52], [-72, -36], [-71, -18],
    [-81, -5], [-79, 2],
  ],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [149, -21],
    [153, -28], [150, -37], [141, -38], [131, -32], [115, -34], [113, -26],
  ],
  // New Zealand
  [[167, -46], [174, -41], [178, -37], [173, -35], [171, -41], [166, -45]],
];

const CITY_NODES: Array<[number, number, number]> = [
  [121.47, 31.23, 5],
  [116.4, 39.9, 4.5],
  [114.17, 22.32, 4.5],
  [139.65, 35.68, 5],
  [126.98, 37.56, 4],
  [103.82, 1.35, 4.5],
  [-118.24, 34.05, 5],
  [-121.89, 37.34, 4.5],
  [-121.18, 45.59, 4.5],
  [-74.0, 40.71, 4.5],
  [-0.12, 51.5, 4.5],
  [151.2, -33.86, 4],
];

function lonToX(lon: number, width: number): number {
  return ((lon + 180) / 360) * width;
}

function latToY(lat: number, height: number): number {
  return ((90 - lat) / 180) * height;
}

function tracePolygon(ctx: CanvasRenderingContext2D, poly: LonLat[], w: number, h: number): void {
  if (poly.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(lonToX(poly[0][0], w), latToY(poly[0][1], h));
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(lonToX(poly[i][0], w), latToY(poly[i][1], h));
  }
  ctx.closePath();
}

function buildEarthAlbedo(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Deep matte slate-blue ocean
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0, '#101b2c');
    oceanGrad.addColorStop(0.25, '#0e1827');
    oceanGrad.addColorStop(0.5, '#122035');
    oceanGrad.addColorStop(0.75, '#0e1827');
    oceanGrad.addColorStop(1, '#101b2c');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle cartographic slate graticule
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 15) {
      const x = lonToX(lon, width) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const y = latToY(lat, height) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    // Cool blue-grey landmasses
    const landGrad = ctx.createLinearGradient(0, 0, 0, height);
    landGrad.addColorStop(0, '#273850');
    landGrad.addColorStop(0.45, '#223248');
    landGrad.addColorStop(1, '#26374e');

    ctx.save();
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.14)';
    ctx.lineWidth = 4.5;
    ctx.lineJoin = 'round';
    for (const poly of CONTINENT_POLYGONS) {
      tracePolygon(ctx, poly, width, height);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = landGrad;
    ctx.strokeStyle = 'rgba(148, 184, 224, 0.56)';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    for (const poly of CONTINENT_POLYGONS) {
      tracePolygon(ctx, poly, width, height);
      ctx.fill();
      ctx.stroke();
    }

    for (const [lon, lat, r] of CITY_NODES) {
      const cx = lonToX(lon, width);
      const cy = latToY(lat, height);
      const sr = r * 0.55;
      const g = ctx.createRadialGradient(cx, cy, 0.25, cx, cy, sr * 2.2);
      g.addColorStop(0, 'rgba(191, 219, 254, 0.65)');
      g.addColorStop(0.5, 'rgba(96, 165, 250, 0.18)');
      g.addColorStop(1, 'rgba(96, 165, 250, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, sr * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildEarthBump(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#383838';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#c4c4c4';
    ctx.strokeStyle = '#8c8c8c';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    for (const poly of CONTINENT_POLYGONS) {
      tracePolygon(ctx, poly, width, height);
      ctx.fill();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function createEarthTextures(maxAnisotropy: number): EarthTextureBundle {
  const albedoMap = buildEarthAlbedo(maxAnisotropy);
  const bumpMap = buildEarthBump(maxAnisotropy);
  return {
    albedoMap,
    bumpMap,
    dispose: () => {
      albedoMap.dispose();
      bumpMap.dispose();
    },
  };
}
