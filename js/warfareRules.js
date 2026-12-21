(function () {
    "use strict";

    const DEFAULT_SETTINGS = Object.freeze({
        launcherPrice: 5000,
        turretPrice: 7000,
        facilityTax: 100,
        repairAp: 1,
        repairCostRate: 0.25,
        repairCooldownTurns: 5,
        launcherLimit: 2,
        turretLimit: 1,
        facilityHp: 2,
        launcherCapacity: 4,
        missilesPerLoad: 2,
        missilePrices: Object.freeze({ssm: 1500, patriot: 2400, orbitalBreaker: 12000}),
        patriotRange: 4,
        patriotChance: 0.7,
        turretRange: 2,
        turretChance: 0.6,
        turretRoundsPerMinute: 3600,
        turretBurstSeconds: 1,
        turretCostPerRound: 2,
        orbitalBreakerAp: 2,
        orbitalBreakerLimit: 3,
        orbitalBreakerCooldownOwnTurns: 5,
        orbitalCannonRepairCost: 7200,
        animationsEnabled: true,
        kingMissileDestructionChance: 0.5
    });

    const MISSILES = Object.freeze({
        ssm: {label: "지대지 미사일", priceKey: "ssm"},
        patriot: {label: "패트리엇", priceKey: "patriot"},
        orbitalBreaker: {label: "궤도파괴미사일", priceKey: "orbitalBreaker"}
    });

    function normalizeSettings(input = {}) {
        const number = (key, min, max, integer = false) => {
            const value = Number(input[key] ?? DEFAULT_SETTINGS[key]);
            const clamped = Number.isFinite(value)
                ? Math.max(min, Math.min(max, value))
                : DEFAULT_SETTINGS[key];
            return integer ? Math.round(clamped) : clamped;
        };
        const missilePrices = {...DEFAULT_SETTINGS.missilePrices};
        for (const key of Object.keys(missilePrices)) {
            const value = Number(input.missilePrices?.[key]);
            if (Number.isFinite(value))
                missilePrices[key] = Math.max(0, Math.round(value));
        }
        return {
            launcherPrice: number("launcherPrice", 0, 1000000, true),
            turretPrice: number("turretPrice", 0, 1000000, true),
            facilityTax: number("facilityTax", 0, 100000, true),
            repairAp: number("repairAp", 0, 9, true),
            repairCostRate: number("repairCostRate", 0, 5),
            repairCooldownTurns: number("repairCooldownTurns", 0, 100, true),
            launcherLimit: number("launcherLimit", 0, 8, true),
            turretLimit: number("turretLimit", 0, 8, true),
            facilityHp: number("facilityHp", 1, 20, true),
            launcherCapacity: number("launcherCapacity", 1, 20, true),
            missilesPerLoad: number("missilesPerLoad", 1, 4, true),
            missilePrices,
            patriotRange: number("patriotRange", 0, 7, true),
            patriotChance: number("patriotChance", 0, 1),
            turretRange: number("turretRange", 0, 7, true),
            turretChance: number("turretChance", 0, 1),
            turretRoundsPerMinute: number("turretRoundsPerMinute", 1, 12000, true),
            turretBurstSeconds: number("turretBurstSeconds", 0.1, 5),
            turretCostPerRound: number("turretCostPerRound", 0, 10000, true),
            orbitalBreakerAp: number("orbitalBreakerAp", 0, 9, true),
            orbitalBreakerLimit: number("orbitalBreakerLimit", 0, 10, true),
            orbitalBreakerCooldownOwnTurns: number("orbitalBreakerCooldownOwnTurns", 0, 100, true),
            orbitalCannonRepairCost: number("orbitalCannonRepairCost", 0, 10000000, true),
            animationsEnabled: input.animationsEnabled !== false,
            kingMissileDestructionChance: number("kingMissileDestructionChance", 0, 1)
        };
    }

    function ensureState(state) {
        state.facilities ||= [];
        state.facilitySerial = Number(state.facilitySerial) || 0;
        state.warfareSettings = normalizeSettings(state.warfareSettings);
        return state;
    }

    function facilityAt(state, r, c) {
        return (state.facilities || []).find(item => item.r === r && item.c === c) || null;
    }

    function isOccupied(state, r, c) {
        return Boolean(state.board?.[r]?.[c] || facilityAt(state, r, c));
    }

    function owned(state, color, kind) {
        return (state.facilities || []).filter(item => item.color === color && (!kind || item.kind === kind));
    }

    function facilityPrice(settings, kind) {
        return kind === "launcher" ? settings.launcherPrice : settings.turretPrice;
    }

    function place(state, color, kind, r, c, canPlace = () => true) {
        ensureState(state);
        const settings = state.warfareSettings;
        const limit = kind === "launcher" ? settings.launcherLimit : kind === "turret" ? settings.turretLimit : 0;
        if (!limit || !Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r > 7 || c < 0 || c > 7)
            return null;
        if (owned(state, color, kind).length >= limit || isOccupied(state, r, c) || !canPlace(r, c))
            return null;
        const facility = {
            id: ++state.facilitySerial,
            kind,
            color,
            r,
            c,
            hp: settings.facilityHp,
            tax: settings.facilityTax,
            ammo: [],
            autoDefense: true,
            repairReadyTurn: 0
        };
        state.facilities.push(facility);
        return facility;
    }

    function damage(state, facility, amount = 1) {
        const current = (state.facilities || []).find(item => item.id === facility?.id);
        if (!current)
            return null;
        current.hp = Math.max(0, Number(current.hp) - Math.max(1, Math.round(Number(amount) || 1)));
        if (current.hp > 0)
            return {destroyed: false, facility: current};
        state.facilities = state.facilities.filter(item => item.id !== current.id);
        return {destroyed: true, facility: current};
    }

    function move(state, facility, r, c) {
        const current = (state.facilities || []).find(item => item.id === facility?.id);
        if (!current || !Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r > 7 || c < 0 || c > 7 || isOccupied(state, r, c))
            return false;
        current.r = r;
        current.c = c;
        return true;
    }

    function repair(state, color, id, player, turnNo, pay) {
        const settings = state.warfareSettings || DEFAULT_SETTINGS;
        const facility = (state.facilities || []).find(item => item.id === id && item.color === color);
        if (!facility || facility.hp >= settings.facilityHp || Number(turnNo) < Number(facility.repairReadyTurn || 0))
            return false;
        const price = Math.ceil(facilityPrice(settings, facility.kind) * settings.repairCostRate);
        if (!pay(price, settings.repairAp))
            return false;
        facility.hp = settings.facilityHp;
        facility.repairReadyTurn = Number(turnNo) + settings.repairCooldownTurns;
        return {facility, price, ap: settings.repairAp};
    }

    function loadMissiles(state, color, launcherId, type, count, player, pay) {
        const settings = state.warfareSettings || DEFAULT_SETTINGS;
        const launcher = (state.facilities || []).find(item => item.id === launcherId && item.color === color && item.kind === "launcher");
        const amount = Math.round(Number(count));
        if (!launcher || !MISSILES[type] || amount < 1 || amount > settings.missilesPerLoad || launcher.ammo.length + amount > settings.launcherCapacity)
            return false;
        if (type === "orbitalBreaker") {
            player.orbitalBreakersPurchased = Number(player.orbitalBreakersPurchased) || 0;
            if (player.orbitalBreakersPurchased + amount > settings.orbitalBreakerLimit)
                return false;
        }
        const price = settings.missilePrices[MISSILES[type].priceKey] * amount;
        if (!pay(price, amount === 1 ? 1 : 1))
            return false;
        for (let i = 0; i < amount; i++)
            launcher.ammo.push(type);
        if (type === "orbitalBreaker")
            player.orbitalBreakersPurchased += amount;
        return {launcher, type, amount, price, ap: 1};
    }

    function inRange(facility, target, radius) {
        return Math.max(Math.abs(facility.r - target.r), Math.abs(facility.c - target.c)) <= radius;
    }

    function trajectory(source, target) {
        if (!source || !target)
            return [target].filter(Boolean);
        const steps = Math.max(Math.abs(target.r - source.r), Math.abs(target.c - source.c), 1);
        const path = [];
        for (let index = 1; index <= steps; index++) {
            const square = {
                r: Math.round(source.r + (target.r - source.r) * index / steps),
                c: Math.round(source.c + (target.c - source.c) * index / steps)
            };
            if (!path.some(item => item.r === square.r && item.c === square.c))
                path.push(square);
        }
        return path;
    }

    function coversPath(facility, path, radius) {
        return path.some(square => inRange(facility, square, radius));
    }

    function resolveDefenses(state, shooter, target, missileType, random = Math.random, source = null, engagement = null) {
        const settings = state.warfareSettings || DEFAULT_SETTINGS;
        if (!state.facilities || !["ssm", "orbitalBreaker"].includes(missileType))
            return {intercepted: false, defenses: []};
        const path = trajectory(source, target);
        const defender = shooter === "w" ? "b" : "w";
        const defenses = [];
        const launchers = owned(state, defender, "launcher").filter(item => item.autoDefense !== false && item.ammo.includes("patriot") && coversPath(item, path, settings.patriotRange));
        for (const launcher of launchers) {
            const ammoIndex = launcher.ammo.indexOf("patriot");
            launcher.ammo.splice(ammoIndex, 1);
            const intercepted = random() < settings.patriotChance;
            const interceptPoint = path.find(square => inRange(launcher, square, settings.patriotRange)) || target;
            defenses.push({kind: "patriot", facilityId: launcher.id, source: {r: launcher.r, c: launcher.c}, interceptPoint, intercepted, shots: 1, cost: 0});
            if (intercepted)
                return {intercepted: true, defenses};
        }
        if (missileType === "ssm") {
            const engagedTurrets = engagement?.engagedTurretIds;
            const turret = owned(state, defender, "turret").find(item =>
                item.autoDefense !== false &&
                !engagedTurrets?.has(item.id) &&
                coversPath(item, path, settings.turretRange)
            );
            if (turret) {
                const shotCount = Math.max(1, Math.round(settings.turretRoundsPerMinute * settings.turretBurstSeconds / 60));
                const affordable = Math.min(shotCount, Math.floor((Number(state.players?.[defender]?.money) || 0) / Math.max(1, settings.turretCostPerRound)));
                const perShotChance = settings.turretChance <= 0
                    ? 0
                    : settings.turretChance >= 1
                        ? 1
                        : 1 - Math.pow(1 - settings.turretChance, 1 / Math.max(1, shotCount));
                let hitIndex = 0;
                for (let shot = 1; shot <= affordable; shot++) {
                    if (random() < perShotChance) {
                        hitIndex = shot;
                        break;
                    }
                }
                const shots = hitIndex || affordable;
                if (shots > 0) {
                    const cost = shots * settings.turretCostPerRound;
                    state.players[defender].money -= cost;
                    engagedTurrets?.add(turret.id);
                    const interceptPoint = path.find(square => inRange(turret, square, settings.turretRange)) || target;
                    defenses.push({kind: "turret", facilityId: turret.id, color: turret.color, source: {r: turret.r, c: turret.c}, interceptPoint, intercepted: Boolean(hitIndex), shots, shotCount, cost, hitIndex});
                    if (hitIndex)
                        return {intercepted: true, defenses};
                }
            }
        }
        return {intercepted: false, defenses};
    }

    const api = {
        DEFAULT_SETTINGS,
        MISSILES,
        normalizeSettings,
        ensureState,
        facilityAt,
        isOccupied,
        owned,
        facilityPrice,
        place,
        damage,
        move,
        repair,
        loadMissiles,
        inRange,
        trajectory,
        coversPath,
        resolveDefenses
    };
    const root = typeof window !== "undefined" ? window : globalThis;
    root.WarfareRules = api;
    if (typeof module !== "undefined" && module.exports)
        module.exports = api;
})();
