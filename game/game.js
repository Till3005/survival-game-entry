(() => {
'use strict';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
canvas.width = 1280;
canvas.height = 800;
canvas.style.cursor = 'crosshair';

for (const id of ['hud', 'wave-banner', 'vignette', 'game-over-screen', 'minimapCanvas']) {
  const el = document.getElementById(id);
  if (el) el.style.display = 'none';
}

const lightCv = document.createElement('canvas');
lightCv.width = 1280;
lightCv.height = 800;
const lctx = lightCv.getContext('2d');

const VIEW_W = 1280, VIEW_H = 800, WORLD = 3200, GRID = 40, DAY_LENGTH = 300, TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const angleDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return Math.abs(d); };
const inRect = (px, py, r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;

const ENEMY_TYPES = {
  zombie: { r: 14, hp: 40, speed: 52, dmg: 8, color: '#c0392b' },
  runner: { r: 11, hp: 20, speed: 108, dmg: 5, color: '#27ae60' },
  brute: { r: 21, hp: 130, speed: 36, dmg: 18, color: '#8e44ad' }
};

const BUILDS = [
  { name: 'Wood Wall', cost: { wood: 10 }, hp: 80, blocks: true },
  { name: 'Stone Wall', cost: { stone: 15 }, hp: 160, blocks: true },
  { name: 'Spikes', cost: { wood: 5, stone: 5 }, hp: 60, blocks: false },
  { name: 'Campfire', cost: { wood: 20, stone: 20 }, hp: 100, blocks: false },
  { name: 'Turret', cost: { wood: 30, stone: 25 }, hp: 120, blocks: true }
];

const START_BTN = { x: VIEW_W / 2 - 110, y: 470, w: 220, h: 58 };
const RESTART_BTN = { x: VIEW_W / 2 - 120, y: 470, w: 240, h: 58 };

let gameState = 'start';
let timeElapsed = 0;
let animT = 0;
let dayTime = 0, day = 1, nightsSurvived = 0, kills = 0, score = 0;
let enemies = [], buildings = [], nodes = [], particles = [], floaties = [], bullets = [];
let occ = new Map();
let cam = { x: 0, y: 0 };
let shake = { t: 0, mag: 0 };
let hurtFlash = 0, bannerT = 0, bannerMain = '', bannerSub = '';
let wasNight = false, swing = 0, attackCd = 0, selectedBuild = 0;
let keys = {};
let mouse = { x: VIEW_W / 2, y: VIEW_H / 2, wx: WORLD / 2, wy: WORLD / 2, down: false };

const player = {
  x: WORLD / 2, y: WORLD / 2, r: 13,
  hp: 100, maxHp: 100, hunger: 100, stamina: 100,
  wood: 20, stone: 5, food: 2,
  sprint: false, face: 0, moving: false
};

const stars = [];
for (let i = 0; i < 150; i++) stars.push({ x: Math.random() * VIEW_W, y: Math.random() * VIEW_H, s: rand(0.6, 2.1), p: Math.random() * TAU });

function makeNode(type, x, y) {
  if (type === 'tree') return { type, x, y, r: 22, hp: 36, maxHp: 36, dead: false, respawn: 0, seed: Math.random() * TAU };
  if (type === 'rock') {
    const n = 7 + Math.floor(Math.random() * 3), R = rand(13, 20), pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, rr = R * rand(0.75, 1.15);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.8]);
    }
    return { type, x, y, r: R + 4, hp: 48, maxHp: 48, dead: false, respawn: 0, pts, seed: Math.random() * TAU };
  }
  return { type: 'bush', x, y, r: 15, ready: true, cd: 0, seed: Math.random() * TAU };
}

function genNodes() {
  const arr = [], used = new Set();
  const trySpot = () => {
    for (let t = 0; t < 30; t++) {
      const x = rand(70, WORLD - 70), y = rand(70, WORLD - 70);
      if (dist(x, y, WORLD / 2, WORLD / 2) < 260) continue;
      const k = Math.floor(x / GRID) + ',' + Math.floor(y / GRID);
      if (used.has(k)) continue;
      used.add(k);
      return { x, y };
    }
    return null;
  };
  for (let i = 0; i < 95; i++) { const s = trySpot(); if (s) arr.push(makeNode('tree', s.x, s.y)); }
  for (let i = 0; i < 55; i++) { const s = trySpot(); if (s) arr.push(makeNode('rock', s.x, s.y)); }
  for (let i = 0; i < 38; i++) { const s = trySpot(); if (s) arr.push(makeNode('bush', s.x, s.y)); }
  return arr;
}

function addBuilding(bi, gx, gy) {
  const def = BUILDS[bi], k = gx + ',' + gy;
  if (occ.has(k) || gx < 0 || gy < 0 || gx >= WORLD / GRID || gy >= WORLD / GRID) return null;
  const b = { bi, type: def, gx, gy, x: (gx + 0.5) * GRID, y: (gy + 0.5) * GRID, hp: def.hp, maxHp: def.hp, cd: 0, flash: 0, angle: 0, dead: false };
  occ.set(k, b);
  buildings.push(b);
  return b;
}

const canAfford = cost => (cost.wood || 0) <= player.wood && (cost.stone || 0) <= player.stone;
const pay = cost => { player.wood -= cost.wood || 0; player.stone -= cost.stone || 0; };
const costStr = cost => [cost.wood ? cost.wood + 'W' : '', cost.stone ? cost.stone + 'S' : ''].filter(Boolean).join(' ');

function floaty(x, y, txt, color) {
  floaties.push({ x, y, txt, color, t: 1 });
  if (floaties.length > 80) floaties.shift();
}

function burst(x, y, color, n, spd) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = rand(spd * 0.3, spd);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: rand(0.3, 0.7), color, sz: rand(1.5, 3.5) });
  }
  if (particles.length > 400) particles.splice(0, particles.length - 400);
}

