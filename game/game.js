// Outlast - Complete Survival Game in Vanilla JS
// Fully self-contained game logic in game.js

(function() {
    'use strict';

    // Canvas & Context Setup
    const canvas = document.getElementById('gameCanvas');
    if (!canvas) {
        console.error('Canvas not found');
        return;
    }
    const ctx = canvas.getContext('2d');

    // Handle Resize
    function resizeCanvas() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    // Audio Context (Procedural Sound Generator)
    let audioCtx = null;
    let muted = false;

    function initAudio() {
        if (!audioCtx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (AudioContext) {
                audioCtx = new AudioContext();
            }
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
    }

    function playSound(type) {
        if (muted || !audioCtx) return;
        try {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.connect(gain);
            gain.connect(audioCtx.destination);

            const now = audioCtx.currentTime;

            if (type === 'hit') {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(120, now);
                osc.frequency.exponentialRampToValueAtTime(30, now + 0.1);
                gain.gain.setValueAtTime(0.3, now);
                gain.gain.linearRampToValueAtTime(0.01, now + 0.1);
                osc.start(now);
                osc.stop(now + 0.1);
            } else if (type === 'chop') {
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(200, now);
                osc.frequency.exponentialRampToValueAtTime(80, now + 0.08);
                gain.gain.setValueAtTime(0.2, now);
                gain.gain.linearRampToValueAtTime(0.01, now + 0.08);
                osc.start(now);
                osc.stop(now + 0.08);
            } else if (type === 'build') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(300, now);
                osc.frequency.exponentialRampToValueAtTime(600, now + 0.15);
                gain.gain.setValueAtTime(0.25, now);
                gain.gain.linearRampToValueAtTime(0.01, now + 0.15);
                osc.start(now);
                osc.stop(now + 0.15);
            } else if (type === 'eat') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(400, now);
                osc.frequency.linearRampToValueAtTime(700, now + 0.12);
                gain.gain.setValueAtTime(0.2, now);
                gain.gain.linearRampToValueAtTime(0.01, now + 0.12);
                osc.start(now);
                osc.stop(now + 0.12);
            } else if (type === 'hurt') {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(80, now);
                osc.frequency.linearRampToValueAtTime(30, now + 0.2);
                gain.gain.setValueAtTime(0.4, now);
                gain.gain.linearRampToValueAtTime(0.01, now + 0.2);
                osc.start(now);
                osc.stop(now + 0.2);
            } else if (type === 'swing') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(150, now);
                osc.frequency.exponentialRampToValueAtTime(50, now + 0.1);
                gain.gain.setValueAtTime(0.15, now);
                gain.gain.linearRampToValueAtTime(0.01, now + 0.1);
                osc.start(now);
                osc.stop(now + 0.1);
            }
        } catch (e) {
            // Ignore audio errors
        }
    }

    // Game Constants & Map Size
    const MAP_SIZE = 4000;
    const GRID_SIZE = 40;

    // Game State
    let gameState = 'MENU'; // MENU, PLAYING, GAMEOVER
    let score = 0;
    let timeElapsed = 0;
    let dayTime = 0; // 0 to 1 (0-0.75 is day, 0.75-1 is night)
    let dayNumber = 1;
    let isNight = false;
    let waveAnnounceTimer = 0;
    let waveText = '';

    // Camera
    const camera = {
        x: 0,
        y: 0,
        shakeTimer: 0,
        shakeIntensity: 0
    };

    // Input Tracking
    const keys = {};
    const mouse = {
        x: 0,
        y: 0,
        worldX: 0,
        worldY: 0,
        down: false,
        rightDown: false
    };

    window.addEventListener('keydown', (e) => {
        initAudio();
        keys[e.code] = true;

        if (e.code === 'KeyM') {
            muted = !muted;
        }
        if (e.code === 'Digit1') selectedBuild = 'wood_wall';
        if (e.code === 'Digit2') selectedBuild = 'stone_wall';
        if (e.code === 'Digit3') selectedBuild = 'spike';
        if (e.code === 'KeyB') tryBuildCampfire();
        if (e.code === 'KeyF' && gameState === 'PLAYING') playerEat();
    });

    window.addEventListener('keyup', (e) => {
        keys[e.code] = false;
    });

    window.addEventListener('mousemove', (e) => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        updateMouseWorldCoords();
    });

    window.addEventListener('mousedown', (e) => {
        initAudio();
        if (e.button === 0) mouse.down = true;
        if (e.button === 2) mouse.rightDown = true;
    });

    window.addEventListener('mouseup', (e) => {
        if (e.button === 0) mouse.down = false;
        if (e.button === 2) mouse.rightDown = false;
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());

    function updateMouseWorldCoords() {
        mouse.worldX = mouse.x + camera.x;
        mouse.worldY = mouse.y + camera.y;
    }

    // Player Object
    let player = {
        x: MAP_SIZE / 2,
        y: MAP_SIZE / 2,
        radius: 16,
        speed: 3.5,
        vx: 0,
        vy: 0,
        hp: 100,
        maxHp: 100,
        hunger: 100,
        maxHunger: 100,
        stamina: 100,
        maxStamina: 100,
        wood: 50,
        stone: 30,
        food: 10,
        attackCooldown: 0,
        isAttacking: false,
        attackAngle: 0,
        attackDuration: 0,
        facing: 0,
        invincibleTimer: 0
    };

    // Collections
    let trees = [];
    let rocks = [];
    let berries = [];
    let walls = [];
    let spikes = [];
    let campfires = [];
    let enemies = [];
    let particles = [];
    let floatingTexts = [];
    let enemyProjectiles = [];

    let selectedBuild = 'wood_wall'; // wood_wall, stone_wall, spike

    // Initialize Map Entities
    function initMap() {
        trees = [];
        rocks = [];
        berries = [];
        walls = [];
        spikes = [];
        campfires = [];
        enemies = [];
        particles = [];
        floatingTexts = [];
        enemyProjectiles = [];

        // Spawn trees
        for (let i = 0; i < 300; i++) {
            let tx, ty, valid;
            do {
                tx = Math.random() * (MAP_SIZE - 400) + 200;
                ty = Math.random() * (MAP_SIZE - 400) + 200;
                let distToCenter = Math.hypot(tx - MAP_SIZE / 2, ty - MAP_SIZE / 2);
                valid = distToCenter > 250;
            } while (!valid);

            trees.push({
                x: tx,
                y: ty,
                radius: 24,
                hp: 50,
                maxHp: 50
            });
        }

        // Spawn rocks
        for (let i = 0; i < 200; i++) {
            let rx, ry, valid;
            do {
                rx = Math.random() * (MAP_SIZE - 400) + 200;
                ry = Math.random() * (MAP_SIZE - 400) + 200;
                let distToCenter = Math.hypot(rx - MAP_SIZE / 2, ry - MAP_SIZE / 2);
                valid = distToCenter > 250;
            } while (!valid);

            rocks.push({
                x: rx,
                y: ry,
                radius: 20,
                hp: 80,
                maxHp: 80
            });
        }

        // Spawn berry bushes
        for (let i = 0; i < 150; i++) {
            let bx, by, valid;
            do {
                bx = Math.random() * (MAP_SIZE - 400) + 200;
                by = Math.random() * (MAP_SIZE - 400) + 200;
                let distToCenter = Math.hypot(bx - MAP_SIZE / 2, by - MAP_SIZE / 2);
                valid = distToCenter > 200;
            } while (!valid);

            berries.push({
                x: bx,
                y: by,
                radius: 14,
                harvested: false,
                respawnTimer: 0
            });
        }
    }

    // Start Game
    function startGame() {

        gameState = 'PLAYING';
        score = 0;
        timeElapsed = 0;
        dayTime = 0.1; // Start at dawn
        dayNumber = 1;
        isNight = false;
        waveAnnounceTimer = 0;

        player.x = MAP_SIZE / 2;
        player.y = MAP_SIZE / 2;
        player.hp = 100;
        player.maxHp = 100;
        player.hunger = 100;
        player.maxHunger = 100;
        player.stamina = 100;
        player.maxStamina = 100;
        player.wood = 50;
        player.stone = 30;
        player.food = 10;
        player.attackCooldown = 0;
        player.isAttacking = false;
        player.invincibleTimer = 0;

        initMap();
    }

    // Particle System
    function addParticle(x, y, color, speed, size, life) {
        const angle = Math.random() * Math.PI * 2;
        const spd = Math.random() * speed + 1;
        particles.push({
            x: x,
            y: y,
            vx: Math.cos(angle) * spd,
            vy: Math.sin(angle) * spd,
            color: color,
            size: size || 3,
            life: life || 30,
            maxLife: life || 30
        });
    }

    function addFloatingText(x, y, text, color) {
        floatingTexts.push({
            x: x,
            y: y,
            text: text,
            color: color || '#fff',
            life: 40
        });
    }

    // Collision Helper
    function checkCircleCollision(x1, y1, r1, x2, y2, r2) {
        let distSq = (x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2);
        return distSq <= (r1 + r2) * (r1 + r2);
    }

    // Building Actions
    function tryBuild() {
        let gridX = Math.round(mouse.worldX / GRID_SIZE) * GRID_SIZE;
        let gridY = Math.round(mouse.worldY / GRID_SIZE) * GRID_SIZE;

        // Check distance to player
        let dist = Math.hypot(gridX - player.x, gridY - player.y);
        if (dist > 180) {
            addFloatingText(player.x, player.y - 20, 'Too far to build!', '#ff6b6b');
            return;
        }

        // Check overlap with existing structures
        for (let w of walls) {
            if (Math.abs(w.x - gridX) < 5 && Math.abs(w.y - gridY) < 5) return;
        }
        for (let s of spikes) {
            if (Math.abs(s.x - gridX) < 5 && Math.abs(s.y - gridY) < 5) return;
        }
        for (let c of campfires) {
            if (Math.abs(c.x - gridX) < 5 && Math.abs(c.y - gridY) < 5) return;
        }

        if (selectedBuild === 'wood_wall') {
            if (player.wood >= 10) {
                player.wood -= 10;
                walls.push({ x: gridX, y: gridY, type: 'wood', hp: 100, maxHp: 100, size: GRID_SIZE });
                playSound('build');
                for (let i = 0; i < 8; i++) addParticle(gridX, gridY, '#8b5a2b', 2, 4, 25);
            } else {
                addFloatingText(player.x, player.y - 20, 'Need 10 Wood', '#ff6b6b');
            }
        } else if (selectedBuild === 'stone_wall') {
            if (player.stone >= 15) {
                player.stone -= 15;
                walls.push({ x: gridX, y: gridY, type: 'stone', hp: 300, maxHp: 300, size: GRID_SIZE });
                playSound('build');
                for (let i = 0; i < 8; i++) addParticle(gridX, gridY, '#888888', 2, 4, 25);
            } else {
                addFloatingText(player.x, player.y - 20, 'Need 15 Stone', '#ff6b6b');
            }
        } else if (selectedBuild === 'spike') {
            if (player.wood >= 5 && player.stone >= 5) {
                player.wood -= 5;
                player.stone -= 5;
                spikes.push({ x: gridX, y: gridY, damage: 25, size: GRID_SIZE });
                playSound('build');
                for (let i = 0; i < 8; i++) addParticle(gridX, gridY, '#aaaaaa', 2, 3, 25);
            } else {
                addFloatingText(player.x, player.y - 20, 'Need 5 Wood & 5 Stone', '#ff6b6b');
            }
        }
    }

    function tryBuildCampfire() {
        let gridX = Math.round(mouse.worldX / GRID_SIZE) * GRID_SIZE;
        let gridY = Math.round(mouse.worldY / GRID_SIZE) * GRID_SIZE;

        let dist = Math.hypot(gridX - player.x, gridY - player.y);
        if (dist > 180) {
            addFloatingText(player.x, player.y - 20, 'Too far to build campfire!', '#ff6b6b');
            return;
        }

        for (let w of walls) {
            if (Math.abs(w.x - gridX) < 5 && Math.abs(w.y - gridY) < 5) return;
        }
        for (let s of spikes) {
            if (Math.abs(s.x - gridX) < 5 && Math.abs(s.y - gridY) < 5) return;
        }
        for (let c of campfires) {
            if (Math.abs(c.x - gridX) < 5 && Math.abs(c.y - gridY) < 5) return;
        }

        if (player.wood >= 20 && player.stone >= 20) {
            player.wood -= 20;
            player.stone -= 20;
            campfires.push({ x: gridX, y: gridY, radius: 120, fuel: 100 });
            playSound('build');
            for (let i = 0; i < 15; i++) addParticle(gridX, gridY, '#ffaa00', 3, 4, 30);
            addFloatingText(gridX, gridY - 20, 'Campfire Built!', '#ffcc00');
        } else {
            addFloatingText(player.x, player.y - 20, 'Need 20 Wood & 20 Stone', '#ff6b6b');
        }
    }

    function playerEat() {
        if (player.food > 0 && player.hunger < player.maxHunger) {
            player.food--;
            player.hunger = Math.min(player.maxHunger, player.hunger + 30);
            player.hp = Math.min(player.maxHp, player.hp + 10);
            playSound('eat');
            addFloatingText(player.x, player.y - 25, '+30 Hunger, +10 HP', '#51cf66');
        }
    }

    // Attack Mechanic
    function playerAttack() {
        if (player.attackCooldown > 0 || player.stamina < 10) return;
        player.stamina -= 10;
        player.attackCooldown = 18; // frames
        player.isAttacking = true;
        player.attackDuration = 12;
        player.attackAngle = Math.atan2(mouse.worldY - player.y, mouse.worldX - player.x);
        playSound('swing');

        // Slash particles at aim position
        const slashDist = player.radius + 25;
        const slashX = player.x + Math.cos(player.attackAngle) * slashDist;
        const slashY = player.y + Math.sin(player.attackAngle) * slashDist;
        const slashColors = ['#ffffff', '#ffec99', '#ffd43b'];
        const slashCount = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < slashCount; i++) {
            addParticle(slashX, slashY, slashColors[Math.floor(Math.random() * slashColors.length)], 2.5, 3, 30);
        }

        // Check hits on trees
        for (let t of trees) {
            let dist = Math.hypot(t.x - player.x, t.y - player.y);
            if (dist < player.radius + t.radius + 15) {
                t.hp -= 25;
                playSound('chop');
                for (let i = 0; i < 6; i++) addParticle(t.x, t.y, '#8b5a2b', 3, 3, 20);
                addFloatingText(t.x, t.y - 15, '-25', '#ff922b');
                if (t.hp <= 0) {
                    player.wood += 15;
                    addFloatingText(t.x, t.y - 30, '+15 Wood', '#51cf66');
                }
            }
        }
        trees = trees.filter(t => t.hp > 0);

        // Check hits on rocks
        for (let r of rocks) {
            let dist = Math.hypot(r.x - player.x, r.y - player.y);
            if (dist < player.radius + r.radius + 15) {
                r.hp -= 25;
                playSound('chop');
                for (let i = 0; i < 6; i++) addParticle(r.x, r.y, '#adb5bd', 3, 3, 20);
                addFloatingText(r.x, r.y - 15, '-25', '#ced4da');
                if (r.hp <= 0) {
                    player.stone += 12;
                    addFloatingText(r.x, r.y - 30, '+12 Stone', '#51cf66');
                }
            }
        }
        rocks = rocks.filter(r => r.hp > 0);

        // Check hits on enemies
        for (let e of enemies) {
            let dist = Math.hypot(e.x - player.x, e.y - player.y);
            let angleToEnemy = Math.atan2(e.y - player.y, e.x - player.x);
            let angleDiff = Math.abs(player.attackAngle - angleToEnemy);
            if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;

            if (dist < player.radius + e.radius + 35 && angleDiff < 1.2) {
                e.hp -= 40;
                e.vx += Math.cos(angleToEnemy) * 6;
                e.vy += Math.sin(angleToEnemy) * 6;
                playSound('hit');
                for (let i = 0; i < 8; i++) addParticle(e.x, e.y, '#ff4d4d', 4, 4, 25);
                addFloatingText(e.x, e.y - 20, '-40', '#ff6b6b');
            }
        }
    }

    // Spawn Enemy Waves
    function spawnWave() {
        let count = 4 + dayNumber * 4;
        for (let i = 0; i < count; i++) {
            // Spawn along map edges
            let edge = Math.floor(Math.random() * 4);
            let ex, ey;
            if (edge === 0) { ex = Math.random() * MAP_SIZE; ey = 50; }
            else if (edge === 1) { ex = Math.random() * MAP_SIZE; ey = MAP_SIZE - 50; }
            else if (edge === 2) { ex = 50; ey = Math.random() * MAP_SIZE; }
            else { ex = MAP_SIZE - 50; ey = Math.random() * MAP_SIZE; }

            let typeRand = Math.random();
            let type = 'crawler';
            let hp = 40;
            let speed = 2.2;
            let radius = 14;
            let color = '#e03131';

            if (dayNumber >= 2 && typeRand > 0.5) {
                type = 'spitter';
                hp = 30;
                speed = 1.6;
                radius = 13;
                color = '#ae3ec9';
            }
            if (dayNumber >= 3 && typeRand > 0.85) {
                type = 'brute';
                hp = 120;
                speed = 1.1;
                radius = 22;
                color = '#343a40';
            }

            enemies.push({
                x: ex,
                y: ey,
                type: type,
                hp: hp,
                maxHp: hp,
                speed: speed,
                radius: radius,
                color: color,
                vx: 0,
                vy: 0,
                attackCooldown: 0,
                shootCooldown: 0
            });
        }

        waveText = 'Night ' + dayNumber + ' - Monsters Approach!';
        waveAnnounceTimer = 180; // frames (~3 sec)
    }

    // Game Update Loop
    function update() {
        if (gameState !== 'PLAYING') return;

        timeElapsed++;

        if (!window.__dbg) {
            window.__dbg = {
                give() {
                    player.wood += 200;
                    player.stone += 100;
                    player.food += 20;
                },
                setDay(v) {
                    dayTime = v;
                },
                threats() {
                    if (typeof spawnWave === 'function') spawnWave();
                    for (let e of enemies) {
                        const angle = Math.random() * Math.PI * 2;
                        const dist = 150 + Math.random() * 100;
                        e.x = player.x + Math.cos(angle) * dist;
                        e.y = player.y + Math.sin(angle) * dist;
                    }
                },
                buildBase() {
                    const cx = Math.round(player.x / GRID_SIZE) * GRID_SIZE;
                    const cy = Math.round(player.y / GRID_SIZE) * GRID_SIZE;
                    const r = 5;
                    for (let gx = -r; gx <= r; gx++) {
                        for (let gy = -r; gy <= r; gy++) {
                            if (Math.abs(gx) !== r && Math.abs(gy) !== r) continue;
                            if ((gx === 0 && gy === -r) || (gx === 0 && gy === r)) continue;
                            walls.push({ x: cx + gx * GRID_SIZE, y: cy + gy * GRID_SIZE, type: 'wood', hp: 100, maxHp: 100, size: GRID_SIZE });
                        }
                    }
                    walls.push({ x: cx, y: cy - r * GRID_SIZE, type: 'stone', hp: 300, maxHp: 300, size: GRID_SIZE });
                    walls.push({ x: cx, y: cy + r * GRID_SIZE, type: 'stone', hp: 300, maxHp: 300, size: GRID_SIZE });
                    spikes.push({ x: cx - 2 * GRID_SIZE, y: cy, damage: 25, size: GRID_SIZE });
                    spikes.push({ x: cx + 2 * GRID_SIZE, y: cy, damage: 25, size: GRID_SIZE });
                    campfires.push({ x: cx, y: cy, radius: 120, fuel: 100 });
                }
            };
        }

        updateMouseWorldCoords();

        // Day / Night Cycle (Full day ~333 seconds at 0.0003 per frame)
        dayTime += 0.0003;
        if (dayTime >= 1) {
            dayTime = 0;
            dayNumber++;
            spawnWave();
        }

        isNight = (dayTime >= 0.75 || dayTime < 0.15);

        // Stamina and Hunger
        if (keys['ShiftLeft'] || keys['ShiftRight']) {
            if (player.stamina > 0 && (keys['KeyW'] || keys['KeyA'] || keys['KeyS'] || keys['KeyD'])) {
                player.speed = 5.5;
                player.stamina = Math.max(0, player.stamina - 0.6);
            } else {
                player.speed = 3.5;
            }
        } else {
            player.speed = 3.5;
            if (player.stamina < player.maxStamina) {
                player.stamina = Math.min(player.maxStamina, player.stamina + 0.4);
            }
        }

        // Hunger drain
        if (timeElapsed % 300 === 0) {
            player.hunger = Math.max(0, player.hunger - 1);
            if (player.hunger <= 0) {
                player.hp = Math.max(0, player.hp - 5);
                playSound('hurt');
                addFloatingText(player.x, player.y - 25, 'Starving!', '#ff6b6b');
            }
        }

        // Player Movement
        let dx = 0;
        let dy = 0;
        if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
        if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
        if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) dx += 1;

        if (dx !== 0 && dy !== 0) {
            dx *= 0.7071;
            dy *= 0.7071;
        }

        player.vx = dx * player.speed;
        player.vy = dy * player.speed;

        player.x += player.vx;
        player.y += player.vy;

        // Map boundaries
        player.x = Math.max(player.radius, Math.min(MAP_SIZE - player.radius, player.x));
        player.y = Math.max(player.radius, Math.min(MAP_SIZE - player.radius, player.y));

        // Attack & Build actions
        if (player.attackCooldown > 0) player.attackCooldown--;
        if (player.isAttacking) {
            player.attackDuration--;
            if (player.attackDuration <= 0) player.isAttacking = false;
        }

        if (mouse.down) {
            playerAttack();
        }
        if (mouse.rightDown) {
            mouse.rightDown = false; // trigger once per click
            tryBuild();
        }

        // Berry Bush Respawn & Harvest
        for (let b of berries) {
            if (b.harvested) {
                b.respawnTimer++;
                if (b.respawnTimer > 900) { // ~15 seconds
                    b.harvested = false;
                    b.respawnTimer = 0;
                }
            } else {
                let dist = Math.hypot(b.x - player.x, b.y - player.y);
                if (dist < player.radius + b.radius + 10) {
                    b.harvested = true;
                    player.food += 3;
                    playSound('eat');
                    addFloatingText(b.x, b.y - 20, '+3 Berries', '#51cf66');
                }
            }
        }

        // Campfire regeneration
        for (let cf of campfires) {
            let dist = Math.hypot(cf.x - player.x, cf.y - player.y);
            if (dist < cf.radius) {
                if (timeElapsed % 60 === 0 && player.hp < player.maxHp) {
                    player.hp = Math.min(player.maxHp, player.hp + 2);
                }
            }
        }

        // Enemy AI & Updates
        for (let e of enemies) {
            let targetX = player.x;
            let targetY = player.y;

            // Check campfire repulsion for crawlers
            if (e.type === 'crawler') {
                for (let cf of campfires) {
                    let cDist = Math.hypot(cf.x - e.x, cf.y - e.y);
                    if (cDist < cf.radius) {
                        let angleFromFire = Math.atan2(e.y - cf.y, e.x - cf.x);
                        targetX = e.x + Math.cos(angleFromFire) * 120;
                        targetY = e.y + Math.sin(angleFromFire) * 120;
                    }
                }
            }

            let angle = Math.atan2(targetY - e.y, targetX - e.x);
            e.vx = Math.cos(angle) * e.speed;
            e.vy = Math.sin(angle) * e.speed;

            e.x += e.vx;
            e.y += e.vy;

            // Wall collision & unstick / attacks
            for (let w of walls) {
                let wCenterX = w.x;
                let wCenterY = w.y;
                if (checkCircleCollision(e.x, e.y, e.radius, wCenterX, wCenterY, w.size / 2)) {
                    e.x -= e.vx;
                    e.y -= e.vy;

                    e.attackCooldown = (e.attackCooldown || 0) + 1;
                    if (e.attackCooldown > 40) {
                        e.attackCooldown = 0;
                        w.hp -= (e.type === 'brute' ? 35 : 15);
                        playSound('hit');
                        for (let i = 0; i < 4; i++) addParticle(wCenterX, wCenterY, '#8b5a2b', 2, 3, 20);
                        if (w.hp <= 0) {
                            addFloatingText(w.x, w.y, 'Wall Destroyed!', '#ff6b6b');
                        }
                    }
                }
            }

            // Spike collision on enemies
            for (let s of spikes) {
                if (checkCircleCollision(e.x, e.y, e.radius, s.x, s.y, s.size / 2)) {
                    e.hp -= 0.5; // continuous damage on spikes
                    if (timeElapsed % 30 === 0) {
                        for (let i = 0; i < 3; i++) addParticle(e.x, e.y, '#e03131', 2, 2, 15);
                    }
                }
            }

            // Spitter attack (ranged)
            if (e.type === 'spitter') {
                let pDist = Math.hypot(player.x - e.x, player.y - e.y);
                if (pDist < 250) {
                    e.shootCooldown = (e.shootCooldown || 0) + 1;
                    if (e.shootCooldown > 120) {
                        e.shootCooldown = 0;
                        let sAngle = Math.atan2(player.y - e.y, player.x - e.x);
                        enemyProjectiles.push({
                            x: e.x,
                            y: e.y,
                            vx: Math.cos(sAngle) * 4,
                            vy: Math.sin(sAngle) * 4,
                            radius: 5,
                            dead: false
                        });
                        playSound('swing');
                    }
                }
            }

            // Player collision with enemy
            if (checkCircleCollision(player.x, player.y, player.radius, e.x, e.y, e.radius)) {
                if (player.invincibleTimer <= 0) {
                    player.hp -= (e.type === 'brute' ? 25 : 12);
                    player.invincibleTimer = 45;
                    playSound('hurt');
                    score = Math.max(0, score - 5);
                    addFloatingText(player.x, player.y - 20, '-HP', '#ff6b6b');
                }
            }
        }

        // Clean destroyed walls
        walls = walls.filter(w => w.hp > 0);
        enemies = enemies.filter(e => {
            if (e.hp <= 0) {
                score += (e.type === 'brute' ? 30 : 10);
                for (let i = 0; i < 12; i++) addParticle(e.x, e.y, e.color, 4, 4, 30);
                addFloatingText(e.x, e.y - 20, '+Score', '#ffcc00');
                return false;
            }
            return true;
        });

        // Update Enemy Projectiles
        for (let p of enemyProjectiles) {
            p.x += p.vx;
            p.y += p.vy;
            if (checkCircleCollision(p.x, p.y, p.radius, player.x, player.y, player.radius)) {
                if (player.invincibleTimer <= 0) {
                    player.hp -= 15;
                    player.invincibleTimer = 45;
                    playSound('hurt');
                    addFloatingText(player.x, player.y - 20, '-15 Acid', '#ff6b6b');
                }
                p.dead = true;
            }
        }
        enemyProjectiles = enemyProjectiles.filter(p => !p.dead && p.x > 0 && p.x < MAP_SIZE && p.y > 0 && p.y < MAP_SIZE);

        if (player.invincibleTimer > 0) player.invincibleTimer--;

        // Check Game Over
        if (player.hp <= 0) {
            gameState = 'GAMEOVER';
        }

        // Update Particles
        for (let pt of particles) {
            pt.x += pt.vx;
            pt.y += pt.vy;
            pt.life--;
        }
        particles = particles.filter(pt => pt.life > 0);

        // Update Floating Texts
        for (let ft of floatingTexts) {
            ft.y -= 0.8;
            ft.life--;
        }
        floatingTexts = floatingTexts.filter(ft => ft.life > 0);

        // Camera follow player
        camera.x = player.x - canvas.width / 2;
        camera.y = player.y - canvas.height / 2;

        // Clamp camera to map bounds
        camera.x = Math.max(0, Math.min(MAP_SIZE - canvas.width, camera.x));
        camera.y = Math.max(0, Math.min(MAP_SIZE - canvas.height, camera.y));

        if (waveAnnounceTimer > 0) waveAnnounceTimer--;
    }

    // Render Game
    function render() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (gameState === 'MENU') {
            renderMenu();
            return;
        }

        ctx.save();
        ctx.translate(-camera.x, -camera.y);

        // 1. Draw Ground / Grass (subtle two-tone checkerboard patches)
        const TILE = 80;
        const startCol = Math.max(0, Math.floor(camera.x / TILE));
        const startRow = Math.max(0, Math.floor(camera.y / TILE));
        const endCol = Math.min(Math.ceil(MAP_SIZE / TILE), Math.ceil((camera.x + canvas.width) / TILE));
        const endRow = Math.min(Math.ceil(MAP_SIZE / TILE), Math.ceil((camera.y + canvas.height) / TILE));

        for (let row = startRow; row < endRow; row++) {
            for (let col = startCol; col < endCol; col++) {
                ctx.fillStyle = (row + col) % 2 === 0 ? '#5c763d' : '#556e36';
                ctx.fillRect(col * TILE, row * TILE, TILE, TILE);
            }
        }

        ctx.strokeStyle = '#4e6433';
        ctx.lineWidth = 2;
        ctx.strokeRect(50, 50, MAP_SIZE - 100, MAP_SIZE - 100);

        // 2. Draw Berry Bushes (green base with red berry dots)
        for (let b of berries) {
            // Ground shadow
            ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
            ctx.beginPath();
            ctx.ellipse(b.x + 2, b.y + 3, b.radius, b.radius * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();

            // Green bush base
            ctx.fillStyle = b.harvested ? '#5c7a2e' : '#6b8e23';
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#2b3a1a';
            ctx.stroke();

            if (!b.harvested) {
                // Lighter foliage top
                ctx.fillStyle = '#7fb538';
                ctx.beginPath();
                ctx.arc(b.x - 3, b.y - 3, b.radius * 0.7, 0, Math.PI * 2);
                ctx.fill();

                // Red berries
                ctx.fillStyle = '#e03131';
                ctx.beginPath();
                ctx.arc(b.x - 5, b.y - 3, 2.6, 0, Math.PI * 2);
                ctx.arc(b.x + 4, b.y - 5, 2.6, 0, Math.PI * 2);
                ctx.arc(b.x + 5, b.y + 3, 2.6, 0, Math.PI * 2);
                ctx.arc(b.x - 2, b.y + 5, 2.6, 0, Math.PI * 2);
                ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
                ctx.fill();

                // Berry highlights
                ctx.fillStyle = '#ff8787';
                ctx.beginPath();
                ctx.arc(b.x - 5.8, b.y - 3.8, 0.9, 0, Math.PI * 2);
                ctx.arc(b.x + 3.2, b.y - 5.8, 0.9, 0, Math.PI * 2);
                ctx.arc(b.x + 4.2, b.y + 2.2, 0.9, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // 3. Draw Rocks (grey polygons with shading)
        for (let r of rocks) {
            // Ground shadow
            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
            ctx.beginPath();
            ctx.ellipse(r.x + 3, r.y + r.radius * 0.4, r.radius, r.radius * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();

            // Deterministic jagged polygon vertices (stable per rock)
            const sides = 7;
            const verts = [];
            for (let i = 0; i < sides; i++) {
                const seed = Math.sin(r.x * 12.9898 + r.y * 78.233 + i * 37.719) * 43758.5453;
                const jitter = seed - Math.floor(seed);
                const angle = (i / sides) * Math.PI * 2;
                const rad = r.radius * (0.8 + jitter * 0.35);
                verts.push([r.x + Math.cos(angle) * rad, r.y + Math.sin(angle) * rad * 0.85]);
            }

            // Base polygon
            ctx.beginPath();
            ctx.moveTo(verts[0][0], verts[0][1]);
            for (let i = 1; i < sides; i++) ctx.lineTo(verts[i][0], verts[i][1]);
            ctx.closePath();
            ctx.fillStyle = '#868e96';
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#495057';
            ctx.stroke();

            // Light facet (top-left)
            ctx.beginPath();
            ctx.moveTo(verts[4][0], verts[4][1]);
            ctx.lineTo(verts[5][0], verts[5][1]);
            ctx.lineTo(r.x, r.y);
            ctx.closePath();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
            ctx.fill();

            // Dark facet (bottom-right)
            ctx.beginPath();
            ctx.moveTo(verts[1][0], verts[1][1]);
            ctx.lineTo(verts[2][0], verts[2][1]);
            ctx.lineTo(r.x, r.y);
            ctx.closePath();
            ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
            ctx.fill();

            if (r.hp < r.maxHp) {
                ctx.fillStyle = '#000';
                ctx.fillRect(r.x - 20, r.y - r.radius - 10, 40, 6);
                ctx.fillStyle = '#51cf66';
                ctx.fillRect(r.x - 20, r.y - r.radius - 10, (r.hp / r.maxHp) * 40, 6);
            }
        }

        // 4. Draw Trees (brown trunk + layered green canopy)
        for (let t of trees) {
            // Ground shadow
            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
            ctx.beginPath();
            ctx.ellipse(t.x + 5, t.y + t.radius * 0.6, t.radius, t.radius * 0.45, 0, 0, Math.PI * 2);
            ctx.fill();

            // Brown trunk (tapered, shaded)
            const trunkH = t.radius * 1.6;
            const trunkW = t.radius * 0.42;
            const trunkGrad = ctx.createLinearGradient(t.x - trunkW / 2, 0, t.x + trunkW / 2, 0);
            trunkGrad.addColorStop(0, '#6f4420');
            trunkGrad.addColorStop(0.5, '#8b5a2b');
            trunkGrad.addColorStop(1, '#5d3a1a');
            ctx.fillStyle = trunkGrad;
            ctx.beginPath();
            ctx.moveTo(t.x - trunkW / 2, t.y + trunkH * 0.55);
            ctx.lineTo(t.x - trunkW * 0.3, t.y - trunkH * 0.6);
            ctx.lineTo(t.x + trunkW * 0.3, t.y - trunkH * 0.6);
            ctx.lineTo(t.x + trunkW / 2, t.y + trunkH * 0.55);
            ctx.closePath();
            ctx.fill();

            // Layered canopy (dark base, mid layer, light top)
            ctx.fillStyle = '#1b5e20';
            ctx.beginPath();
            ctx.arc(t.x, t.y - t.radius * 0.4, t.radius, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#2b8a3e';
            ctx.beginPath();
            ctx.arc(t.x - t.radius * 0.22, t.y - t.radius * 0.55, t.radius * 0.78, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#37a24a';
            ctx.beginPath();
            ctx.arc(t.x - t.radius * 0.3, t.y - t.radius * 0.7, t.radius * 0.5, 0, Math.PI * 2);
            ctx.fill();

            // Leaf highlights
            ctx.fillStyle = 'rgba(160, 230, 160, 0.5)';
            ctx.beginPath();
            ctx.arc(t.x - t.radius * 0.38, t.y - t.radius * 0.78, t.radius * 0.2, 0, Math.PI * 2);
            ctx.arc(t.x + t.radius * 0.15, t.y - t.radius * 0.55, t.radius * 0.15, 0, Math.PI * 2);
            ctx.fill();

            if (t.hp < t.maxHp) {
                ctx.fillStyle = '#000';
                ctx.fillRect(t.x - 20, t.y - t.radius - 12, 40, 6);
                ctx.fillStyle = '#51cf66';
                ctx.fillRect(t.x - 20, t.y - t.radius - 12, (t.hp / t.maxHp) * 40, 6);
            }
        }

        // 5. Draw Spikes
        for (let s of spikes) {
            ctx.fillStyle = '#adb5bd';
            ctx.fillRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
            ctx.strokeStyle = '#343a40';
            ctx.lineWidth = 2;
            ctx.strokeRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);

            ctx.fillStyle = '#495057';
            ctx.beginPath();
            ctx.moveTo(s.x - 10, s.y + 10);
            ctx.lineTo(s.x, s.y - 12);
            ctx.lineTo(s.x + 10, s.y + 10);
            ctx.fill();
        }

        // 6. Draw Walls
        for (let w of walls) {
            ctx.fillStyle = w.type === 'stone' ? '#6c757d' : '#8b5a2b';
            ctx.fillRect(w.x - w.size / 2, w.y - w.size / 2, w.size, w.size);
            ctx.strokeStyle = w.type === 'stone' ? '#343a40' : '#4a3319';
            ctx.lineWidth = 3;
            ctx.strokeRect(w.x - w.size / 2, w.y - w.size / 2, w.size, w.size);

            ctx.fillStyle = '#000';
            ctx.fillRect(w.x - 20, w.y - w.size / 2 - 10, 40, 5);
            ctx.fillStyle = '#51cf66';
            ctx.fillRect(w.x - 20, w.y - w.size / 2 - 10, (w.hp / w.maxHp) * 40, 5);
        }

        // 7. Draw Campfires
        for (let cf of campfires) {
            ctx.fillStyle = 'rgba(255, 140, 0, 0.15)';
            ctx.beginPath();
            ctx.arc(cf.x, cf.y, cf.radius, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#495057';
            ctx.beginPath();
            ctx.arc(cf.x, cf.y, 16, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#5c4033';
            ctx.fillRect(cf.x - 12, cf.y - 4, 24, 8);
            ctx.fillRect(cf.x - 4, cf.y - 12, 8, 24);

            ctx.fillStyle = Math.random() > 0.5 ? '#ff6b6b' : '#ff922b';
            ctx.beginPath();
            ctx.arc(cf.x + (Math.random() - 0.5) * 4, cf.y + (Math.random() - 0.5) * 4, 10, 0, Math.PI * 2);
            ctx.fill();
        }

        // 8. Draw Enemies
        for (let e of enemies) {
            // Darker body (type color darkened by overlay)
            ctx.fillStyle = e.color;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(70, 0, 10, 0.45)';
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#1a1a1a';
            ctx.stroke();

            // Small horns (two tiny triangles on top)
            ctx.fillStyle = '#3d0a0a';
            ctx.beginPath();
            ctx.moveTo(e.x - e.radius * 0.55, e.y - e.radius * 0.55);
            ctx.lineTo(e.x - e.radius * 0.9, e.y - e.radius * 1.4);
            ctx.lineTo(e.x - e.radius * 0.15, e.y - e.radius * 0.8);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(e.x + e.radius * 0.55, e.y - e.radius * 0.55);
            ctx.lineTo(e.x + e.radius * 0.9, e.y - e.radius * 1.4);
            ctx.lineTo(e.x + e.radius * 0.15, e.y - e.radius * 0.8);
            ctx.closePath();
            ctx.fill();

            // Glowing yellow eyes
            ctx.save();
            ctx.shadowColor = '#ffd43b';
            ctx.shadowBlur = 7;
            ctx.fillStyle = '#ffd43b';
            ctx.beginPath();
            ctx.arc(e.x - e.radius * 0.28, e.y - e.radius * 0.2, 2.6, 0, Math.PI * 2);
            ctx.arc(e.x + e.radius * 0.28, e.y - e.radius * 0.2, 2.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            ctx.fillStyle = '#000';
            ctx.fillRect(e.x - 16, e.y - e.radius - 10, 32, 5);
            ctx.fillStyle = '#e03131';
            ctx.fillRect(e.x - 16, e.y - e.radius - 10, (e.hp / e.maxHp) * 32, 5);
        }

        // 9. Draw Enemy Projectiles
        for (let p of enemyProjectiles) {
            ctx.fillStyle = '#cc5de8';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
        }

        // 10. Draw Player
        if (player.invincibleTimer % 4 < 2) {
            const drawRadius = player.radius + 2;
            ctx.fillStyle = '#228be6';
            ctx.beginPath();
            ctx.arc(player.x, player.y, drawRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#1864ab';
            ctx.stroke();

            let aimAngle = Math.atan2(mouse.worldY - player.y, mouse.worldX - player.x);
            ctx.fillStyle = '#fab005';
            ctx.beginPath();
            ctx.arc(player.x + Math.cos(aimAngle) * 8, player.y + Math.sin(aimAngle) * 8, 6, 0, Math.PI * 2);
            ctx.fill();

            // White directional indicator triangle toward mouse aim
            const triDist = drawRadius + 7;
            ctx.save();
            ctx.translate(player.x + Math.cos(aimAngle) * triDist, player.y + Math.sin(aimAngle) * triDist);
            ctx.rotate(aimAngle);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
            ctx.beginPath();
            ctx.moveTo(8, 0);
            ctx.lineTo(-4, 5);
            ctx.lineTo(-4, -5);
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            if (player.isAttacking) {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
                ctx.lineWidth = 5;
                ctx.beginPath();
                ctx.arc(player.x, player.y, 35, player.attackAngle - 0.8, player.attackAngle + 0.8);
                ctx.stroke();
            }
        }

        // 11. Particles
        for (let pt of particles) {
            ctx.fillStyle = pt.color;
            ctx.globalAlpha = pt.life / pt.maxLife;
            ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
            ctx.globalAlpha = 1.0;
        }

        // 12. Floating Texts
        for (let ft of floatingTexts) {
            ctx.font = 'bold 14px sans-serif';
            ctx.fillStyle = ft.color;
            ctx.fillText(ft.text, ft.x, ft.y);
        }

        ctx.restore();

        // 12b. Radial Sky Tint Overlay (shifts with dayTime)
        let tintR = 0, tintG = 0, tintB = 0, tintA = 0;
        if (dayTime < 0.2) {
            // Morning: warm golden, strongest at dawn
            const t = Math.max(0, 1 - Math.abs(dayTime - 0.1) / 0.1);
            tintR = 255; tintG = 200; tintB = 110;
            tintA = 0.18 * t;
        } else if (dayTime >= 0.6 && dayTime < 0.75) {
            // Dusk: orange, ramps in
            const t = (dayTime - 0.6) / 0.15;
            tintR = 255; tintG = 140; tintB = 60;
            tintA = 0.16 * t;
        } else if (dayTime >= 0.75) {
            // Night: deep blue-black
            const t = (dayTime - 0.75) / 0.25;
            tintR = 20; tintG = 25; tintB = 55;
            tintA = 0.14 * t;
        }
        // Midday (0.2-0.6): clear, no tint

        if (tintA > 0.01) {
            const screenCX = canvas.width / 2;
            const screenCY = canvas.height / 2;
            const outerR = Math.hypot(screenCX, screenCY);
            const skyGrad = ctx.createRadialGradient(screenCX, screenCY, outerR * 0.35, screenCX, screenCY, outerR);
            skyGrad.addColorStop(0, `rgba(${tintR}, ${tintG}, ${tintB}, 0)`);
            skyGrad.addColorStop(1, `rgba(${tintR}, ${tintG}, ${tintB}, ${tintA})`);
            ctx.fillStyle = skyGrad;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        // 13. Day / Night Lighting Overlay
        let darkness = 0;
        if (dayTime >= 0.75) {
            darkness = (dayTime - 0.75) / 0.25 * 0.85;
        } else if (dayTime < 0.15) {
            darkness = (0.15 - dayTime) / 0.15 * 0.75;
        } else {
            darkness = 0;
        }

        if (darkness > 0.05) {
            ctx.save();
            ctx.fillStyle = `rgba(10, 15, 30, ${darkness})`;
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            ctx.globalCompositeOperation = 'destination-out';

            let playerScreenX = player.x - camera.x;
            let playerScreenY = player.y - camera.y;
            let grad = ctx.createRadialGradient(playerScreenX, playerScreenY, 20, playerScreenX, playerScreenY, 180);
            grad.addColorStop(0, 'rgba(0,0,0,1)');
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(playerScreenX, playerScreenY, 180, 0, Math.PI * 2);
            ctx.fill();

            for (let cf of campfires) {
                let cfScreenX = cf.x - camera.x;
                let cfScreenY = cf.y - camera.y;
                let cGrad = ctx.createRadialGradient(cfScreenX, cfScreenY, 10, cfScreenX, cfScreenY, cf.radius);
                cGrad.addColorStop(0, 'rgba(0,0,0,1)');
                cGrad.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = cGrad;
                ctx.beginPath();
                ctx.arc(cfScreenX, cfScreenY, cf.radius, 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.restore();
        }

        // 14. UI / HUD Rendering
        renderHUD();
    }

    function renderHUD() {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(20, 20, 260, 110);
        ctx.strokeStyle = '#343a40';
        ctx.lineWidth = 2;
        ctx.strokeRect(20, 20, 260, 110);

        ctx.font = 'bold 13px sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText('HP:', 35, 42);
        ctx.fillStyle = '#495057';
        ctx.fillRect(75, 30, 180, 14);
        ctx.fillStyle = '#e03131';
        ctx.fillRect(75, 30, Math.max(0, (player.hp / player.maxHp) * 180), 14);

        ctx.fillStyle = '#fff';
        ctx.fillText('Hunger:', 35, 72);
        ctx.fillStyle = '#495057';
        ctx.fillRect(95, 60, 160, 14);
        ctx.fillStyle = '#f59f00';
        ctx.fillRect(95, 60, Math.max(0, (player.hunger / player.maxHunger) * 160), 14);

        ctx.fillStyle = '#fff';
        ctx.fillText('Stamina:', 35, 102);
        ctx.fillStyle = '#495057';
        ctx.fillRect(95, 90, 160, 14);
        ctx.fillStyle = '#3bc9db';
        ctx.fillRect(95, 90, Math.max(0, (player.stamina / player.maxStamina) * 160), 14);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(canvas.width - 220, 20, 200, 100);
        ctx.strokeStyle = '#343a40';
        ctx.strokeRect(canvas.width - 220, 20, 200, 100);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText('Inventory:', canvas.width - 200, 45);
        ctx.font = '13px sans-serif';
        ctx.fillText('Wood: ' + player.wood, canvas.width - 200, 70);
        ctx.fillText('Stone: ' + player.stone, canvas.width - 200, 90);
        ctx.fillText('Food (Berries): ' + player.food, canvas.width - 200, 110);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(canvas.width / 2 - 160, canvas.height - 70, 320, 50);
        ctx.strokeStyle = '#495057';
        ctx.strokeRect(canvas.width / 2 - 160, canvas.height - 70, 320, 50);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 13px sans-serif';
        let buildName = selectedBuild === 'wood_wall' ? 'Wood Wall [1] (10 Wood)' :
                        selectedBuild === 'stone_wall' ? 'Stone Wall [2] (15 Stone)' : 'Spike Trap [3] (5W/5S)';
        ctx.fillText('Selected: ' + buildName, canvas.width / 2 - 145, canvas.height - 40);
        ctx.font = '11px sans-serif';
        ctx.fillStyle = '#adb5bd';
        ctx.fillText('Right-Click to Build | B for Campfire | F to Eat', canvas.width / 2 - 145, canvas.height - 22);

        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(canvas.width / 2 - 130, 20, 260, 50);
        ctx.strokeStyle = '#343a40';
        ctx.strokeRect(canvas.width / 2 - 130, 20, 260, 50);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 15px sans-serif';
        let timeStr = isNight ? 'NIGHT ' + dayNumber : 'DAY ' + dayNumber;
        ctx.fillText(timeStr, canvas.width / 2 - 40, 42);
        ctx.font = '12px sans-serif';
        ctx.fillStyle = '#fab005';
        ctx.fillText('Score: ' + score, canvas.width / 2 - 30, 60);

        if (waveAnnounceTimer > 0) {
            ctx.fillStyle = 'rgba(224, 49, 49, 0.85)';
            ctx.fillRect(canvas.width / 2 - 200, 100, 400, 45);
            ctx.strokeStyle = '#fff';
            ctx.strokeRect(canvas.width / 2 - 200, 100, 400, 45);

            ctx.fillStyle = '#fff';
            ctx.font = 'bold 16px sans-serif';
            ctx.fillText(waveText, canvas.width / 2 - 130, 128);
        }
    }

    function renderMenu() {
        ctx.fillStyle = '#2b3a1a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 48px sans-serif';
        ctx.fillText('OUTLAST', canvas.width / 2 - 110, canvas.height / 2 - 80);

        ctx.font = '18px sans-serif';
        ctx.fillStyle = '#ced4da';
        ctx.fillText('Survive the night waves, gather resources, and build your fortress.', canvas.width / 2 - 245, canvas.height / 2 - 30);

        ctx.fillStyle = '#2b8a3e';
        ctx.fillRect(canvas.width / 2 - 100, canvas.height / 2 + 20, 200, 50);
        ctx.strokeStyle = '#51cf66';
        ctx.lineWidth = 2;
        ctx.strokeRect(canvas.width / 2 - 100, canvas.height / 2 + 20, 200, 50);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('START GAME', canvas.width / 2 - 68, canvas.height / 2 + 52);

        ctx.font = '14px sans-serif';
        ctx.fillStyle = '#adb5bd';
        ctx.fillText('Controls: WASD to Move | Mouse to Aim & Attack | Right-Click to Build', canvas.width / 2 - 210, canvas.height / 2 + 110);
    }

    function renderGameOver() {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = '#e03131';
        ctx.font = 'bold 48px sans-serif';
        ctx.fillText('YOU DIED', canvas.width / 2 - 100, canvas.height / 2 - 80);

        ctx.fillStyle = '#fff';
        ctx.font = '20px sans-serif';
        ctx.fillText('Final Score: ' + score, canvas.width / 2 - 65, canvas.height / 2 - 20);
        ctx.fillText('Nights Survived: ' + (dayNumber - 1), canvas.width / 2 - 85, canvas.height / 2 + 15);

        ctx.fillStyle = '#2b8a3e';
        ctx.fillRect(canvas.width / 2 - 100, canvas.height / 2 + 60, 200, 50);
        ctx.strokeStyle = '#51cf66';
        ctx.lineWidth = 2;
        ctx.strokeRect(canvas.width / 2 - 100, canvas.height / 2 + 60, 200, 50);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('PLAY AGAIN', canvas.width / 2 - 60, canvas.height / 2 + 92);
    }

    canvas.addEventListener('click', (e) => {
        initAudio();
        const rect = canvas.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;

        if (gameState === 'MENU') {
            if (clickX >= canvas.width / 2 - 100 && clickX <= canvas.width / 2 + 100 &&
                clickY >= canvas.height / 2 + 20 && clickY <= canvas.height / 2 + 70) {
                startGame();
            }
        } else if (gameState === 'GAMEOVER') {
            if (clickX >= canvas.width / 2 - 100 && clickX <= canvas.width / 2 + 100 &&
                clickY >= canvas.height / 2 + 60 && clickY <= canvas.height / 2 + 110) {
                startGame();
            }
        }
    });

    function loop() {
        update();
        render();
        if (gameState === 'GAMEOVER') {
            renderGameOver();
        }
        requestAnimationFrame(loop);
    }

    requestAnimationFrame(loop);

})();
