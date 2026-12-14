import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function createPhoneScreenTexture(anisotropy = 4) {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Clean light-mode Baaz mobile app dashboard
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#f8fafc');
  bgGrad.addColorStop(1, '#eceff4');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Top orange brand header
  const headerGrad = ctx.createLinearGradient(0, 0, w, 175);
  headerGrad.addColorStop(0, '#f27a1a');
  headerGrad.addColorStop(1, '#dd5e10');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, w, 175);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('HAWKEYE', 36, 94);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '600 19px monospace';
  ctx.fillText('RIDER CLIENT  •  LIVE TELEMETRY', 36, 134);

  // Stylized Delhi NCR swap-map card
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(28, 206, w - 56, 360);
  ctx.strokeStyle = 'rgba(20, 26, 36, 0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 206, w - 56, 360);

  // Subtle map street grid
  ctx.strokeStyle = 'rgba(22, 32, 48, 0.07)';
  ctx.lineWidth = 2;
  for (let gx = 60; gx < w - 40; gx += 46) {
    ctx.beginPath();
    ctx.moveTo(gx, 212);
    ctx.lineTo(gx, 560);
    ctx.stroke();
  }
  for (let gy = 240; gy < 555; gy += 44) {
    ctx.beginPath();
    ctx.moveTo(34, gy);
    ctx.lineTo(w - 34, gy);
    ctx.stroke();
  }

  // Active route polyline
  ctx.strokeStyle = '#f27a1a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(86, 480);
  ctx.lineTo(175, 420);
  ctx.lineTo(240, 435);
  ctx.lineTo(318, 338);
  ctx.lineTo(410, 290);
  ctx.stroke();

  // Swap station pins
  const pins = [
    [120, 315],
    [240, 435],
    [318, 338],
    [410, 290],
    [380, 470],
  ];
  for (const [px, py] of pins) {
    ctx.fillStyle = 'rgba(242, 122, 26, 0.22)';
    ctx.beginPath();
    ctx.arc(px, py, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f27a1a';
    ctx.beginPath();
    ctx.arc(px, py, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, py, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Metric cards
  const cards = [
    { label: 'BATTERY CHARGE', value: '94%', sub: '86 km est. range', y: 596 },
    { label: 'NEAREST SWAP', value: '0.4 km', sub: '9 / 9 bays ready', y: 726 },
  ];

  for (const card of cards) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(28, card.y, w - 56, 108);
    ctx.strokeStyle = 'rgba(20, 26, 36, 0.08)';
    ctx.strokeRect(28, card.y, w - 56, 108);

    ctx.fillStyle = '#6c7482';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(card.label, 48, card.y + 36);

    ctx.fillStyle = '#151922';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(card.value, 48, card.y + 84);

    ctx.fillStyle = '#f27a1a';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(card.sub, 224, card.y + 80);
  }

  // Bottom status bar
  ctx.fillStyle = '#141820';
  ctx.fillRect(28, h - 122, w - 56, 86);
  ctx.fillStyle = '#f27a1a';
  ctx.fillRect(28, h - 122, 8, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px monospace';
  ctx.fillText('CLIENT APP  •  CONNECTED', 58, h - 80);
  ctx.fillStyle = 'rgba(255,255,255,0.58)';
  ctx.font = '18px monospace';
  ctx.fillText('HAWKEYE RIDER OS', 58, h - 52);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createLaptopScreenTexture(anisotropy = 4) {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Deep obsidian ops console background
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#0a0e16');
  bgGrad.addColorStop(1, '#111826');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Top nav bar
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, w, 58);
  ctx.fillStyle = '#f27a1a';
  ctx.fillRect(26, 17, 10, 24);
  ctx.fillStyle = '#f4f7fb';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('HAWKEYE  CLOUD  CONSOLE', 48, 37);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('SERVER CLUSTER: IN-DEL-01   •   99.96% UPTIME', 510, 35);

  // Left sidebar metrics
  const kpis = [
    { label: 'ACTIVE FLEET', val: '5,618', delta: '+12.4%', col: '#f27a1a' },
    { label: 'SWAP NODES', val: '370', delta: '368 ONLINE', col: '#38bdf8' },
    { label: 'SWAPS / HR', val: '1,420', delta: 'AVG 28s', col: '#34d399' },
  ];
  kpis.forEach((k, i) => {
    const y = 80 + i * 118;
    ctx.fillStyle = '#141c2b';
    ctx.fillRect(26, y, 248, 102);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(26, y, 248, 102);
    ctx.fillStyle = k.col;
    ctx.fillRect(26, y, 4, 102);

    ctx.fillStyle = '#8b99b0';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(k.label, 44, y + 28);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(k.val, 44, y + 68);
    ctx.fillStyle = k.col;
    ctx.font = 'bold 14px monospace';
    ctx.fillText(k.delta, 44, y + 90);
  });

  // Main network map panel
  ctx.fillStyle = '#0e1523';
  ctx.fillRect(296, 80, 702, 344);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.strokeRect(296, 80, 702, 344);

  // Radar grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = 340; gx < 990; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 84);
    ctx.lineTo(gx, 420);
    ctx.stroke();
  }
  for (let gy = 116; gy < 420; gy += 44) {
    ctx.beginPath();
    ctx.moveTo(300, gy);
    ctx.lineTo(994, gy);
    ctx.stroke();
  }

  // Telemetry network edges
  const nodes = [
    [380, 290],
    [470, 180],
    [560, 250],
    [665, 165],
    [760, 275],
    [880, 195],
    [910, 340],
    [620, 355],
  ];
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < nodes.length - 1; i++) {
    ctx.beginPath();
    ctx.moveTo(nodes[i][0], nodes[i][1]);
    ctx.lineTo(nodes[i + 1][0], nodes[i + 1][1]);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(242, 122, 26, 0.55)';
  ctx.beginPath();
  ctx.moveTo(nodes[0][0], nodes[0][1]);
  ctx.lineTo(nodes[2][0], nodes[2][1]);
  ctx.lineTo(nodes[4][0], nodes[4][1]);
  ctx.lineTo(nodes[5][0], nodes[5][1]);
  ctx.stroke();

  // Glowing node markers
  nodes.forEach(([nx, ny], idx) => {
    const isOrange = idx % 2 === 0;
    ctx.fillStyle = isOrange ? 'rgba(242,122,26,0.24)' : 'rgba(56,189,248,0.24)';
    ctx.beginPath();
    ctx.arc(nx, ny, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isOrange ? '#f27a1a' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(nx, ny, 6, 0, Math.PI * 2);
    ctx.fill();
  });

  // Bottom live throughput chart bar
  ctx.fillStyle = '#141c2b';
  ctx.fillRect(26, 444, 972, 170);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.strokeRect(26, 444, 972, 170);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('REAL-TIME BATTERY GRID LOAD & TELEMETRY STREAM', 46, 474);

  const barCount = 34;
  for (let i = 0; i < barCount; i++) {
    const bx = 46 + i * 27.6;
    const bh = 28 + Math.abs(Math.sin(i * 0.42 + 0.8) * 52 + Math.cos(i * 0.19) * 24);
    ctx.fillStyle = i > 24 ? '#f27a1a' : '#38bdf8';
    ctx.fillRect(bx, 594 - bh, 16, bh);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createKeyboardTexture() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#12151c';
  ctx.fillRect(0, 0, w, h);

  // Subtle machined keycap rows
  const rows = 6;
  const cols = 14;
  const padX = 18;
  const padY = 16;
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY * 2) / rows;
  ctx.fillStyle = '#1d212b';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(padX + c * cellW + 3, padY + r * cellH + 3, cellW - 6, cellH - 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoundedRectShape(width, height, radius) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function mergeStaticGroupByMaterial(root) {
  root.updateWorldMatrix(true, true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  root.traverse((obj) => {
    if (!obj.isMesh || obj.userData?.isHitProxy || Array.isArray(obj.material)) return;
    const relMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    if (relMatrix.determinant() <= 0) return;
    let list = buckets.get(obj.material);
    if (!list) {
      list = [];
      buckets.set(obj.material, list);
    }
    list.push({ obj, relMatrix });
  });

  for (const [material, items] of buckets) {
    if (items.length < 2) continue;
    const baked = [];
    let valid = true;
    for (const { obj, relMatrix } of items) {
      let g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      g.applyMatrix4(relMatrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      // Keep matching attribute set across procedural shapes (position, normal, uv)
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
          g.deleteAttribute(attr);
        }
      }
      if (!g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      baked.push(g);
    }
    const merged = valid ? mergeGeometries(baked, false) : null;
    for (const g of baked) g.dispose();
    if (!merged) continue;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const mergedMesh = new THREE.Mesh(merged, material);
    mergedMesh.name = `${root.name || 'Hawkeye'}_merged`;
    root.add(mergedMesh);
    for (const { obj } of items) {
      obj.removeFromParent();
      obj.geometry?.dispose();
    }
  }
}

export function createPhoneStand(config, maxAnisotropy = 8) {
  const screenAniso = Math.max(1, Math.min(8, maxAnisotropy));
  const stackRoot = new THREE.Group();
  stackRoot.name = 'HawkeyeStackRaw';

  const satinWhiteMat = new THREE.MeshPhysicalMaterial({
    color: 0xf0f2f6,
    roughness: 0.28,
    metalness: 0.03,
    clearcoat: 0.42,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.95,
  });

  const plinthKickMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e25,
    roughness: 0.78,
    metalness: 0.08,
  });

  const brushedMetalMat = new THREE.MeshStandardMaterial({
    color: 0xc4cbd6,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.45,
  });

  const spaceGreyAlumMat = new THREE.MeshPhysicalMaterial({
    color: 0x2c323d,
    roughness: 0.26,
    metalness: 0.86,
    clearcoat: 0.25,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.45,
  });

  const titaniumFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1c2028,
    roughness: 0.26,
    metalness: 0.82,
    envMapIntensity: 1.4,
  });

  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x0a0c11,
    roughness: 0.16,
    metalness: 0.2,
  });

  const phoneScreenTex = createPhoneScreenTexture(screenAniso);
  const phoneScreenMat = new THREE.MeshStandardMaterial({
    color: 0x080a0d,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: phoneScreenTex,
    emissiveIntensity: 0.92,
    roughness: 0.06,
    metalness: 0.0,
  });

  const laptopScreenTex = createLaptopScreenTexture(screenAniso);
  const laptopScreenMat = new THREE.MeshStandardMaterial({
    color: 0x080a0d,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: laptopScreenTex,
    emissiveIntensity: 0.98,
    roughness: 0.07,
    metalness: 0.0,
  });

  const keyboardTex = createKeyboardTexture();
  const keyboardMat = new THREE.MeshStandardMaterial({
    map: keyboardTex,
    roughness: 0.62,
    metalness: 0.12,
  });

  // =========================================================================
  // 1. CLIENT SIDE: PHONE ON STAND (taller gallery pedestal)
  // =========================================================================
  const phoneStandGroup = new THREE.Group();
  phoneStandGroup.name = 'HawkeyePhoneStand';
  phoneStandGroup.position.set(-0.2, 0, 0);
  phoneStandGroup.rotation.y = 0.681;
  stackRoot.add(phoneStandGroup);

  const baseRadius = 0.175;
  const baseProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(baseRadius, 0.0),
    new THREE.Vector2(baseRadius, 0.018),
    new THREE.Vector2(baseRadius - 0.014, 0.028),
    new THREE.Vector2(0.03, 0.03),
    new THREE.Vector2(0.0, 0.03),
  ];
  const baseMesh = new THREE.Mesh(new THREE.LatheGeometry(baseProfile, 64), satinWhiteMat);
  phoneStandGroup.add(baseMesh);

  const poleHeight = 1.04;
  const poleMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.017, 0.021, poleHeight, 32),
    satinWhiteMat,
  );
  poleMesh.position.y = 0.028 + poleHeight * 0.5;
  phoneStandGroup.add(poleMesh);

  const collarMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.026, 32),
    brushedMetalMat,
  );
  collarMesh.position.y = 0.028 + poleHeight;
  phoneStandGroup.add(collarMesh);

  const phoneRig = new THREE.Group();
  phoneRig.position.set(0, 0.028 + poleHeight + 0.088, 0.01);
  phoneRig.rotation.x = -0.14;
  phoneStandGroup.add(phoneRig);

  const cradleBack = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.078, 0.014), brushedMetalMat);
  cradleBack.position.set(0, -0.02, -0.016);
  phoneRig.add(cradleBack);

  const phoneW = 0.142;
  const phoneH = 0.286;
  const phoneD = 0.013;
  const phoneShape = createRoundedRectShape(phoneW, phoneH, 0.022);
  const phoneGeo = new THREE.ExtrudeGeometry(phoneShape, {
    depth: phoneD,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0022,
    bevelSegments: 4,
    curveSegments: 16,
  });
  phoneGeo.center();
  const phoneBody = new THREE.Mesh(phoneGeo, titaniumFrameMat);
  phoneRig.add(phoneBody);

  const bezelShape = createRoundedRectShape(phoneW - 0.008, phoneH - 0.008, 0.018);
  const bezelMesh = new THREE.Mesh(new THREE.ShapeGeometry(bezelShape, 16), bezelMat);
  bezelMesh.position.z = phoneD * 0.5 + 0.0027;
  phoneRig.add(bezelMesh);

  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(phoneW - 0.018, phoneH - 0.02),
    phoneScreenMat,
  );
  screenMesh.position.z = phoneD * 0.5 + 0.0033;
  phoneRig.add(screenMesh);

  const islandMesh = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(0.036, 0.01, 0.005), 12),
    bezelMat,
  );
  islandMesh.position.set(0, phoneH * 0.5 - 0.024, phoneD * 0.5 + 0.0039);
  phoneRig.add(islandMesh);

  const cameraBump = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.06, 0.005),
    titaniumFrameMat,
  );
  cameraBump.position.set(-0.028, 0.088, -phoneD * 0.5 - 0.004);
  phoneRig.add(cameraBump);

  // =========================================================================
  // 2. SERVER / COMPANY SIDE: LAPTOP ON CUBOID PEDESTAL
  // =========================================================================
  const laptopStationGroup = new THREE.Group();
  laptopStationGroup.name = 'HawkeyeLaptopStation';
  laptopStationGroup.position.set(0.24, 0, -0.02);
  laptopStationGroup.rotation.y = 0.105;
  stackRoot.add(laptopStationGroup);

  const cubW = 0.54;
  const cubH = 0.84;
  const cubD = 0.38;
  const kickH = 0.03;

  // Recessed shadow-gap toe-kick base
  const kickMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cubW - 0.04, kickH, cubD - 0.04),
    plinthKickMat,
  );
  kickMesh.position.y = kickH * 0.5;
  laptopStationGroup.add(kickMesh);

  // Main matte-white gallery cuboid plinth
  const cuboidMesh = new THREE.Mesh(
    new RoundedBoxGeometry(cubW, cubH - kickH, cubD, 1, 0.003),
    satinWhiteMat,
  );
  cuboidMesh.position.y = kickH + (cubH - kickH) * 0.5;
  laptopStationGroup.add(cuboidMesh);

  // Subtle brushed-metal top trim collar
  const trimMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cubW + 0.004, 0.006, cubD + 0.004),
    brushedMetalMat,
  );
  trimMesh.position.y = cubH - 0.003;
  laptopStationGroup.add(trimMesh);

  // Sleek CNC-machined laptop resting on top of cuboid
  const laptopGroup = new THREE.Group();
  laptopGroup.name = 'HawkeyeServerLaptop';
  laptopGroup.position.set(0, cubH + 0.002, 0.015);
  laptopStationGroup.add(laptopGroup);

  const lapW = 0.4;
  const lapD = 0.27;
  const lapBaseH = 0.013;

  // Laptop lower aluminum chassis
  const lapBase = new THREE.Mesh(
    new RoundedBoxGeometry(lapW, lapBaseH, lapD, 1, 0.002),
    spaceGreyAlumMat,
  );
  lapBase.position.y = lapBaseH * 0.5;
  laptopGroup.add(lapBase);

  // Keyboard well
  const kbMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(lapW * 0.84, lapD * 0.48),
    keyboardMat,
  );
  kbMesh.rotation.x = -Math.PI / 2;
  kbMesh.position.set(0, lapBaseH + 0.0008, -lapD * 0.14);
  laptopGroup.add(kbMesh);

  // Glass trackpad
  const trackpadMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(lapW * 0.34, lapD * 0.28),
    titaniumFrameMat,
  );
  trackpadMesh.rotation.x = -Math.PI / 2;
  trackpadMesh.position.set(0, lapBaseH + 0.0008, lapD * 0.26);
  laptopGroup.add(trackpadMesh);

  // Hinge barrel
  const hingeMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, lapW * 0.68, 20),
    bezelMat,
  );
  hingeMesh.rotation.z = Math.PI / 2;
  hingeMesh.position.set(0, lapBaseH, -lapD * 0.48);
  laptopGroup.add(hingeMesh);

  // Opened display lid (angled ~108 deg)
  const lidH = 0.255;
  const lidD = 0.0065;
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, lapBaseH, -lapD * 0.48);
  lidPivot.rotation.x = -0.34;
  laptopGroup.add(lidPivot);

  const lidShell = new THREE.Mesh(
    new RoundedBoxGeometry(lapW, lidH, lidD, 1, 0.0014),
    spaceGreyAlumMat,
  );
  lidShell.position.set(0, lidH * 0.5, 0);
  lidPivot.add(lidShell);

  const lidBezel = new THREE.Mesh(
    new THREE.PlaneGeometry(lapW - 0.008, lidH - 0.008),
    bezelMat,
  );
  lidBezel.position.set(0, lidH * 0.5, lidD * 0.5 + 0.0006);
  lidPivot.add(lidBezel);

  const lidScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(lapW - 0.022, lidH - 0.026),
    laptopScreenMat,
  );
  lidScreen.position.set(0, lidH * 0.5 + 0.002, lidD * 0.5 + 0.0012);
  lidPivot.add(lidScreen);

  // Merge static sub-meshes sharing materials per stand/pedestal to cut draw calls across all GPUs
  mergeStaticGroupByMaterial(phoneStandGroup);
  mergeStaticGroupByMaterial(laptopStationGroup);

  // Normalize height to config.targetHeight & ground cleanly at y = 0 (preserve exact subPart local coordinates!)
  stackRoot.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(stackRoot);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const scaleFactor = config.targetHeight / Math.max(rawSize.y, 0.0001);
  stackRoot.scale.multiplyScalar(scaleFactor);
  stackRoot.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(stackRoot);
  const scaledSize = scaledBox.getSize(new THREE.Vector3());
  stackRoot.position.set(0, -scaledBox.min.y, 0);

  const wrapper = new THREE.Group();
  wrapper.name = `Product_${config.id}`;
  wrapper.position.set(...config.position);
  wrapper.rotation.y = config.rotationY;
  wrapper.userData.productId = config.id;
  wrapper.userData.size = scaledSize;
  wrapper.add(stackRoot);

  // Tight individual Layer-2 raycast hit-proxies (one on phone, one on laptop — ZERO overlap onto Swap Station!)
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });

  const phoneHitProxy = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.48, 0.28), hitMat);
  phoneHitProxy.position.set(0, 0.74, 0);
  phoneHitProxy.userData.productId = config.id;
  phoneHitProxy.userData.isHitProxy = true;
  phoneHitProxy.layers.set(2);
  phoneStandGroup.add(phoneHitProxy);

  const laptopHitProxy = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.14, 0.42), hitMat);
  laptopHitProxy.position.set(0, 0.57, 0);
  laptopHitProxy.userData.productId = config.id;
  laptopHitProxy.userData.isHitProxy = true;
  laptopHitProxy.layers.set(2);
  laptopStationGroup.add(laptopHitProxy);

  const anchorNode = new THREE.Object3D();
  wrapper.add(anchorNode);

  // Dynamically recenter anchor between phone & laptop whenever subParts move
  const localBox = new THREE.Box3();
  const syncBounds = () => {
    wrapper.updateMatrixWorld(true);
    const invWrapper = wrapper.matrixWorld.clone().invert();
    localBox.makeEmpty();
    const tmpBox = new THREE.Box3();
    const relative = new THREE.Matrix4();
    stackRoot.traverse(obj => {
      if (!obj.isMesh || obj.userData.isHitProxy) return;
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      relative.multiplyMatrices(invWrapper, obj.matrixWorld);
      localBox.union(tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(relative));
    });
    if (!localBox.isEmpty()) {
      const sz = localBox.getSize(new THREE.Vector3());
      const ctr = localBox.getCenter(new THREE.Vector3());
      anchorNode.position.set(ctr.x, localBox.min.y + sz.y * 0.78, ctr.z);
    }
  };
  syncBounds();

  stackRoot.traverse((obj) => {
    if (!obj.isMesh || obj.userData?.isHitProxy) return;
    obj.userData.productId = config.id;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  return {
    entry: {
      config,
      group: wrapper,
      anchorNode,
      syncBounds,
      localBox,
      subParts: {
        laptop: laptopStationGroup,
        phone: phoneStandGroup,
      },
    },
    hitProxies: [phoneHitProxy, laptopHitProxy],
    emissiveRecords: [
      {
        productId: config.id,
        material: phoneScreenMat,
        baseIntensity: 0.92,
        spotBoost: 1.45,
      },
      {
        productId: config.id,
        material: laptopScreenMat,
        baseIntensity: 0.98,
        spotBoost: 1.45,
      },
    ],
    dispose() {
      phoneScreenTex.dispose();
      laptopScreenTex.dispose();
      keyboardTex.dispose();
      stackRoot.traverse((obj) => {
        if (obj.isMesh) obj.geometry?.dispose();
      });
      satinWhiteMat.dispose();
      plinthKickMat.dispose();
      brushedMetalMat.dispose();
      spaceGreyAlumMat.dispose();
      titaniumFrameMat.dispose();
      bezelMat.dispose();
      phoneScreenMat.dispose();
      laptopScreenMat.dispose();
      keyboardMat.dispose();
      phoneHitProxy.geometry.dispose();
      laptopHitProxy.geometry.dispose();
      hitMat.dispose();
    },
  };
}