function mkEnemy(type, scale) {
  const t = ENEMY_TYPES[type];
  return {
    type, x: 0, y: 0, r: t.r, hp: t.hp * scale, maxHp: t.hp * scale,
    speed: t.speed * rand(0.9, 1.1), dmg: t.dmg, color: t.color,
    flash: 0, hitCd: rand(0, 0.5), spikeT: 0, dead: false
  };
}

function spawnWave() {
  const n = day, scale = 1 + (n - 1) * 0.15, list = [];
  const z = 3 + (n - 1) * 2;
  const r = n >= 2 ? (n - 1) * 2 : 0;
  const br = n >= 3 ? n - 2 : 0;
  for (let i = 0; i < z; i++) list.push(mkEnemy('zombie', scale));
  for (let i = 0; i < r; i++) list.push(mkEnemy('runner', scale));
  for (let i = 0; i < br; i++) list.push(mkEnemy('brute', scale));
  for (const e of list) {
    const a = Math.random() * TAU, d = rand(650, 1050);
    e.x = clamp(player.x + Math.cos(a) * d, 40, WORLD - 40);
    e.y = clamp(player.y + Math.sin(a) * d, 40, WORLD - 40);
    enemies.push(e);
  }
}

function init() {
  dayTime = 0; day = 1; nightsSurvived = 0; kills = 0; score = 0;
  enemies = []; buildings = []; particles = []; floaties = []; bullets = [];
  occ = new Map();
  nodes = genNodes();
  player.x = WORLD / 2; player.y = WORLD / 2;
  player.maxHp = 100; player.hp = 100; player.hunger = 100; player.stamina = 100;
  player.wood = 20; player.stone = 5; player.food = 2;
  player.sprint = false;
  swing = 0; attackCd = 0; wasNight = false; bannerT = 0; hurtFlash = 0;
  shake.t = 0; selectedBuild = 0;
  cam.x = clamp(player.x - VIEW_W / 2, 0, WORLD - VIEW_W);
  cam.y = clamp(player.y - VIEW_H / 2, 0, WORLD - VIEW_H);
}

function hitEnemy(e, dmg, kx, ky) {
  if (e.dead) return;
  e.hp -= dmg;
  e.flash = 0.14;
  e.x += kx; e.y += ky;
  floaty(e.x, e.y - e.r - 4, '-' + Math.round(dmg), '#ffd35a');
  burst(e.x, e.y, '#d63c2f', 5, 130);
  if (e.hp <= 0) { e.dead = true; kills++; burst(e.x, e.y, e.color, 16, 200); }
}

function hitNode(n) {
  if (n.type === 'tree') {
    n.hp -= 12;
    player.wood += 2;
    floaty(n.x, n.y - 24, '+2 wood', '#c9a06a');
    burst(n.x, n.y - 14, '#3b8039', 6, 120);
    if (n.hp <= 0) {
      n.dead = true; n.respawn = rand(70, 140);
      player.wood += 4;
      floaty(n.x, n.y - 30, '+4 wood', '#c9a06a');
      burst(n.x, n.y - 12, '#2e6b2f', 14, 180);
    }
  } else if (n.type === 'rock') {
    n.hp -= 12;
    player.stone += 2;
    floaty(n.x, n.y - 20, '+2 stone', '#cfd8dc');
    burst(n.x, n.y, '#9aa5ae', 6, 130);
    if (n.hp <= 0) {
      n.dead = true; n.respawn = rand(80, 150);
      player.stone += 3;
      floaty(n.x, n.y - 26, '+3 stone', '#cfd8dc');
      burst(n.x, n.y, '#8d99a6', 14, 190);
    }
  } else if (n.type === 'bush') {
    if (n.ready) {
      n.ready = false; n.cd = rand(25, 40);
      player.food += 3;
      floaty(n.x, n.y - 18, '+3 food', '#ff6b6b');
      burst(n.x, n.y - 6, '#d63031', 8, 110);
    } else {
      floaty(n.x, n.y - 18, '...', '#99aabb');
    }
  }
}

function doAttack() {
  if (attackCd > 0) return;
  attackCd = 0.45;
  swing = 0.22;
  player.stamina = Math.max(0, player.stamina - 6);
  const reach = 58, halfArc = 1.0;
  for (const e of enemies) {
    const a = Math.atan2(e.y - player.y, e.x - player.x);
    if (dist(player.x, player.y, e.x, e.y) < reach + e.r && angleDiff(a, player.face) < halfArc) {
      hitEnemy(e, 22, Math.cos(a) * 14, Math.sin(a) * 14);
    }
  }
  for (const n of nodes) {
    if (n.dead) continue;
    const a = Math.atan2(n.y - player.y, n.x - player.x);
    if (dist(player.x, player.y, n.x, n.y) < reach + n.r && angleDiff(a, player.face) < halfArc) hitNode(n);
  }
}

function damagePlayer(dmg) {
  player.hp -= dmg;
  hurtFlash = 0.5;
  shake.t = 0.3;
  shake.mag = 9;
  floaty(player.x, player.y - 22, '-' + Math.round(dmg), '#ff5a4e');
  burst(player.x, player.y, '#c0392b', 8, 150);
  if (player.hp <= 0) die();
}

function damageBuilding(b, dmg) {
  b.hp -= dmg;
  const col = b.bi === 1 ? '#9aa5ae' : '#a5794e';
  burst(b.x, b.y, col, 6, 120);
  floaty(b.x, b.y - 26, '-' + Math.round(dmg), '#eeeeee');
  if (b.hp <= 0) {
    b.dead = true;
    occ.delete(b.gx + ',' + b.gy);
    burst(b.x, b.y, col, 16, 200);
    floaty(b.x, b.y - 34, 'Destroyed!', '#ff5a4e');
  }
}

function die() {
  player.hp = 0;
  score = nightsSurvived * 100 + kills * 10;
  gameState = 'gameover';
  burst(player.x, player.y, '#e74c3c', 30, 260);
  shake.t = 0.5;
  shake.mag = 14;
}

