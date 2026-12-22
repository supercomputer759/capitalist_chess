(function (root) {
    "use strict";

    const RULES = Object.freeze({
        districtMinimum: 3,
        districtLarge: 5,
        districtUpkeep: 15,
        propertyClaimRate: 2,
        takeoverAP: 2,
        takeoverRate: 1.5,
        defenseRate: .25,
        cooldown: 5
    });
    const Economy = root.EconomyRules || require("./economyRules.js");
    const Warfare = root.WarfareRules || require("./warfareRules.js");
    const FILES = "abcdefgh";
    const colorValid = color => color === "w" || color === "b";
    const enabled = (state, key) => Economy.enabled(state, key);
    const price = (state, amount) => Economy.price(state, amount);
    const position = key => ({r: 8 - Number(key[1]), c: FILES.indexOf(key[0])});
    const square = (r, c) => FILES[c] + (8 - r);
    const neighbors = key => {
        const {r, c} = position(key);
        return [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
            .filter(([row, col]) => row >= 0 && row < 8 && col >= 0 && col < 8)
            .map(([row, col]) => square(row, col));
    };

    function ensure(state) {
        state.economicExpansion ||= {ledger: {}, takeovers: [], cooldowns: {}, serial: 0};
        const data = state.economicExpansion;
        data.ledger ||= {};
        data.takeovers ||= [];
        data.cooldowns ||= {};
        data.serial ||= 0;
        for (const color of ["w", "b"]) data.ledger[color] ||= {};
        return data;
    }
    function record(state, color, category, amount) {
        if (!colorValid(color) || !Number.isFinite(amount)) return;
        const ledger = ensure(state).ledger[color];
        ledger[category] = (ledger[category] || 0) + amount;
    }
    function districts(state, color) {
        if (!enabled(state, "property") || !enabled(state, "districts")) return [];
        const remaining = new Set(Object.keys(state.properties).filter(key => /^[a-h][1-8]$/.test(key) && state.properties[key] === color));
        const groups = [];
        while (remaining.size) {
            const cells = [remaining.values().next().value];
            remaining.delete(cells[0]);
            for (let i = 0; i < cells.length; i++) {
                for (const key of neighbors(cells[i])) if (remaining.delete(key)) cells.push(key);
            }
            if (cells.length < RULES.districtMinimum) continue;
            // 연결 수가 많은 칸을 중심으로 삼고 동률이면 좌표순으로 고정합니다.
            const connected = new Set(cells);
            cells.sort((a, b) => neighbors(b).filter(key => connected.has(key)).length - neighbors(a).filter(key => connected.has(key)).length || a.localeCompare(b));
            groups.push({color, center: cells[0], cells, bonus: cells.length >= RULES.districtLarge ? .5 : .25, upkeep: price(state, cells.length * RULES.districtUpkeep)});
        }
        return groups;
    }
    function districtAt(state, key) {
        const owner = state.properties[key];
        return owner ? districts(state, owner).find(group => group.cells.includes(key)) || null : null;
    }
    function upkeep(state, color) {
        return districts(state, color).reduce((sum, group) => sum + group.upkeep, 0);
    }
    function facilityValue(state, facility) {
        const settings = state.warfareSettings;
        const ammoValue = (facility.ammo || []).reduce((sum, type) => sum + (settings.missilePrices[type] || 0), 0);
        return price(state, Warfare.facilityPrice(settings, facility.kind) + ammoValue);
    }
    function takeoverQuote(state, color, id, isKing) {
        const data = ensure(state), facility = state.facilities.find(item => item.id === id);
        const cost = facility ? Math.ceil(facilityValue(state, facility) * RULES.takeoverRate) : 0;
        const defense = Math.ceil(cost * RULES.defenseRate);
        let error = null;
        if (!colorValid(color) || !state.started || state.gameOver || state.warfareResolving || state.turn !== color) error = "turn";
        else if (!enabled(state, "facilities") || !enabled(state, "takeovers")) error = "disabled";
        else if (!facility || facility.color === color) error = "target";
        else if (data.takeovers.some(item => item.facilityId === id || item.buyer === color)) error = "pending";
        else if ((data.cooldowns[color] || 0) > state.players[color].ownTurns) error = "cooldown";
        else if (state.board.some((row, r) => row.some((unit, c) => unit?.color === facility.color && isKing(unit) && Math.max(Math.abs(r - facility.r), Math.abs(c - facility.c)) <= 1))) error = "protected";
        else if (Warfare.owned(state, color, facility.kind).length >= state.warfareSettings[facility.kind === "launcher" ? "launcherLimit" : "turretLimit"]) error = "limit";
        else if ((state.players[color].orbitalBreakersPurchased || 0) + (facility.ammo || []).filter(type => type === "orbitalBreaker").length > state.warfareSettings.orbitalBreakerLimit) error = "obLimit";
        else if (state.players[color].ap < RULES.takeoverAP) error = "ap";
        else if (state.players[color].money < cost) error = "funds";
        return {facility, cost, defense, error};
    }
    function offer(state, color, id, isKing) {
        const quote = takeoverQuote(state, color, id, isKing);
        if (quote.error) return {error: quote.error};
        const data = ensure(state), p = state.players[color];
        p.money -= quote.cost;
        p.ap -= RULES.takeoverAP;
        data.cooldowns[color] = p.ownTurns + RULES.cooldown;
        const request = {id: ++data.serial, buyer: color, seller: quote.facility.color, facilityId: id, cost: quote.cost, defense: quote.defense, r: quote.facility.r, c: quote.facility.c};
        data.takeovers.push(request);
        return {request};
    }
    function cancel(state, request) {
        state.players[request.buyer].money += request.cost;
        ensure(state).takeovers = ensure(state).takeovers.filter(item => item.id !== request.id);
        return {status: "cancelled", request};
    }
    function settle(state, request, defend, isKing) {
        const data = ensure(state), facility = state.facilities.find(item => item.id === request.facilityId && item.color === request.seller);
        const p = state.players[request.seller];
        if (defend && facility) {
            if (p.money < request.defense) return {error: "funds"};
            p.money -= request.defense;
            const fee = request.defense;
            state.players[request.buyer].money += request.cost - fee;
            record(state, request.seller, "takeoverSpent", request.defense);
            record(state, request.buyer, "takeoverSpent", fee);
        } else {
            const protectedNow = facility && state.board.some((row, r) => row.some((unit, c) => unit?.color === request.seller && isKing(unit) && Math.max(Math.abs(r - facility.r), Math.abs(c - facility.c)) <= 1));
            const limit = facility && state.warfareSettings[facility.kind === "launcher" ? "launcherLimit" : "turretLimit"];
            const buyer = state.players[request.buyer];
            const breakerCount = (facility?.ammo || []).filter(type => type === "orbitalBreaker").length;
            if (!facility || protectedNow || Warfare.owned(state, request.buyer, facility.kind).length >= limit || (buyer.orbitalBreakersPurchased || 0) + breakerCount > state.warfareSettings.orbitalBreakerLimit) return cancel(state, request);
            facility.color = request.buyer;
            facility.autoDefense = false;
            // 인수한 시설을 이용해 OB 게임당 구매 제한을 우회하지 못하게 합니다.
            buyer.orbitalBreakersPurchased = (buyer.orbitalBreakersPurchased || 0) + breakerCount;
            p.money += request.cost;
            record(state, request.buyer, "takeoverSpent", request.cost);
            record(state, request.seller, "takeoverIncome", request.cost);
        }
        data.takeovers = data.takeovers.filter(item => item.id !== request.id);
        return {status: defend && facility ? "defended" : "acquired", request};
    }
    function respond(state, color, id, defend, isKing) {
        if (!state.started || state.gameOver || state.warfareResolving || state.turn !== color) return {error: "turn"};
        const request = ensure(state).takeovers.find(item => item.id === id && item.seller === color);
        return request ? settle(state, request, defend, isKing) : {error: "target"};
    }
    function endTurn(state, color, isKing) {
        return [...ensure(state).takeovers].filter(item => item.seller === color).map(item => settle(state, item, false, isKing));
    }
    function cleanup(state) {
        return [...ensure(state).takeovers].filter(item => !state.facilities.some(facility => facility.id === item.facilityId && facility.color === item.seller)).map(item => cancel(state, item));
    }
    function close(state) {
        for (const request of [...ensure(state).takeovers]) cancel(state, request);
    }
    function report(state, color, stocks) {
        const p = state.players[color], ledger = {...ensure(state).ledger[color]};
        let marketValue = 0, basis = 0;
        for (const [key, qty] of Object.entries(p.holdings || {})) {
            marketValue += qty * (stocks[key]?.price || 0);
            basis += p.stockBasis?.[key] || 0;
        }
        const unrealized = marketValue - basis;
        const profit = (ledger.stockRealized || 0) + unrealized;
        const stockReturn = ledger.stockBought > 0 ? profit / ledger.stockBought * 100 : null;
        const title = stockReturn !== null && stockReturn <= -20 ? "badInvestor"
            : stockReturn !== null && stockReturn >= 20 ? "investor"
            : (ledger.missiles || 0) >= 10000 ? "warmonger"
            : (ledger.tollIncome || 0) >= 1000 ? "landlord"
            : (ledger.capture || 0) >= 3000 ? "hunter" : "survivor";
        return {cash: p.money, debt: (p.creditDebt || 0) + (p.pendingInterest || 0), ledger, marketValue, unrealized, stockReturn, title};
    }

    const api = {RULES, ensure, record, districts, districtAt, upkeep, takeoverQuote, offer, respond, endTurn, cleanup, close, report};
    root.EconomicExpansion = api;
    if (typeof module !== "undefined") module.exports = api;
})(typeof window === "undefined" ? globalThis : window);
