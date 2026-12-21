(function () {
    "use strict";

    const FLIGHT_MS = 5500;
    const MAX_PARTICLES = 680;
    const seen = new Set();
    const active = [];
    const hiddenTurretSquares = new Set();
    const turretIcons = {
        w: {base: new Image(), head: new Image()},
        b: {base: new Image(), head: new Image()}
    };
    for (const color of ["w", "b"]) {
        turretIcons[color].base.src = `assets/facilities/turret-base-${color}.svg`;
        turretIcons[color].head.src = `assets/facilities/turret-head-${color}.svg`;
    }
    let canvas = null;
    let ctx = null;
    let frameId = 0;
    let lastFrame = 0;
    let dpr = 1;

    const clamp = (value, min, max) => Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
    const random = (min, max) => min + Math.random() * (max - min);
    const pointForSquare = square => {
        const element = document.querySelector(`.square[data-r="${square?.r}"][data-c="${square?.c}"]`);
        const board = document.getElementById("board");
        if (!element || !board) return null;
        const rect = element.getBoundingClientRect();
        const boardRect = board.getBoundingClientRect();
        if (![rect.left, rect.top, rect.width, rect.height, boardRect.left, boardRect.top].every(Number.isFinite)) return null;
        return {x: rect.left + rect.width / 2 - boardRect.left, y: rect.top + rect.height / 2 - boardRect.top};
    };
    const squareSize = square => {
        const element = document.querySelector(`.square[data-r="${square?.r}"][data-c="${square?.c}"]`);
        const rect = element?.getBoundingClientRect();
        return rect && Number.isFinite(rect.width) && Number.isFinite(rect.height)
            ? Math.min(rect.width, rect.height)
            : 64;
    };

    function ensureCanvas() {
        if (canvas?.isConnected && ctx) return true;
        canvas = document.createElement("canvas");
        canvas.className = "warfare-cinematic-layer";
        canvas.setAttribute("aria-hidden", "true");
        document.body.appendChild(canvas);
        ctx = canvas.getContext("2d", {alpha: true, desynchronized: true});
        if (!ctx) {
            canvas.remove();
            canvas = null;
            return false;
        }
        return true;
    }

    function resizeCanvas() {
        if (!canvas || !ctx) return;
        dpr = clamp(window.devicePixelRatio || 1, 1, 2);
        const width = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
        const height = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
        const pixelWidth = Math.round(width * dpr);
        const pixelHeight = Math.round(height * dpr);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
            canvas.width = pixelWidth;
            canvas.height = pixelHeight;
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function quadratic(start, control, end, t) {
        const p = clamp(t, 0, 1);
        const q = 1 - p;
        return {
            x: q * q * start.x + 2 * q * p * control.x + p * p * end.x,
            y: q * q * start.y + 2 * q * p * control.y + p * p * end.y
        };
    }

    function flightGeometry(start, end, height) {
        if (!start || !end) return null;
        const distance = Math.hypot(end.x - start.x, end.y - start.y);
        if (!Number.isFinite(distance) || distance < 1) return null;
        const control = {
            x: (start.x + end.x) / 2,
            y: Math.max(24, Math.min(start.y, end.y) - clamp(height, 50, 520))
        };
        const at = t => quadratic(start, control, end, t);
        const angleAt = t => {
            const before = at(Math.max(0, t - 0.002));
            const after = at(Math.min(1, t + 0.002));
            return Math.atan2(after.y - before.y, after.x - before.x);
        };
        return {start, end, control, at, angleAt};
    }

    function nearestPathRatio(missile, point) {
        const from = missile.source;
        // Normalize against the attacker's full route. Using the interception
        // square here makes it look like the interceptor launches after impact.
        const to = missile.target;
        if (!from || !to || !point) return 0.72;
        const length = Math.max(Math.abs(to.r - from.r), Math.abs(to.c - from.c), 1);
        return clamp(Math.max(Math.abs(point.r - from.r), Math.abs(point.c - from.c)) / length, 0.08, 0.92);
    }

    function createParticle(missile, geometry, t, now) {
        const pos = geometry.at(t);
        const angle = geometry.angleAt(t);
        const smoke = Math.random() < 0.62;
        const back = random(15, 31);
        const spread = random(-0.34, 0.34);
        const speed = smoke ? random(18, 68) : random(55, 155);
        const size = smoke ? random(8, 17) : random(4, 9);
        const life = smoke ? random(750, 1450) : random(250, 620);
        missile.particles.push({
            x: pos.x - Math.cos(angle) * back,
            y: pos.y - Math.sin(angle) * back,
            vx: Math.cos(angle + Math.PI + spread) * speed + random(-12, 12),
            vy: Math.sin(angle + Math.PI + spread) * speed + random(-12, 12),
            age: 0,
            life,
            size,
            smoke,
            born: now
        });
    }

    function updateParticles(missile, dt) {
        missile.particles = missile.particles.filter(particle => particle.age < particle.life);
        for (const particle of missile.particles) {
            particle.age += dt;
            particle.x += particle.vx * dt / 1000;
            particle.y += particle.vy * dt / 1000;
            const drag = Math.pow(particle.smoke ? 0.994 : 0.982, dt / 16);
            particle.vx *= drag;
            particle.vy = particle.vy * drag - (particle.smoke ? dt * 0.006 : 0);
            particle.size += dt * (particle.smoke ? 0.014 : 0.003);
        }
        if (missile.particles.length > MAX_PARTICLES)
            missile.particles.splice(0, missile.particles.length - MAX_PARTICLES);
    }

    function drawParticles(missile) {
        for (const particle of missile.particles) {
            const fade = clamp(1 - particle.age / particle.life, 0, 1);
            if (!Number.isFinite(particle.x + particle.y + particle.size) || particle.size <= 0) continue;
            ctx.save();
            if (particle.smoke) {
                ctx.globalAlpha = fade * 0.38;
                const radius = clamp(particle.size, 1, 100);
                const gradient = ctx.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, radius);
                gradient.addColorStop(0, particle.smokeColor || "rgba(218,224,232,.65)");
                gradient.addColorStop(0.45, particle.smokeMid || "rgba(125,143,162,.42)");
                gradient.addColorStop(1, particle.smokeEnd || "rgba(41,54,70,0)");
                ctx.fillStyle = gradient;
                ctx.beginPath();
                ctx.ellipse(particle.x, particle.y, radius * 1.12, radius * 0.78, 0, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.globalAlpha = fade * 0.9;
                ctx.fillStyle = particle.color || "#ffd277";
                ctx.shadowColor = particle.glow || "#ff6a27";
                ctx.shadowBlur = 11;
                ctx.beginPath();
                ctx.arc(particle.x, particle.y, clamp(particle.size, 1, 12), 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }

    function drawMissile(geometry, t, now, scale = 1) {
        const pos = geometry.at(t);
        const angle = geometry.angleAt(t);
        const flicker = Math.sin(now / 42) * 3 + Math.sin(now / 19) * 1.5;
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(angle);
        ctx.scale(scale, scale);
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = "#000";
        ctx.filter = "blur(10px)";
        ctx.beginPath();
        ctx.ellipse(26, 60, 36, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.filter = "none";
        ctx.globalAlpha = 1;
        const flame = ctx.createLinearGradient(-125, 0, -3, 0);
        flame.addColorStop(0, "rgba(220,42,12,0)");
        flame.addColorStop(0.24, "#e83d17");
        flame.addColorStop(0.6, "#ff7625");
        flame.addColorStop(0.86, "#ffc04c");
        flame.addColorStop(1, "#fff6cf");
        ctx.fillStyle = flame;
        ctx.shadowColor = "#ff6428";
        ctx.shadowBlur = 27;
        ctx.beginPath();
        ctx.moveTo(-5, -7);
        ctx.quadraticCurveTo(-46, -17 - flicker, -125, 0);
        ctx.quadraticCurveTo(-46, 17 + flicker, -5, 7);
        ctx.closePath();
        ctx.fill();
        const core = ctx.createLinearGradient(-84, 0, -4, 0);
        core.addColorStop(0, "rgba(255,245,190,0)");
        core.addColorStop(0.5, "#fff0a6");
        core.addColorStop(1, "#fffef0");
        ctx.fillStyle = core;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.moveTo(-4, -3);
        ctx.quadraticCurveTo(-40, -6 - flicker * 0.25, -84, 0);
        ctx.quadraticCurveTo(-40, 6 + flicker * 0.25, -4, 3);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 9;
        ctx.fillStyle = "#aeb9c5";
        ctx.beginPath();
        ctx.moveTo(32, 0);
        ctx.lineTo(15, -7);
        ctx.lineTo(-24, -6);
        ctx.lineTo(-34, 0);
        ctx.lineTo(-24, 6);
        ctx.lineTo(15, 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#e8edf2";
        ctx.fillRect(-22, -4, 35, 8);
        ctx.fillStyle = "#cf3b2c";
        ctx.fillRect(-11, -5, 8, 10);
        ctx.fillStyle = "#596b7e";
        ctx.beginPath();
        ctx.moveTo(-20, -5);
        ctx.lineTo(-34, -17);
        ctx.lineTo(-29, -3);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-20, 5);
        ctx.lineTo(-34, 17);
        ctx.lineTo(-29, 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function drawInterceptExplosion(explosion, now) {
        const age = Math.max(0, now - explosion.started) / 1000;
        const radius = 24 + age * 185;
        const fade = clamp(1 - age / 0.82, 0, 1);
        if (!Number.isFinite(explosion.x + explosion.y + radius)) return;
        ctx.save();
        ctx.globalAlpha = fade;
        const glow = ctx.createRadialGradient(explosion.x, explosion.y, 1, explosion.x, explosion.y, radius);
        glow.addColorStop(0, "rgba(255,255,255,.98)");
        glow.addColorStop(0.16, "rgba(211,239,255,.95)");
        glow.addColorStop(0.42, "rgba(110,190,255,.58)");
        glow.addColorStop(1, "rgba(65,145,255,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(explosion.x, explosion.y, radius, 0, Math.PI * 2);
        ctx.fill();
        for (let ring = 0; ring < 2; ring++) {
            ctx.globalAlpha = fade * (1 - ring * 0.28);
            ctx.strokeStyle = ring === 0 ? "#f4fbff" : "#83caff";
            ctx.lineWidth = ring === 0 ? 3 : 1.5;
            ctx.beginPath();
            ctx.arc(explosion.x, explosion.y, radius * (0.58 + ring * 0.34), 0, Math.PI * 2);
            ctx.stroke();
        }
        if (age < 0.09) {
            ctx.globalAlpha = 1 - age / 0.09;
            ctx.fillStyle = "#fff";
            ctx.beginPath();
            ctx.arc(explosion.x, explosion.y, 19 + age * 100, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = fade;
        for (const shard of explosion.shards) {
            const distance = shard.speed * age;
            const x = explosion.x + Math.cos(shard.angle) * distance;
            const y = explosion.y + Math.sin(shard.angle) * distance;
            if (!Number.isFinite(x + y)) continue;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(shard.rotation + age * 11);
            ctx.fillStyle = "#d9f2ff";
            ctx.fillRect(-shard.radius, -shard.radius / 2, shard.radius * 2, shard.radius);
            ctx.restore();
        }
        ctx.restore();
    }

    function drawExplosion(explosion, now) {
        if (explosion.type === "intercept") {
            drawInterceptExplosion(explosion, now);
            return;
        }
        const age = Math.max(0, now - explosion.started) / 1000;
        const fade = clamp(1 - age / 1.65, 0, 1);
        const radius = 270 * explosion.size * (0.45 + age);
        if (!Number.isFinite(explosion.x + explosion.y + radius) || radius <= 0) return;
        ctx.save();
        ctx.globalAlpha = fade;
        const fireRadius = Math.max(1, radius * (age < 0.22 ? 1.25 : 0.78));
        const fireball = ctx.createRadialGradient(explosion.x, explosion.y, 0, explosion.x, explosion.y, fireRadius);
        fireball.addColorStop(0, "#fffef0");
        fireball.addColorStop(0.16, "#ffe081");
        fireball.addColorStop(0.42, "rgba(255,105,33,.92)");
        fireball.addColorStop(0.72, "rgba(203,42,22,.6)");
        fireball.addColorStop(1, "rgba(54,31,24,0)");
        ctx.fillStyle = fireball;
        ctx.beginPath();
        ctx.arc(explosion.x, explosion.y, fireRadius, 0, Math.PI * 2);
        ctx.fill();
        const glow = ctx.createRadialGradient(explosion.x, explosion.y, 3, explosion.x, explosion.y, radius);
        glow.addColorStop(0, "#fff8cf");
        glow.addColorStop(0.2, "rgba(255,180,62,.78)");
        glow.addColorStop(0.58, "rgba(255,75,38,.5)");
        glow.addColorStop(1, "rgba(255,50,16,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(explosion.x, explosion.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.globalAlpha = fade * 0.3;
        const smokeRadius = 100 + age * 65;
        const smoke = ctx.createRadialGradient(explosion.x, explosion.y - 18, 5, explosion.x, explosion.y - 45, smokeRadius);
        smoke.addColorStop(0, "rgba(76,88,101,.42)");
        smoke.addColorStop(0.55, "rgba(48,60,74,.2)");
        smoke.addColorStop(1, "rgba(35,45,58,0)");
        ctx.fillStyle = smoke;
        ctx.beginPath();
        ctx.ellipse(explosion.x, explosion.y - 48, 80 + age * 35, 48 + age * 30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        for (let ring = 0; ring < 3; ring++) {
            const ringRadius = age * 270 * (1 + ring * 0.17);
            ctx.globalAlpha = fade * (1 - ring * 0.2);
            ctx.strokeStyle = ring === 0 ? "#fff2bd" : ring === 1 ? "#ffad4a" : "#ff5b32";
            ctx.lineWidth = Math.max(2, (7 - ring * 1.5) * explosion.size);
            ctx.beginPath();
            ctx.ellipse(explosion.x, explosion.y, ringRadius, ringRadius * 0.42, -0.08, 0, Math.PI * 2);
            ctx.stroke();
        }
        if (age < 0.2) {
            ctx.globalAlpha = 1 - age / 0.2;
            ctx.fillStyle = "#fff9dd";
            ctx.beginPath();
            ctx.arc(explosion.x, explosion.y, 86 * explosion.size * (1 + age), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = fade;
        for (const shard of explosion.shards) {
            const distance = shard.speed * age;
            const x = explosion.x + Math.cos(shard.angle) * distance;
            const y = explosion.y + Math.sin(shard.angle) * distance + age * age * 130;
            if (!Number.isFinite(x + y)) continue;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(shard.rotation + age * 8);
            ctx.fillStyle = shard.color;
            ctx.shadowColor = "#ff842f";
            ctx.shadowBlur = 8;
            ctx.fillRect(-shard.radius, -shard.radius / 2, shard.radius * 2, shard.radius);
            ctx.restore();
        }
        ctx.restore();
    }

    function makeExplosion(position, now, size = 1, type = "impact") {
        return {
            x: position.x,
            y: position.y,
            started: now,
            size,
            type,
            shards: Array.from({length: type === "intercept" ? 22 : 34}, () => ({
                angle: random(0, Math.PI * 2),
                speed: type === "intercept" ? random(95, 440) : random(70, 360),
                radius: type === "intercept" ? random(1.2, 3.8) : random(2, 6),
                rotation: random(0, Math.PI * 2),
                color: type === "intercept" ? "#d9f2ff" : (Math.random() < 0.5 ? "#f8bd61" : "#ff7238")
            }))
        };
    }

    function interceptorGeometry(start, end, tile, side = 1) {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const bend = Math.min(tile * 0.72, distance * 0.2) * side;
        const control = {
            x: (start.x + end.x) / 2 - dy / distance * bend,
            y: (start.y + end.y) / 2 + dx / distance * bend - tile * 0.14
        };
        const at = t => quadratic(start, control, end, t);
        const angleAt = t => {
            const before = at(Math.max(0, t - 0.006));
            const after = at(Math.min(1, t + 0.006));
            return Math.atan2(after.y - before.y, after.x - before.x);
        };
        return {at, angleAt};
    }

    function drawPatriotMissile(geometry, progress, now, tile) {
        const point = geometry.at(progress);
        const angle = geometry.angleAt(progress);
        const scale = clamp(tile / 68, 0.62, 1.08);
        ctx.save();
        // 짧고 굽은 배기 흔적만 남겨 발사대에서 뻗는 빔처럼 보이지 않게 합니다.
        for (let segment = 0; segment < 8; segment++) {
            const t0 = Math.max(0, progress - 0.25 + segment * 0.03);
            const t1 = Math.min(progress, t0 + 0.045);
            if (t1 <= t0) continue;
            ctx.globalAlpha = 0.48 * (segment + 1) / 8;
            ctx.strokeStyle = segment > 5 ? "#e8fbff" : "#4ccfff";
            ctx.lineWidth = (2.8 - segment * 0.17) * scale;
            ctx.shadowColor = "#2ac7ff";
            ctx.shadowBlur = 8 * scale;
            ctx.beginPath();
            const from = geometry.at(t0);
            const to = geometry.at(t1);
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();
        }
        ctx.translate(point.x, point.y);
        ctx.rotate(angle);
        ctx.scale(scale, scale);
        const flicker = Math.sin(now / 34) * 1.8;
        const flame = ctx.createLinearGradient(-22, 0, -2, 0);
        flame.addColorStop(0, "rgba(23,157,255,0)");
        flame.addColorStop(0.52, "#36bfff");
        flame.addColorStop(1, "#efffff");
        ctx.fillStyle = flame;
        ctx.shadowColor = "#27bfff";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(-3, -3);
        ctx.quadraticCurveTo(-11, -5 - flicker, -23, 0);
        ctx.quadraticCurveTo(-11, 5 + flicker, -3, 3);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 4;
        ctx.fillStyle = "#c9d7df";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(1, -3.2);
        ctx.lineTo(-10, -2.4);
        ctx.lineTo(-12, 0);
        ctx.lineTo(-10, 2.4);
        ctx.lineTo(1, 3.2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#f4fbff";
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(2, -1.5);
        ctx.lineTo(2, 1.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function drawCramTurret(source, target, tile, color, flash = false) {
        const icons = turretIcons[color === "w" ? "w" : "b"];
        const size = tile * 0.82;
        const angle = Math.atan2(target.y - source.y, target.x - source.x);
        const localAngle = -0.627;
        const rotation = angle - localAngle;
        const localX = size * 51 / 128;
        const localY = size * -37 / 128;
        const muzzle = {
            x: source.x + Math.cos(rotation) * localX - Math.sin(rotation) * localY,
            y: source.y + Math.sin(rotation) * localX + Math.cos(rotation) * localY
        };
        ctx.save();
        ctx.translate(source.x, source.y);
        if (icons.base.complete && icons.base.naturalWidth)
            ctx.drawImage(icons.base, -size / 2, -size / 2, size, size);
        ctx.rotate(rotation);
        if (icons.head.complete && icons.head.naturalWidth)
            ctx.drawImage(icons.head, -size / 2, -size / 2, size, size);
        if (flash) {
            const glow = ctx.createRadialGradient(localX, localY, 1, localX, localY, size * 0.16);
            glow.addColorStop(0, "#fff9cf");
            glow.addColorStop(0.3, "#ffc96a");
            glow.addColorStop(1, "rgba(255,116,32,0)");
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.ellipse(localX, localY, size * 0.16, size * 0.09, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
        return muzzle;
    }

    function syncAnimatedTurretSquares() {
        const visibleNow = new Set();
        for (const missile of active) {
            if (missile.finished) continue;
            for (const defense of missile.defenses || []) {
                if (defense.kind !== "turret") continue;
                const icons = turretIcons[defense.color === "w" ? "w" : "b"];
                if (!icons.base.complete || !icons.base.naturalWidth || !icons.head.complete || !icons.head.naturalWidth)
                    continue;
                visibleNow.add(`${defense.source.r},${defense.source.c}`);
            }
        }
        for (const key of hiddenTurretSquares) {
            if (visibleNow.has(key)) continue;
            const [r, c] = key.split(",").map(Number);
            document.querySelector(`.square[data-r="${r}"][data-c="${c}"]`)?.classList.remove("warfare-vfx-turret-active");
            hiddenTurretSquares.delete(key);
        }
        for (const key of visibleNow) {
            if (hiddenTurretSquares.has(key)) continue;
            const [r, c] = key.split(",").map(Number);
            document.querySelector(`.square[data-r="${r}"][data-c="${c}"]`)?.classList.add("warfare-vfx-turret-active");
            hiddenTurretSquares.add(key);
        }
    }

    function drawDefense(missile, now, elapsed) {
        for (const defense of missile.defenses || []) {
            const source = pointForSquare(defense.source);
            const tile = squareSize(defense.source);
            if (!source || !missile.geometry) continue;
            const ratio = nearestPathRatio(missile, defense.interceptPoint || missile.target);
            const contactAt = ratio * missile.duration;
            const contact = missile.geometry.at(ratio);
            if (defense.kind === "patriot") {
                const duration = Math.max(90, Math.min(950, contactAt * 0.34));
                const launchAt = Math.max(0, contactAt - duration);
                const flightDuration = Math.max(1, contactAt - launchAt);
                const end = {...contact};
                if (!defense.intercepted) {
                    const side = Number(defense.facilityId) % 2 ? 1 : -1;
                    end.x -= Math.sin(missile.geometry.angleAt(ratio)) * tile * 0.2 * side;
                    end.y += Math.cos(missile.geometry.angleAt(ratio)) * tile * 0.2 * side;
                }
                if (elapsed >= launchAt && elapsed <= contactAt) {
                    const progress = clamp((elapsed - launchAt) / flightDuration, 0, 1);
                    const side = Number(defense.facilityId) % 2 ? 1 : -1;
                    const path = interceptorGeometry(source, end, tile, side);
                    drawPatriotMissile(path, progress, now, tile);
                }
            } else if (defense.kind === "turret") {
                const rpm = Math.max(60, Number(missile.event.roundsPerMinute) || 3600);
                const interval = 60000 / rpm;
                const total = Math.max(0, Math.min(120, Number(defense.shots) || 0));
                if (!total) continue;
                const travelMs = Math.min(190, Math.max(90, contactAt * 0.12));
                const fireAt = Math.max(0, contactAt - Math.max(total * interval, travelMs + interval));
                const fired = Math.min(total, Math.max(0, Math.floor((elapsed - fireAt) / interval) + 1));
                const lastShotAt = fired ? fireAt + (fired - 1) * interval : -Infinity;
                const movingRatio = clamp(elapsed / missile.duration, 0, ratio);
                const movingTarget = missile.geometry.at(movingRatio);
                const activeFlash = elapsed - lastShotAt >= 0 && elapsed - lastShotAt < 72;
                const muzzle = drawCramTurret(source, movingTarget, tile, defense.color, activeFlash);
                const first = Math.max(0, fired - 10);
                const hitShot = Math.max(0, Number(defense.hitIndex) - 1);
                for (let shot = first; shot < fired; shot++) {
                    const shotAt = fireAt + shot * interval;
                    const travel = clamp((elapsed - shotAt) / travelMs, 0, 1);
                    const targetTime = clamp((shotAt + travelMs) / missile.duration, 0, ratio);
                    const targetPoint = missile.geometry.at(targetTime);
                    const successfulRound = defense.intercepted && shot === hitShot;
                    const sign = shot % 2 ? 1 : -1;
                    const spread = successfulRound ? 0 : tile * (0.24 + ((shot * 17) % 5) * 0.065);
                    const end = {
                        x: targetPoint.x + Math.cos(missile.geometry.angleAt(targetTime) + Math.PI / 2) * spread * sign,
                        y: targetPoint.y + Math.sin(missile.geometry.angleAt(targetTime) + Math.PI / 2) * spread * sign
                    };
                    const tip = {x: muzzle.x + (end.x - muzzle.x) * travel, y: muzzle.y + (end.y - muzzle.y) * travel};
                    ctx.save();
                    ctx.globalAlpha = 0.78 * (1 - travel * 0.5);
                    ctx.strokeStyle = successfulRound ? "#fff3c4" : "#ffcf72";
                    ctx.lineWidth = successfulRound ? 1.6 : 1;
                    ctx.shadowColor = successfulRound ? "#fff0ad" : "#ff9d35";
                    ctx.shadowBlur = successfulRound ? 8 : 4;
                    ctx.beginPath();
                    ctx.moveTo(muzzle.x, muzzle.y);
                    ctx.lineTo(tip.x, tip.y);
                    ctx.stroke();
                    ctx.restore();
                }
            }
        }
    }

    function drawFlight(missile, now) {
        const elapsed = now - missile.started;
        if (elapsed < 0) return;
        const ratio = missile.intercepted ? missile.interceptRatio : 1;
        const flightEnd = missile.duration * ratio;
        if (elapsed < flightEnd) {
            const t = clamp(elapsed / missile.duration, 0, ratio);
            const emissions = Math.max(1, Math.min(3, Math.round((now - missile.lastTrail) / 16)));
            for (let index = 0; index < emissions; index++) createParticle(missile, missile.geometry, t, now);
            missile.lastTrail = now;
            drawDefense(missile, now, elapsed);
            drawParticles(missile);
            drawMissile(missile.geometry, t, now, missile.event.type === "orbitalBreaker" ? 0.28 : 0.32);
            return;
        }
        drawDefense(missile, now, elapsed);
        if (!missile.explosion && (missile.intercepted || missile.hit)) {
            const position = missile.geometry.at(ratio);
            missile.explosion = makeExplosion(position, now, 1, missile.intercepted ? "intercept" : "impact");
            const intercept = missile.intercepted;
            const particleCount = intercept ? 95 : 150;
            for (let index = 0; index < particleCount; index++) {
                const angle = random(0, Math.PI * 2);
                const speed = intercept ? random(65, 390) : random(45, 330);
                const smoke = intercept ? Math.random() < 0.28 : Math.random() < 0.55;
                missile.particles.push({
                    x: position.x,
                    y: position.y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    age: 0,
                    life: intercept ? random(260, 850) : random(450, 1250),
                    size: intercept ? random(1.5, 7) : random(3, 13),
                    smoke,
                    color: intercept ? (smoke ? "#b8dcf3" : "#d9f2ff") : undefined,
                    glow: intercept ? "#87cbff" : undefined,
                    smokeColor: intercept ? "rgba(201,232,255,.6)" : undefined,
                    smokeMid: intercept ? "rgba(106,160,203,.34)" : undefined,
                    smokeEnd: intercept ? "rgba(48,91,132,0)" : undefined
                });
            }
        }
        drawParticles(missile);
        if (missile.explosion) drawExplosion(missile.explosion, now);
        else if (elapsed < missile.duration + 260) {
            const position = missile.geometry.end;
            ctx.save();
            ctx.globalAlpha = clamp(1 - (elapsed - missile.duration) / 260, 0, 1);
            ctx.strokeStyle = "#ffdca0";
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(position.x, position.y, 10 + Math.max(0, elapsed - missile.duration) * 0.08, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        missile.finished = elapsed > missile.duration + 1900 && missile.particles.length === 0;
    }

    function frame(now) {
        if (!ctx || !canvas) return;
        resizeCanvas();
        const dt = clamp(now - (lastFrame || now), 0, 40);
        lastFrame = now;
        ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
        const board = document.getElementById("board");
        const boardRect = board?.getBoundingClientRect();
        if (!boardRect || boardRect.width <= 0 || boardRect.height <= 0) {
            for (const missile of active) missile.finished = true;
        }
        if (!boardRect || boardRect.width <= 0 || boardRect.height <= 0) {
            active.length = 0;
            syncAnimatedTurretSquares();
            frameId = 0;
            return;
        }
        const shake = active.reduce((strength, missile) => {
            if (!missile.explosion) return strength;
            const age = now - missile.explosion.started;
            return Math.max(strength, Math.max(0, 1 - age / 260) * 3.2 * missile.explosion.size);
        }, 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(boardRect.left, boardRect.top, boardRect.width, boardRect.height);
        ctx.clip();
        ctx.translate(boardRect.left, boardRect.top);
        if (shake > 0) ctx.translate(random(-shake, shake), random(-shake, shake));
        for (const missile of active) {
            if (missile.finished) continue;
            const start = pointForSquare(missile.source);
            const end = pointForSquare(missile.target);
            if (!start || !end) {
                missile.finished = true;
                continue;
            }
            const height = clamp(Math.hypot(end.x - start.x, end.y - start.y) * 0.42, 90, 430);
            missile.geometry = flightGeometry(start, end, height);
            if (!missile.geometry) {
                missile.finished = true;
                continue;
            }
            if (dt > 0) updateParticles(missile, dt);
            drawFlight(missile, now);
        }
        ctx.restore();
        for (let index = active.length - 1; index >= 0; index--)
            if (active[index].finished) active.splice(index, 1);
        syncAnimatedTurretSquares();
        if (active.length) frameId = requestAnimationFrame(frame);
        else {
            frameId = 0;
            ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
        }
    }

    function play(event) {
        if (!event?.id || event.animations === false || seen.has(event.id) || !ensureCanvas()) return;
        seen.add(event.id);
        while (seen.size > 40) seen.delete(seen.values().next().value);
        const now = performance.now();
        for (const [index, sourceMissile] of (event.missiles || []).entries()) {
            const source = sourceMissile.source;
            const target = sourceMissile.target;
            if (!source || !target) continue;
            const interceptedBy = (sourceMissile.defenses || []).find(defense => defense.intercepted);
            const interceptPoint = interceptedBy?.interceptPoint || null;
            const geometryTarget = interceptPoint || target;
            const maxSteps = Math.max(Math.abs(geometryTarget.r - source.r), Math.abs(geometryTarget.c - source.c), 1);
            const ratio = interceptedBy ? clamp(Number(sourceMissile.flightRatio) || Math.max(Math.abs(geometryTarget.r - source.r), Math.abs(geometryTarget.c - source.c)) / Math.max(Math.abs(target.r - source.r), Math.abs(target.c - source.c), 1), 0.08, 0.96) : 1;
            active.push({
                id: `${event.id}:${index}`,
                event,
                source,
                target,
                interceptPoint,
                intercepted: Boolean(sourceMissile.intercepted),
                hit: Boolean(sourceMissile.hit),
                defenses: sourceMissile.defenses || [],
                started: now + index * 190,
                duration: event.type === "orbitalBreaker" ? 3800 : FLIGHT_MS,
                interceptRatio: ratio,
                particles: [],
                lastTrail: now,
                explosion: null,
                finished: false,
                geometry: null,
                maxSteps
            });
        }
        if (active.length > 6) active.splice(0, active.length - 6);
        syncAnimatedTurretSquares();
        if (!frameId && active.length) {
            lastFrame = now;
            frameId = requestAnimationFrame(frame);
        }
    }

    window.addEventListener("resize", resizeCanvas, {passive: true});
    window.WarfareVfx = {play, flightDuration: FLIGHT_MS};
})();