function eat() {
  if (player.food <= 0) { floaty(player.x, player.y - 24, 'No food!', '#ff5a4e'); return; }
  let near = false;
  for (const b of buildings) if (b.bi === 3 && dist(b.x, b.y, player.x, player.y) < 130) { near = true; break; }
  player.food--;
  if (near) {
    player.hunger = Math.min(100, player.hunger + 45);
    player.hp = Math.min(player.maxHp, player.hp + 15);
    floaty(player.x, player.y - 24, 'Cooked! +45', '#f39c12');
  } else {
    player.hunger = Math.min(100, player.hunger + 30);
    player.hp = Math.min(player.maxHp, player.hp + 5);
    floaty(player.x, player.y - 24, '+30 food', '#ff6b6b');
  }
}

function placeBuilding() {
  const def = BUILDS[selectedBuild];
  const gx = Math.floor(mouse.wx / GRID), gy = Math.floor(mouse.wy / GRID);
  if (occ.has(gx + ',' + gy)) { floaty(mouse.wx, mouse.wy, 'Blocked', '#99aabb'); return; }
  if (!canAfford(def.cost)) { floaty(mouse.wx, mouse.wy, 'Not enough resources', '#ff5a4e'); return; }
  const rx = gx * GRID, ry = gy * GRID;
  const cx = clamp(player.x, rx, rx + GRID), cy = clamp(player.y, ry, ry + GRID);
  if (dist(player.x, player.y, cx, cy) < player.r + 3) { floaty(mouse.wx, mouse.wy, 'Too close', '#ff5a4e'); return; }
  pay(def.cost);
  addBuilding(selectedBuild, gx, gy);
  burst((gx + 0.5) * GRID, (gy + 0.5) * GRID, '#d9c9a3', 8, 110);
}

function resolveBuildingCollision(ent) {
  const gx = Math.floor(ent.x / GRID), gy = Math.floor(ent.y / GRID);
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const b = occ.get((gx + ox) + ',' + (gy + oy));
      if (!b || !b.type.blocks || b.dead) continue;
      const rx = b.gx * GRID, ry = b.gy * GRID;
      const cx = clamp(ent.x, rx, rx + GRID), cy = clamp(ent.y, ry, ry + GRID);
      const dx = ent.x - cx, dy = ent.y - cy, d2 = dx * dx + dy * dy;
      if (d2 < ent.r * ent.r && d2 > 0.0001) {
        const d = Math.sqrt(d2), push = ent.r - d;
        ent.x += (dx / d) * push;
        ent.y += (dy / d) * push;
      }
    }
  }
}

function updatePlayer(dt) {
  let mx = 0, my = 0;
  if (keys['w'] || keys['arrowup']) my -= 1;
  if (keys['s'] || keys['arrowdown']) my += 1;
  if (keys['a'] || keys['arrowleft']) mx -= 1;
  if (keys['d'] || keys['arrowright']) mx += 1;
  player.moving = !!(mx || my);
  const wantSprint = !!(keys['shift'] && player.moving && player.stamina > 1);
  player.sprint = wantSprint;
  const sp = wantSprint ? 300 : 185;
  if (player.moving) {
    const l = Math.hypot(mx, my);
    player.x += (mx / l) * sp * dt;
    player.y += (my / l) * sp * dt;
  }
  player.x = clamp(player.x, player.r, WORLD - player.r);
  player.y = clamp(player.y, player.r, WORLD - player.r);
  resolveBuildingCollision(player);
  player.face = Math.atan2(mouse.wy - player.y, mouse.wx - player.x);
  if (wantSprint) player.stamina = Math.max(0, player.stamina - 20 * dt);
  else player.stamina = Math.min(100, player.stamina + 15 * dt);
  player.hunger = Math.max(0, player.hunger - (0.3 + (wantSprint ? 0.5 : 0)) * dt);
  if (player.hunger <= 0) {
    player.hp -= 2 * dt;
    if (player.hp <= 0) die();
  } else if (player.hunger > 50 && player.hp < player.maxHp) {
    player.hp = Math.min(player.maxHp, player.hp + 0.8 * dt);
  }
  attackCd -= dt;
  if ((mouse.down || keys[' ']) && attackCd <= 0) doAttack();
  swing -= dt;
}

function updateNodes(dt) {
  for (const n of nodes) {
    if (n.dead) {
      n.respawn -= dt;
      if (n.respawn <= 0) { n.dead = false; if (n.maxHp) n.hp = n.maxHp; }
    } else if (n.type === 'bush' && !n.ready) {
      n.cd -= dt;
      if (n.cd <= 0) n.ready = true;
    }
  }
}

function updateEnemies(dt) {
  for (const e of enemies) {
    e.flash -= dt;
    e.hitCd -= dt;
    e.spikeT -= dt;
    const gx = Math.floor(e.x / GRID), gy = Math.floor(e.y / GRID);
    let targetBuilding = null;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const b = occ.get((gx + ox) + ',' + (gy + oy));
        if (!b || !b.type.blocks || b.dead) continue;
        const rx = b.gx * GRID, ry = b.gy * GRID;
        const cx = clamp(e.x, rx, rx + GRID), cy = clamp(e.y, ry, ry + GRID);
        if (dist(e.x, e.y, cx, cy) < e.r + 8) targetBuilding = b;
      }
    }
    if (targetBuilding && e.hitCd <= 0) {
      e.hitCd = 1.0;
      damageBuilding(targetBuilding, e.dmg);
    }
    if (e.spikeT <= 0) {
      const b = occ.get(gx + ',' + gy);
      if (b && !b.dead && b.bi === 2) { hitEnemy(e, 9, 0, 0); e.spikeT = 0.5; }
    }
    let ax = player.x - e.x, ay = player.y - e.y;
    if (targetBuilding) { ax = targetBuilding.x - e.x; ay = targetBuilding.y - e.y; }
    const d = Math.hypot(ax, ay) || 1;
    e.x += (ax / d) * e.speed * dt;
    e.y += (ay / d) * e.speed * dt;
    resolveBuildingCollision(e);
    if (!targetBuilding && dist(e.x, e.y, player.x, player.y) < e.r + player.r + 8 && e.hitCd <= 0) {
      e.hitCd = 1.0;
      damagePlayer(e.dmg);
    }
  }
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i];
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j];
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r - 4, d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.001) {
        const d = Math.sqrt(d2), push = ((rr - d) / d) * 0.5;
        a.x -= dx * push; a.y -= dy * push;
        b.x += dx * push; b.y += dy * push;
      }
    }
  }
  enemies = enemies.filter(e => !e.dead);
}

