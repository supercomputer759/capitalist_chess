(function () {
    "use strict";

    const defaults = {
        giveSide: "내가 줄 것", receiveSide: "내가 받을 것", selectedCount: "{count}개 선택",
        noPieces: "거래할 수 있는 기물이 없습니다.", selectionHint: "기물을 눌러 교환 목록에 추가하세요. 여러 기물을 선택할 수 있습니다.",
        summary: "{cash} · 기물 {count}개", nothing: "없음", ready: "거래 내용을 확인한 뒤 제안을 보내세요.",
        addAssets: "현금이나 기물을 하나 이상 추가하세요.", turnOnly: "자기 턴에 거래를 제안할 수 있습니다.",
        apRequired: "제안을 보내려면 1 AP가 필요합니다.", invalidCash: "각 진영이 가진 현금 범위 안에서 정수 금액을 입력하세요.",
        clearDraft: "초기화", send: "제안 보내기 · 1 AP", expiryHint: "제안은 60초 동안 유효하며, 수락하면 교환됩니다.",
        incoming: "받은 제안", outgoing: "보낸 제안", observing: "거래 제안", timeLeft: "{seconds}초 남음",
        accept: "수락", reject: "거절", cancel: "취소", emptyList: "진행 중인 거래 제안이 없습니다.",
        pieceUnavailable: "기물 변경됨"
    };
    const t = (key, values = {}) => {
        const text = window.GameLanguage?.text(`trade.${key}`, defaults[key] || key, values) || defaults[key] || key;
        return text.replace(/\{([^}]+)\}/g, (match, key) => values[key] === undefined ? match : String(values[key]));
    };
    const byId = id => document.getElementById(id);
    const drafts = new Map();
    let currentHost, actor = null, wasStarted = false, expiryTimer = null;
    function draft() {
        if (!drafts.has(actor)) drafts.set(actor, {give: new Set(), receive: new Set(), cash: ["0", "0"]});
        return drafts.get(actor);
    }
    function element(parent, tag, text, className) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        parent.appendChild(node);
        return node;
    }
    function amount(id) {
        return Number(byId(id).value);
    }
    function validCash() {
        const {state, actor, opponent} = currentHost;
        return [["tradeGiveCash", actor], ["tradeReceiveCash", opponent]].every(([id, color]) => {
            const value = amount(id);
            return Number.isSafeInteger(value) && value >= 0 && value <= Math.max(0, state.players[color].money);
        });
    }
    function hasAssets() {
        const selected = draft();
        return amount("tradeGiveCash") > 0 || amount("tradeReceiveCash") > 0 || selected.give.size > 0 || selected.receive.size > 0;
    }
    function updateDraft() {
        const selected = draft(), host = currentHost;
        for (const [side, prefix] of [["give", "Give"], ["receive", "Receive"]]) {
            byId(`trade${prefix}Count`).textContent = t("selectedCount", {count: selected[side].size});
            byId(`trade${prefix}Pieces`).querySelectorAll(".trade-piece-choice").forEach(button => {
                button.setAttribute("aria-pressed", String(selected[side].has(button.dataset.pieceId)));
            });
        }
        const summary = byId("tradeDraftSummary");
        summary.replaceChildren();
        element(summary, "span", t("summary", {cash: host.fmt(Math.max(0, amount("tradeGiveCash")) || 0), count: selected.give.size}));
        element(summary, "span", "⇄", "trade-summary-arrow").setAttribute("aria-hidden", "true");
        element(summary, "span", t("summary", {cash: host.fmt(Math.max(0, amount("tradeReceiveCash")) || 0), count: selected.receive.size}));
        const valid = validCash(), filled = hasAssets();
        const status = !host.canCompose ? "turnOnly" : !host.canOffer ? "apRequired" : !valid ? "invalidCash" : !filled ? "addAssets" : "ready";
        byId("tradeDraftStatus").textContent = t(status);
        byId("tradeDraftStatus").classList.toggle("trade-invalid", host.canCompose && !valid);
        byId("sendTradeOffer").disabled = !host.canOffer || !valid || !filled;
        byId("tradeClearDraft").disabled = !host.canCompose || (!filled && valid);
    }
    function clearDraft() {
        const selected = draft();
        selected.give.clear();
        selected.receive.clear();
        selected.cash = ["0", "0"];
        byId("tradeGiveCash").value = "0";
        byId("tradeReceiveCash").value = "0";
        updateDraft();
    }
    function renderPicker(id, side, options) {
        const container = byId(id), selected = draft()[side];
        const available = new Set(options.map(option => option.id));
        for (const id of selected) if (!available.has(id)) selected.delete(id);
        const signature = JSON.stringify([options, t("noPieces")]);
        // 스냅샷이 반복되어도 선택 버튼과 스크롤·키보드 포커스를 유지합니다.
        if (container.dataset.signature !== signature) {
            const scrollTop = container.scrollTop;
            const focusedId = container.contains(document.activeElement) ? document.activeElement.dataset.pieceId : null;
            container.replaceChildren();
            container.dataset.signature = signature;
            for (const option of options) {
                const button = element(container, "button", undefined, "trade-piece-choice");
                button.type = "button";
                button.dataset.pieceId = option.id;
                button.title = `${option.square} · ${option.name}`;
                const icon = element(button, "span", undefined, "trade-piece-icon");
                icon.innerHTML = option.visual;
                icon.querySelectorAll("img").forEach(image => image.draggable = false);
                const copy = element(button, "span", undefined, "trade-piece-copy");
                element(copy, "b", option.name);
                element(copy, "small", option.square);
                element(button, "span", "✓", "trade-piece-check").setAttribute("aria-hidden", "true");
                button.onclick = () => {
                    if (!currentHost.canCompose) return;
                    const chosen = draft()[side];
                    if (chosen.has(option.id)) chosen.delete(option.id);
                    else chosen.add(option.id);
                    updateDraft();
                };
            }
            if (!options.length) element(container, "p", t("noPieces"), "trade-picker-empty");
            container.scrollTop = scrollTop;
            if (focusedId) [...container.querySelectorAll("button")].find(button => button.dataset.pieceId === focusedId)?.focus({preventScroll: true});
        }
        container.querySelectorAll("button").forEach(button => button.disabled = !currentHost.canCompose);
    }
    function offerAssets(parent, color, cash, ids, label) {
        const host = currentHost;
        const side = element(parent, "section", undefined, "trade-offer-side");
        element(side, "small", label + " · " + host.sideName(color));
        element(side, "b", host.fmt(cash), "trade-offer-cash");
        const available = new Map(host.options(color).map(option => [option.id, option]));
        const pieces = element(side, "div", undefined, "trade-offer-pieces");
        for (const id of ids) {
            const piece = available.get(String(id));
            const chip = element(pieces, "span", undefined, "trade-offer-chip");
            if (piece) {
                element(chip, "span", undefined, "trade-piece-icon").innerHTML = piece.visual;
                element(chip, "span", piece.name);
            } else element(chip, "span", t("pieceUnavailable"));
        }
        if (!ids.length) element(pieces, "span", t("selectedCount", {count: 0}), "hint");
    }
    function renderOffers() {
        const host = currentHost, panel = byId("tradeOffersList");
        const offers = host.state.started ? host.state.tradeOffers.filter(offer => offer.expiresAt > Date.now()) : [];
        const signature = JSON.stringify([offers, host.actor, host.canRespond, host.options("w"), host.options("b"), t("incoming")]);
        if (panel.dataset.signature !== signature) {
            panel.dataset.signature = signature;
            panel.replaceChildren();
            for (const offer of offers) {
                const incoming = offer.to === host.actor, outgoing = offer.from === host.actor;
                const article = element(panel, "article", undefined, `trade-offer ${incoming ? "trade-offer-incoming" : ""}`);
                const head = element(article, "header", undefined, "trade-offer-head");
                element(head, "b", t(incoming ? "incoming" : outgoing ? "outgoing" : "observing") + ` #${offer.id}`);
                const clock = element(head, "small", "", "trade-offer-clock");
                clock.dataset.expiresAt = String(offer.expiresAt);
                const exchange = element(article, "div", undefined, "trade-offer-exchange");
                const leftColor = incoming ? offer.to : offer.from;
                offerAssets(exchange, leftColor, incoming ? offer.receiveCash : offer.giveCash, incoming ? offer.receivePieces : offer.givePieces, t("giveSide"));
                element(exchange, "span", "⇄", "trade-summary-arrow").setAttribute("aria-hidden", "true");
                const rightColor = incoming ? offer.from : offer.to;
                offerAssets(exchange, rightColor, incoming ? offer.giveCash : offer.receiveCash, incoming ? offer.givePieces : offer.receivePieces, t("receiveSide"));
                const actions = element(article, "div", undefined, "trade-offer-actions");
                const respond = op => {
                    const button = element(actions, "button", t(op), op === "accept" ? "primary" : "ghost");
                    button.type = "button";
                    button.disabled = !host.canRespond;
                    button.onclick = () => {
                        if (!currentHost.canRespond) return;
                        currentHost.dispatch({op, id: offer.id});
                    };
                };
                if (incoming) {respond("reject"); respond("accept");}
                else if (outgoing) respond("cancel");
            }
            if (!offers.length) element(panel, "p", t("emptyList"), "trade-offers-empty");
        }
        panel.querySelectorAll(".trade-offer-clock").forEach(clock => {
            clock.textContent = t("timeLeft", {seconds: Math.max(0, Math.ceil((Number(clock.dataset.expiresAt) - Date.now()) / 1000))});
        });
        if (offers.length && expiryTimer === null) expiryTimer = setInterval(renderOffers, 1000);
        if (!offers.length && expiryTimer !== null) {clearInterval(expiryTimer); expiryTimer = null;}
    }
    function render(host) {
        if (!byId("tradeGivePieces") || !byId("tradeDraftSummary")) return;
        currentHost = host;
        if (wasStarted && !host.state.started) {drafts.clear(); actor = null;}
        wasStarted = host.state.started;
        if (actor !== host.actor) {
            if (actor) draft().cash = [byId("tradeGiveCash").value, byId("tradeReceiveCash").value];
            actor = host.actor;
            const selected = draft();
            byId("tradeGiveCash").value = selected.cash[0];
            byId("tradeReceiveCash").value = selected.cash[1];
        }
        for (const [prefix, color] of [["Give", host.actor], ["Receive", host.opponent]]) {
            byId(`trade${prefix}Side`).textContent = host.sideName(color);
            byId(`trade${prefix}Side`).dataset.color = color;
            const input = byId(`trade${prefix}Cash`);
            input.max = String(Math.max(0, Math.floor(host.state.players[color].money)));
            input.disabled = !host.canCompose;
            input.oninput = updateDraft;
        }
        renderPicker("tradeGivePieces", "give", host.options(host.actor));
        renderPicker("tradeReceivePieces", "receive", host.options(host.opponent));
        byId("tradeClearDraft").onclick = clearDraft;
        byId("sendTradeOffer").onclick = () => {
            if (!currentHost.canOffer || !validCash() || !hasAssets()) return;
            const selected = draft();
            currentHost.dispatch({op: "offer", giveCash: amount("tradeGiveCash"), receiveCash: amount("tradeReceiveCash"), givePieces: [...selected.give], receivePieces: [...selected.receive]});
        };
        updateDraft();
        renderOffers();
    }
    window.TradeUI = {render, defaults};
})();
