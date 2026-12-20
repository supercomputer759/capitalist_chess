(function () {
    "use strict";

    const seen = new Set();
    const squareCenter = square => {
        const element = document.querySelector(`.square[data-r="${square?.r}"][data-c="${square?.c}"]`);
        if (!element)
            return null;
        const rect = element.getBoundingClientRect();
        return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
    };

    function projectile(from, to, className, duration = 700) {
        const start = squareCenter(from);
        const end = squareCenter(to);
        if (!start || !end)
            return;
        const element = document.createElement("i");
        element.className = `warfare-projectile ${className}`;
        element.style.left = `${start.x}px`;
        element.style.top = `${start.y}px`;
        element.style.setProperty("--dx", `${end.x - start.x}px`);
        element.style.setProperty("--dy", `${end.y - start.y}px`);
        element.style.setProperty("--distance", `${Math.hypot(end.x - start.x, end.y - start.y)}px`);
        element.style.setProperty("--angle", `${Math.atan2(end.y - start.y, end.x - start.x)}rad`);
        element.style.setProperty("--flight-time", `${duration}ms`);
        document.body.appendChild(element);
        setTimeout(() => element.remove(), duration + 150);
    }

    function impact(square, hit) {
        if (!hit)
            return;
        const point = squareCenter(square);
        if (!point)
            return;
        const element = document.createElement("i");
        element.className = "warfare-impact";
        element.style.left = `${point.x}px`;
        element.style.top = `${point.y}px`;
        document.body.appendChild(element);
        setTimeout(() => element.remove(), 650);
    }

    function play(event) {
        if (!event?.id || event.animations === false || seen.has(event.id))
            return;
        seen.add(event.id);
        while (seen.size > 30)
            seen.delete(seen.values().next().value);
        for (const missile of event.missiles || []) {
            projectile(missile.source, missile.target, "warfare-ssm", 700);
            let impactDelay = 760;
            for (const defense of missile.defenses || []) {
                if (defense.kind === "patriot") {
                    projectile(defense.source, missile.target, "warfare-patriot", 450);
                    continue;
                }
                const rounds = Math.max(0, Math.min(120, Number(defense.shots) || 0));
                const interval = 60000 / Math.max(60, Number(event.roundsPerMinute) || 3600);
                for (let shot = 1; shot <= rounds; shot++) {
                    setTimeout(() => projectile(defense.source, missile.target, "warfare-tracer", 250), (shot - 1) * interval);
                }
                impactDelay = Math.max(impactDelay, (rounds - 1) * interval + 300);
            }
            const lastDefense = missile.defenses?.at(-1);
            const stoppedAt = missile.intercepted && lastDefense ? lastDefense.source : missile.target;
            setTimeout(() => impact(stoppedAt, missile.intercepted || missile.hit), impactDelay);
        }
    }

    window.WarfareVfx = {play};
})();