function updateBuildings(dt) {
  for (const b of buildings) {
    if (b.dead) continue;
    if (b.bi === 4) {
      b.cd -= dt;
      b.flash -= dt;
      let best = null, bd = 270;
      for (const e of enemies) {
        const d = dist(b.x, b.y, e.x, e.y);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) {
        b.angle = Math.atan2(best.y - b.y, best.x - b.x);
        if (b.cd <= 0) {
          b.cd = 0.9;
          b.flash = 0.09;
          bullets.push({ x: b.x + Math.cos(b.angle) * 18, y: b.y + Math.sin(b.angle) * 18, vx: Math.cos(b.angle) * 640, vy: Math.sin(b.angle) * 640, life: 0.6, dmg: 14 });
        }
      }
    } else if (b.bi === 3) {
      const t = dayTime / DAY_LENGTH;
      if (t >= 0.45 && player.hp < player.maxHp && dist(b.x, b.y, player.x, player.y) < 130) {
        player.hp = Math.min(player.maxHp, player.hp + 3 * dt);
      }
    }
  }
  buildings = buildings.filter(b => !b.dead);
}

function updateBullets(dt) {
  for (const bl of bullets) {
    bl.life -= dt;
    bl.x += bl.vx * dt;
    bl.y += bl.vy * dt;
    for (const e of enemies) {
      if (!e.dead && dist(bl.x, bl.y, e.x, e.y) < e.r + 4) {
        hitEnemy(e, bl.dmg, bl.vx * 0.01, bl.vy * 0.01);
        bl.life = 0;
        break;
      }
    }
  }
  bullets = bullets.filter(b => b.life > 0);
}

function updateParticles(dt) {
  for (const p of particles) {
    p.life -= dt;
    p.vy += 260 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  particles = particles.filter(p => p.life > 0);
  for (const f of floaties) { f.t -= 1.1 * dt; f.y -= 42 * dt; }
  floaties = floaties.filter(f => f.t > 0);
}

function update(dt) {
  dayTime += dt;
  if (dayTime >= DAY_LENGTH) {
    dayTime -= DAY_LENGTH;
    nightsSurvived++;
    day++;
    bannerT = 4;
    bannerMain = 'DAWN';
    bannerSub = 'Night ' + nightsSurvived + ' survived!  +' + (nightsSurvived * 100) + ' pts';
  }
  const t = dayTime / DAY_LENGTH;
  const nightNow = t >= 0.55 && t < 0.93;
  if (nightNow && !wasNight) {
    wasNight = true;
    bannerT = 4;
    bannerMain = 'NIGHT FALLS';
    bannerSub = 'Wave ' + day + ': the horde approaches!';
    spawnWave();
  }
  if (t < 0.45) wasNight = false;
  mouse.wx = mouse.x + cam.x;
  mouse.wy = mouse.y + cam.y;
  updatePlayer(dt);
  if (gameState !== 'playing') return;
  updateNodes(dt);
  updateEnemies(dt);
  updateBuildings(dt);
  updateBullets(dt);
  updateParticles(dt);
  cam.x = clamp(player.x - VIEW_W / 2, 0, WORLD - VIEW_W);
  cam.y = clamp(player.y - VIEW_H / 2, 0, WORLD - VIEW_H);
  shake.t -= dt;
  hurtFlash -= dt;
  bannerT -= dt;
}

function inView(x, y, m) {
  return x > cam.x - m && x < cam.x + VIEW_W + m && y > cam.y - m && y < cam.y + VIEW_H + m;
}

function drawGrass() {
  const x0 = Math.max(0, Math.floor(cam.x / GRID)), y0 = Math.max(0, Math.floor(cam.y / GRID));
  const x1 = Math.min(WORLD / GRID - 1, Math.ceil((cam.x + VIEW_W) / GRID));
  const y1 = Math.min(WORLD / GRID - 1, Math.ceil((cam.y + VIEW_H) / GRID));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      ctx.fillStyle = ((tx + ty) & 1) ? '#48894a' : '#3f7a3e';
      ctx.fillRect(tx * GRID, ty * GRID, GRID, GRID);
    }
  }
}

