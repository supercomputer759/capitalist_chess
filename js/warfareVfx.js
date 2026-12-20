(function () {
    "use strict";

    const FLIGHT_MS = 5500;
    const MAX_PARTICLES = 680;
    const seen = new Set();
    const active = [];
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
        const to = missile.interceptPoint || missile.target;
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
                gradient.addColorStop(0, "rgba(218,224,232,.65)");
                gradient.addColorStop(0.45, "rgba(125,143,162,.42)");
                gradient.addColorStop(1, "rgba(41,54,70,0)");
                ctx.fillStyle = gradient;
                ctx.beginPath();
                ctx.ellipse(particle.x, particle.y, radius * 1.12, radius * 0.78, 0, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.globalAlpha = fade * 0.9;
                ctx.fillStyle = "#ffd277";
                ctx.shadowColor = "#ff6a27";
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

    function drawExplosion(explosion, now) {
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

    function makeExplosion(position, now, size = 1) {
        return {
            x: position.x,
            y: position.y,
            started: now,
            size,
            shards: Array.from({length: 34}, () => ({
                angle: random(0, Math.PI * 2),
                speed: random(70, 360),
                radius: random(2, 6),
                rotation: random(0, Math.PI * 2),
                color: Math.random() < 0.5 ? "#f8bd61" : "#ff7238"
            }))
        };
    }

    function drawDefense(missile, now, elapsed) {
        for (const defense of missile.defenses || []) {
            const source = pointForSquare(defense.source);
            const aim = pointForSquare(defense.interceptPoint || missile.interceptPoint || missile.target);
            if (!source || !aim) continue;
            const ratio = nearestPathRatio(missile, defense.interceptPoint || missile.target);
            const contactAt = ratio * missile.duration;
            if (defense.kind === "patriot") {
                const launchAt = Math.max(0, contactAt - 650);
                const progress = clamp((elapsed - launchAt) / 650, 0, 1);
                if (elapsed >= launchAt && elapsed <= contactAt + 80 && progress < 1.02) {
                    const point = {x: source.x + (aim.x - source.x) * progress, y: source.y + (aim.y - source.y) * progress};
                    ctx.save();
                    ctx.strokeStyle = "rgba(91,224,255,.6)";
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(source.x, source.y);
                    ctx.lineTo(point.x, point.y);
                    ctx.stroke();
                    ctx.fillStyle = "#a8f2ff";
                    ctx.shadowColor = "#39c7ff";
                    ctx.shadowBlur = 18;
                    ctx.beginPath();
                    ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                }
            } else if (defense.kind === "turret") {
                const rpm = Math.max(60, Number(missile.event.roundsPerMinute) || 3600);
                const interval = 60000 / rpm;
                const total = Math.max(0, Math.min(120, Number(defense.shots) || 0));
                const burst = total * interval;
                const fireAt = Math.max(0, contactAt - burst);
                const fired = Math.min(total, Math.max(0, Math.floor((elapsed - fireAt) / interval) + 1));
                const first = Math.max(0, fired - 8);
                for (let shot = first; shot < fired; shot++) {
                    const shotAt = fireAt + shot * interval;
                    const travel = clamp((elapsed - shotAt) / 190, 0, 1);
                    const targetTime = clamp((shotAt + 190) / missile.duration, 0, ratio);
                    const movingTarget = missile.geometry.at(targetTime);
                    const tip = {x: source.x + (movingTarget.x - source.x) * travel, y: source.y + (movingTarget.y - source.y) * travel};
                    ctx.save();
                    ctx.globalAlpha = 0.8 * (1 - travel * 0.45);
                    ctx.strokeStyle = "#ffe59a";
                    ctx.lineWidth = 1.4;
                    ctx.shadowColor = "#ffad36";
                    ctx.shadowBlur = 8;
                    ctx.beginPath();
                    ctx.moveTo(source.x, source.y);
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
            missile.explosion = makeExplosion(position, now, missile.intercepted ? 0.7 : 1);
            for (let index = 0; index < 150; index++) {
                const angle = random(0, Math.PI * 2);
                const speed = random(45, 330);
                missile.particles.push({
                    x: position.x,
                    y: position.y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    age: 0,
                    life: random(450, 1250),
                    size: random(3, 13),
                    smoke: Math.random() < 0.55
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
        if (!frameId && active.length) {
            lastFrame = now;
            frameId = requestAnimationFrame(frame);
        }
    }

    window.addEventListener("resize", resizeCanvas, {passive: true});
    window.WarfareVfx = {play, flightDuration: FLIGHT_MS};
})();