function drawNodes() {
  for (const n of nodes) {
    if (!inView(n.x, n.y, 60)) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(n.x + 3, n.y + n.r * 0.55, n.r * 0.8, n.r * 0.35, 0, 0, TAU);
    ctx.fill();
    if (n.type === 'tree') {
      if (n.dead) {
        ctx.fillStyle = '#6b4a2b';
        ctx.beginPath(); ctx.arc(n.x, n.y + 6, 8, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#4e361e'; ctx.lineWidth = 2; ctx.stroke();
        continue;
      }
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(n.x - 5, n.y - 4, 10, 20);
      ctx.fillStyle = '#2e6b2f';
      ctx.beginPath(); ctx.arc(n.x, n.y - 10, 22, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3b8039';
      ctx.beginPath(); ctx.arc(n.x - 8, n.y - 16, 14, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4d9a46';
      ctx.beginPath(); ctx.arc(n.x + 8, n.y - 14, 12, 0, TAU); ctx.fill();
      ctx.fillStyle = '#63b25a';
      ctx.beginPath(); ctx.arc(n.x - 2, n.y - 22, 8, 0, TAU); ctx.fill();
    } else if (n.type === 'rock') {
      if (n.dead) {
        ctx.fillStyle = '#6f7a84';
        ctx.beginPath(); ctx.arc(n.x, n.y, 6, 0, TAU); ctx.fill();
        continue;
      }
      ctx.fillStyle = '#8d99a6';
      ctx.beginPath();
      ctx.moveTo(n.x + n.pts[0][0], n.y + n.pts[0][1]);
      for (let i = 1; i < n.pts.length; i++) ctx.lineTo(n.x + n.pts[i][0], n.y + n.pts[i][1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5f6a74';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      ctx.moveTo(n.x + n.pts[0][0] * 0.55 - 2, n.y + n.pts[0][1] * 0.55 - 4);
      for (let i = 1; i < n.pts.length; i++) ctx.lineTo(n.x + n.pts[i][0] * 0.55 - 2, n.y + n.pts[i][1] * 0.55 - 4);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#2f7a35';
      ctx.beginPath(); ctx.arc(n.x - 6, n.y - 2, 9, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(n.x + 6, n.y - 2, 9, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(n.x, n.y - 6, 10, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3f9440';
      ctx.beginPath(); ctx.arc(n.x, n.y - 4, 7, 0, TAU); ctx.fill();
      if (n.ready) {
        ctx.fillStyle = '#d63031';
        for (let i = 0; i < 5; i++) {
          const a = n.seed + i * 1.256;
          ctx.beginPath();
          ctx.arc(n.x + Math.cos(a) * 9, n.y - 3 + Math.sin(a) * 6, 2.4, 0, TAU);
          ctx.fill();
        }
      }
    }
  }
}

function drawBuildings() {
  for (const b of buildings) {
    if (!inView(b.x, b.y, 50)) continue;
    const x = b.gx * GRID, y = b.gy * GRID;
    if (b.bi === 0) {
      ctx.fillStyle = '#8a6238';
      ctx.fillRect(x + 2, y + 2, GRID - 4, GRID - 4);
      ctx.strokeStyle = '#5e4225';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, GRID - 4, GRID - 4);
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 14); ctx.lineTo(x + GRID - 2, y + 14);
      ctx.moveTo(x + 2, y + 26); ctx.lineTo(x + GRID - 2, y + 26);
      ctx.stroke();
    } else if (b.bi === 1) {
      ctx.fillStyle = '#7d8894';
      ctx.fillRect(x + 2, y + 2, GRID - 4, GRID - 4);
      ctx.fillStyle = '#98a4ae';
      ctx.fillRect(x + 5, y + 5, GRID - 10, 6);
      ctx.strokeStyle = '#4f5860';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, GRID - 4, GRID - 4);
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 20); ctx.lineTo(x + GRID - 2, y + 20);
      ctx.moveTo(x + GRID / 2, y + 20); ctx.lineTo(x + GRID / 2, y + GRID - 2);
      ctx.stroke();
    } else if (b.bi === 2) {
      ctx.fillStyle = '#3a3f44';
      ctx.fillRect(x + 4, y + 4, GRID - 8, GRID - 8);
      ctx.fillStyle = '#b8c2ca';
      ctx.strokeStyle = '#6d767e';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const bx = x + 12 + (i % 2) * 16, by = y + 12 + Math.floor(i / 2) * 16;
        ctx.beginPath();
        ctx.moveTo(bx - 6, by + 6);
        ctx.lineTo(bx, by - 8);
        ctx.lineTo(bx + 6, by + 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (b.bi === 3) {
      ctx.fillStyle = '#5c5f63';
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        ctx.beginPath();
        ctx.arc(b.x + Math.cos(a) * 14, b.y + Math.sin(a) * 14, 4, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = '#6b4a2b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(b.x - 9, b.y + 5); ctx.lineTo(b.x + 9, b.y - 5);
      ctx.moveTo(b.x - 9, b.y - 5); ctx.lineTo(b.x + 9, b.y + 5);
      ctx.stroke();
      const fl = Math.sin(animT * 12 + b.gx * 3) * 2;
      ctx.fillStyle = '#f39c12';
      ctx.beginPath();
      ctx.moveTo(b.x - 7, b.y - 2);
      ctx.quadraticCurveTo(b.x - 4, b.y - 16 - fl, b.x, b.y - 22 - fl);
      ctx.quadraticCurveTo(b.x + 4, b.y - 14 - fl, b.x + 7, b.y - 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fdebd0';
      ctx.beginPath();
      ctx.moveTo(b.x - 3, b.y - 2);
      ctx.quadraticCurveTo(b.x, b.y - 10 - fl, b.x + 3, b.y - 2);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#4a545e';
      ctx.beginPath(); ctx.arc(b.x, b.y, 15, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#2d343b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      ctx.fillStyle = '#39424b';
      ctx.fillRect(4, -3, 18, 6);
      if (b.flash > 0) {
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.arc(24, 0, 7 + Math.random() * 4, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#6d7883';
      ctx.beginPath(); ctx.arc(b.x, b.y, 6, 0, TAU); ctx.fill();
    }
    if (b.hp < b.maxHp) hpBar(b.x, y - 8, 30, 4, b.hp / b.maxHp);
  }
}

function drawEnemies() {
  for (const e of enemies) {
    if (!inView(e.x, e.y, 40)) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.r * 0.8, e.r * 0.9, e.r * 0.4, 0, 0, TAU);
    ctx.fill();
    const a = Math.atan2(player.y - e.y, player.x - e.x);
    const px = Math.cos(a), py = Math.sin(a);
    ctx.fillStyle = e.color;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (e.flash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + Math.min(1, e.flash * 6) + ')';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = e.type === 'brute' ? '#ff9f43' : '#ffe9e9';
    const er = e.r * 0.5;
    ctx.beginPath(); ctx.arc(e.x + px * er - py * 5, e.y + py * er + px * 5, 2.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(e.x + px * er + py * 5, e.y + py * er - px * 5, 2.5, 0, TAU); ctx.fill();
    if (e.hp < e.maxHp) hpBar(e.x, e.y - e.r - 8, e.r * 2, 4, e.hp / e.maxHp);
  }
}

function drawPlayer() {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(player.x, player.y + 11, 11, 5, 0, 0, TAU);
  ctx.fill();
  if (swing > 0) {
    const pr = 1 - swing / 0.22;
    const a0 = player.face - 1.0, a1 = a0 + pr * 2.0;
    ctx.fillStyle = 'rgba(255,250,230,0.16)';
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.arc(player.x, player.y, 58, a0, a1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,230,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(player.x, player.y, 58, a1 - 0.18, a1);
    ctx.stroke();
  }
  ctx.fillStyle = '#e0aa6e';
  ctx.beginPath(); ctx.arc(player.x, player.y, player.r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#7c5a33';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  const ha = player.face + (swing > 0 ? (1 - swing / 0.22) * 2.0 - 1.0 : 0.4);
  const hx = player.x + Math.cos(ha) * 26, hy = player.y + Math.sin(ha) * 26;
  ctx.strokeStyle = '#6b4a2b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(player.x + Math.cos(ha) * 8, player.y + Math.sin(ha) * 8);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.strokeStyle = '#9aa4ad';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - Math.sin(ha) * 6, hy + Math.cos(ha) * 6);
  ctx.lineTo(hx + Math.cos(ha) * 7 - Math.sin(ha) * 6, hy + Math.sin(ha) * 7 + Math.cos(ha) * 6);
  ctx.stroke();
}

function drawBullets() {
  ctx.strokeStyle = '#ffd35a';
  ctx.lineWidth = 2;
  for (const bl of bullets) {
    ctx.beginPath();
    ctx.moveTo(bl.x - bl.vx * 0.015, bl.y - bl.vy * 0.015);
    ctx.lineTo(bl.x, bl.y);
    ctx.stroke();
  }
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / 0.7, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.sz, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloaties() {
  ctx.textAlign = 'center';
  ctx.font = 'bold 13px monospace';
  for (const f of floaties) {
    ctx.globalAlpha = clamp(f.t * 2, 0, 1);
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeText(f.txt, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.txt, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function darkness() {
  const t = dayTime / DAY_LENGTH;
  return clamp(smooth(0.45, 0.56, t) - smooth(0.93, 1.0, t), 0, 1);
}

function drawDarkness() {
  const d = darkness();
  if (d <= 0.01) return;
  lctx.globalCompositeOperation = 'source-over';
  lctx.clearRect(0, 0, VIEW_W, VIEW_H);
  lctx.fillStyle = 'rgba(8,10,30,' + (0.78 * d) + ')';
  lctx.fillRect(0, 0, VIEW_W, VIEW_H);
  lctx.globalCompositeOperation = 'destination-out';
  const lights = [{ x: player.x - cam.x, y: player.y - cam.y, r: 130 }];
  for (const b of buildings) {
    if (b.bi === 3 && inView(b.x, b.y, 200)) {
      lights.push({ x: b.x - cam.x, y: b.y - cam.y, r: 180 + Math.sin(animT * 8 + b.gx) * 6 });
    }
  }
  for (const L of lights) {
    const g = lctx.createRadialGradient(L.x, L.y, L.r * 0.15, L.x, L.y, L.r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    lctx.fillStyle = g;
    lctx.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
  }
  ctx.drawImage(lightCv, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  for (const b of buildings) {
    if (b.bi === 3 && inView(b.x, b.y, 200)) {
      const x = b.x - cam.x, y = b.y - cam.y;
      const g = ctx.createRadialGradient(x, y, 10, x, y, 170);
      g.addColorStop(0, 'rgba(255,150,50,' + (0.22 * d) + ')');
      g.addColorStop(1, 'rgba(255,150,50,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 170, y - 170, 340, 340);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawSky() {
  const d = darkness();
  if (d <= 0.02) return;
  for (const s of stars) {
    const a = d * (0.45 + 0.55 * Math.abs(Math.sin(animT * 1.5 + s.p)));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#e8f0ff';
    ctx.fillRect(s.x, s.y, s.s, s.s);
  }
  ctx.globalAlpha = d;
  ctx.fillStyle = '#f4f1de';
  ctx.beginPath();
  ctx.arc(VIEW_W - 170, 110, 34, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(200,205,225,0.35)';
  ctx.beginPath(); ctx.arc(VIEW_W - 182, 100, 8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(VIEW_W - 158, 122, 6, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}

function hpBar(x, y, w, h, f) {
  f = clamp(f, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = f > 0.5 ? '#6ecb63' : f > 0.25 ? '#f1c40f' : '#e74c3c';
  ctx.fillRect(x - w / 2, y, w * f, h);
}

function statBar(x, y, w, h, f, color, label, text) {
  ctx.fillStyle = 'rgba(10,14,10,0.65)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x + 2, y + 2, (w - 4) * clamp(f, 0, 1), h - 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, x + 8, y + h / 2 + 4);
  ctx.textAlign = 'right';
  ctx.fillText(text, x + w - 8, y + h / 2 + 4);
}

function phaseName() {
  const t = dayTime / DAY_LENGTH;
  if (t < 0.08) return 'Morning';
  if (t < 0.45) return 'Day';
  if (t < 0.55) return 'Dusk';
  if (t < 0.93) return 'Night';
  return 'Dawn';
}

function drawHUD() {
  const t = dayTime / DAY_LENGTH;
  statBar(20, 20, 210, 18, player.hp / player.maxHp, '#e74c3c', 'HP', Math.ceil(player.hp) + '/' + player.maxHp);
  statBar(20, 44, 210, 13, player.stamina / 100, '#f1c40f', 'Stamina', Math.ceil(player.stamina) + '/100');
  statBar(20, 63, 210, 13, player.hunger / 100, '#e67e22', 'Hunger', Math.ceil(player.hunger) + '/100');

  ctx.textAlign = 'center';
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillText('DAY ' + day, VIEW_W / 2 + 1, 31);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('DAY ' + day, VIEW_W / 2, 30);
  ctx.font = '13px monospace';
  const ph = phaseName();
  ctx.fillStyle = ph === 'Night' ? '#ff8a7a' : ph === 'Dusk' ? '#f5b041' : '#d5e8d5';
  ctx.fillText(ph, VIEW_W / 2, 48);
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = '#ffd35a';
  ctx.fillText('SCORE ' + (nightsSurvived * 100 + kills * 10), VIEW_W / 2, 68);
  if (t >= 0.55 && t < 0.93) {
    ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#ff5a4e';
    ctx.fillText('Enemies: ' + enemies.length, VIEW_W / 2, 88);
  }

  const ix = VIEW_W - 130, iy = 24;
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(ix - 12, iy - 14, 128, 76);
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(ix, iy - 6, 14, 10);
  ctx.fillStyle = '#a5794e';
  ctx.fillRect(ix, iy - 3, 14, 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(player.wood), ix + 24, iy + 4);
  ctx.fillStyle = '#8d99a6';
  ctx.beginPath();
  ctx.moveTo(ix + 7, iy + 14); ctx.lineTo(ix + 14, iy + 20); ctx.lineTo(ix + 4, iy + 26); ctx.lineTo(ix, iy + 18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(player.stone), ix + 24, iy + 26);
  ctx.fillStyle = '#d63031';
  ctx.beginPath(); ctx.arc(ix + 7, iy + 40, 6, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#2f7a35';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ix + 7, iy + 34); ctx.lineTo(ix + 10, iy + 30); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(player.food), ix + 24, iy + 46);

  const slotW = 132, slotH = 56, gap = 8;
  const total = 5 * slotW + 4 * gap;
  const sx = VIEW_W / 2 - total / 2, sy = VIEW_H - 74;
  for (let i = 0; i < 5; i++) {
    const x = sx + i * (slotW + gap);
    const def = BUILDS[i];
    const afford = canAfford(def.cost);
    ctx.globalAlpha = afford ? 1 : 0.55;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, sy, slotW, slotH);
    ctx.strokeStyle = i === selectedBuild ? '#ffd35a' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = i === selectedBuild ? 3 : 1;
    ctx.strokeRect(x + 1, sy + 1, slotW - 2, slotH - 2);
    ctx.textAlign = 'center';
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('[' + (i + 1) + '] ' + def.name, x + slotW / 2, sy + 17);
    ctx.font = '11px monospace';
    ctx.fillStyle = afford ? '#c9e4c9' : '#ff8a7a';
    ctx.fillText(costStr(def.cost), x + slotW / 2, sy + 36);
    ctx.globalAlpha = 1;
  }

  const S = 150, mx = VIEW_W - S - 15, my = VIEW_H - S - 15, sc = S / WORLD;
  ctx.fillStyle = 'rgba(8,12,10,0.72)';
  ctx.fillRect(mx, my, S, S);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(mx + 0.5, my + 0.5, S, S);
  for (const n of nodes) {
    if (n.dead) continue;
    ctx.fillStyle = n.type === 'tree' ? '#2e6b2f' : n.type === 'rock' ? '#7d8894' : '#e84393';
    ctx.fillRect(mx + n.x * sc - 1, my + n.y * sc - 1, 2, 2);
  }
  for (const b of buildings) {
    ctx.fillStyle = b.bi === 3 ? '#f39c12' : b.bi === 4 ? '#f1c40f' : '#cfd8dc';
    ctx.fillRect(mx + b.x * sc - 1.5, my + b.y * sc - 1.5, 3, 3);
  }
  ctx.fillStyle = '#e74c3c';
  for (const e of enemies) {
    ctx.beginPath();
    ctx.arc(mx + e.x * sc, my + e.y * sc, 2, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(mx + player.x * sc, my + player.y * sc, 2.5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.strokeRect(mx + cam.x * sc, my + cam.y * sc, VIEW_W * sc, VIEW_H * sc);
}

function drawBanner() {
  if (bannerT <= 0) return;
  const a = clamp((4 - bannerT) / 0.35, 0, 1) * clamp(bannerT / 0.6, 0, 1);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.font = 'bold 46px monospace';
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = 7;
  ctx.strokeText(bannerMain, VIEW_W / 2, 190);
  ctx.fillStyle = bannerMain === 'DAWN' ? '#ffd35a' : '#ff5a4e';
  ctx.fillText(bannerMain, VIEW_W / 2, 190);
  ctx.font = '16px monospace';
  ctx.lineWidth = 4;
  ctx.strokeText(bannerSub, VIEW_W / 2, 222);
  ctx.fillStyle = '#eeeeee';
  ctx.fillText(bannerSub, VIEW_W / 2, 222);
  ctx.restore();
}

function drawHurtVignette() {
  const a = clamp(hurtFlash, 0, 0.6);
  const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.3, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.75);
  g.addColorStop(0, 'rgba(200,20,20,0)');
  g.addColorStop(1, 'rgba(200,20,20,' + a + ')');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawStart() {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#0a130c');
  g.addColorStop(0.6, '#12281a');
  g.addColorStop(1, '#0a130c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  for (const s of stars) {
    ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(animT * 1.5 + s.p));
    ctx.fillStyle = '#e8f0ff';
    ctx.fillRect(s.x, s.y, s.s, s.s);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.font = 'bold 84px monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillText('OUTLAST', VIEW_W / 2 + 4, 250 + 4);
  ctx.fillStyle = '#ffd35a';
  ctx.fillText('OUTLAST', VIEW_W / 2, 250);
  ctx.font = '18px monospace';
  ctx.fillStyle = '#cfe6cf';
  ctx.fillText('Gather by day. Build by dusk. Survive the night.', VIEW_W / 2, 300);
  ctx.font = '14px monospace';
  ctx.fillStyle = '#9fc39f';
  const lines = [
    'WASD — Move      Shift — Sprint      Mouse — Aim',
    'Click / Space — Attack      F — Eat food',
    '1-5 — Select building      Right-click — Place',
    'Walls block. Spikes stab. Campfires heal & cook. Turrets shoot.',
    'Survive the night waves: zombies, runners, brutes.'
  ];
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], VIEW_W / 2, 350 + i * 22);
  const hov = inRect(mouse.x, mouse.y, START_BTN);
  ctx.fillStyle = hov ? '#3c9d44' : '#2e7d32';
  ctx.fillRect(START_BTN.x, START_BTN.y, START_BTN.w, START_BTN.h);
  ctx.strokeStyle = '#a5d6a7';
  ctx.lineWidth = 2;
  ctx.strokeRect(START_BTN.x + 1, START_BTN.y + 1, START_BTN.w - 2, START_BTN.h - 2);
  ctx.font = 'bold 22px monospace';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('START GAME', VIEW_W / 2, START_BTN.y + 37);
}

function drawGameOver() {
  ctx.fillStyle = 'rgba(20,4,4,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.font = 'bold 64px monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillText('YOU DIED', VIEW_W / 2 + 3, 280 + 3);
  ctx.fillStyle = '#e74c3c';
  ctx.fillText('YOU DIED', VIEW_W / 2, 280);
  ctx.font = '20px monospace';
  ctx.fillStyle = '#dddddd';
  ctx.fillText('Survived: ' + nightsSurvived + ' Night' + (nightsSurvived === 1 ? '' : 's'), VIEW_W / 2, 340);
  ctx.fillText('Enemies Slain: ' + kills, VIEW_W / 2, 370);
  ctx.font = 'bold 30px monospace';
  ctx.fillStyle = '#ffd35a';
  ctx.fillText('Score: ' + score, VIEW_W / 2, 425);
  const hov = inRect(mouse.x, mouse.y, RESTART_BTN);
  ctx.fillStyle = hov ? '#a93226' : '#7b241c';
  ctx.fillRect(RESTART_BTN.x, RESTART_BTN.y, RESTART_BTN.w, RESTART_BTN.h);
  ctx.strokeStyle = '#f5b7b1';
  ctx.lineWidth = 2;
  ctx.strokeRect(RESTART_BTN.x + 1, RESTART_BTN.y + 1, RESTART_BTN.w - 2, RESTART_BTN.h - 2);
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('SURVIVE AGAIN', VIEW_W / 2, RESTART_BTN.y + 37);
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  let ox = 0, oy = 0;
  if (shake.t > 0) {
    const m = shake.mag * (shake.t / 0.3);
    ox = rand(-m, m);
    oy = rand(-m, m);
  }
  ctx.save();
  ctx.translate(-Math.round(cam.x + ox), -Math.round(cam.y + oy));
  drawGrass();
  drawNodes();
  drawBuildings();
  drawEnemies();
  drawPlayer();
  drawBullets();
  drawParticles();
  drawFloaties();
  ctx.restore();
  drawDarkness();
  drawSky();
  drawHUD();
  drawBanner();
  if (hurtFlash > 0) drawHurtVignette();
  if (gameState === 'start') drawStart();
  if (gameState === 'gameover') drawGameOver();
}

function updateMousePos(e) {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (VIEW_W / r.width);
  mouse.y = (e.clientY - r.top) * (VIEW_H / r.height);
}

canvas.addEventListener('mousemove', updateMousePos);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  e.preventDefault();
  updateMousePos(e);
  if (gameState === 'start') {
    if (inRect(mouse.x, mouse.y, START_BTN)) gameState = 'playing';
    return;
  }
  if (gameState === 'gameover') {
    if (inRect(mouse.x, mouse.y, RESTART_BTN)) { init(); gameState = 'playing'; }
    return;
  }
  if (e.button === 0) mouse.down = true;
  else if (e.button === 2) placeBuilding();
});
window.addEventListener('mouseup', () => { mouse.down = false; });

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
  if (gameState === 'start' && (k === 'enter' || k === ' ')) { gameState = 'playing'; return; }
  if (gameState === 'gameover' && (k === 'enter' || k === ' ')) { init(); gameState = 'playing'; return; }
  if (gameState !== 'playing') return;
  if (k >= '1' && k <= '5') selectedBuild = +k - 1;
  else if (k === 'f' && !e.repeat) eat();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { keys = {}; mouse.down = false; });

init();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  timeElapsed++;
  if (!window.__dbg) {
    window.__dbg = {
      give() { player.wood += 200; player.stone += 100; player.food += 20; },
      setDay(v) { dayTime = v; },
      threats() {
        if (typeof spawnWave === 'function') spawnWave();
        for (let e of enemies) {
          const a = Math.random() * 6.28, d = 150 + Math.random() * 100;
          e.x = player.x + Math.cos(a) * d;
          e.y = player.y + Math.sin(a) * d;
        }
      },
      buildBase() {
        /* ring of wood walls radius 5 grid cells around player, 2 stone walls at north+south gate, 2 spikes east+west inside, 1 campfire center, 1 turret center */
        const pgx = Math.floor(player.x / GRID), pgy = Math.floor(player.y / GRID), R = 5;
        const clearCell = (gx, gy) => {
          const k = gx + ',' + gy;
          const b = occ.get(k);
          if (b) { b.dead = true; occ.delete(k); }
        };
        for (let gx = pgx - R; gx <= pgx + R; gx++) { addBuilding(0, gx, pgy - R); addBuilding(0, gx, pgy + R); }
        for (let gy = pgy - R + 1; gy <= pgy + R - 1; gy++) { addBuilding(0, pgx - R, gy); addBuilding(0, pgx + R, gy); }
        clearCell(pgx, pgy - R); addBuilding(1, pgx, pgy - R);
        clearCell(pgx, pgy + R); addBuilding(1, pgx, pgy + R);
        addBuilding(2, pgx + 3, pgy);
        addBuilding(2, pgx - 3, pgy);
        addBuilding(3, pgx, pgy);
        addBuilding(4, pgx + 1, pgy);
        buildings = buildings.filter(b => !b.dead);
      }
    };
  }
  animT += dt;
  if (gameState === 'playing') update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

})();
