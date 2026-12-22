(function () {
    "use strict";
    const R = window.EconomicExpansion;
    const defaults = {
        districtTitle: "부동산 상권", takeoverTitle: "시설 적대적 인수", report: "경기 후 결산서",
        districtRules: "상하좌우 연결 3칸: 통행료 +25% / 5칸: +50%. 상권 땅마다 자기 턴에 유지비 $15를 냅니다(가격 배율 적용). 땅을 잃으면 연결과 보너스를 다시 계산합니다.",
        districtEmpty: "형성된 상권이 없습니다. 방문한 땅을 매입해 연결해 보세요.",
        district: "{side} · 중심 {center} · {count}칸 · 통행료 +{bonus}% · 유지비 {upkeep}/턴",
        districtTile: "상권 중심 {center} · 연결 {count}칸 · 통행료 +{bonus}%",
        propertyClaim: "점유한 상대 땅 인수 · {amount} · 1 AP",
        propertyClaimHint: "자기 기물로 점유한 상대 땅을 현재 가치의 200%에 인수할 수 있습니다. 다시 되찾을 때도 같은 가격이며 대금은 이전 소유자에게 지급됩니다.",
        propertyClaimed: "{square} 땅 인수 · {amount}",
        takeoverRules: "인수 제안: 탄약 포함 가치의 150% 예치 · 2 AP · 자기 턴 5회 대기. 상대는 다음 자기 턴에 방어금(예치금의 25%)을 내거나 매각합니다. 응답 없이 턴을 마치면 매각됩니다. 방어 성공 시 인수자도 25% 수수료를 잃습니다. 킹 주변 1칸 시설은 보호됩니다.",
        takeoverExtra: "시설이 사라지거나 인수 제한에 걸리면 예치금 전액을 돌려받습니다. 인수한 시설은 자동 방어가 꺼져 있으므로 직접 켜 주세요.",
        takeoverEmpty: "진행 중인 시설 인수가 없습니다. 상대 시설을 선택하면 인수 버튼이 표시됩니다.",
        offer: "시설 인수 제안 · {amount} · 2 AP", defend: "방어 · {amount}", concede: "매각 · +{amount}",
        request: "{buyer} → {seller} · {facility} · {square} · 예치 {amount}",
        wait: "소유자의 다음 턴 종료까지 응답 대기", offered: "시설 인수 제안이 접수되었습니다. 상대의 다음 턴에 응답할 수 있습니다.",
        acquired: "시설 인수가 완료되었습니다. 소유자에게 예치금을 지급했습니다.", defended: "시설 인수를 방어했습니다. 양측 방어금·수수료가 정산되었습니다.", cancelled: "시설 인수가 취소되어 예치금을 전액 반환했습니다.",
        turn: "자기 턴에만 가능합니다.", disabled: "현재 경제 규칙에서 비활성화되어 있습니다.", target: "인수할 대상을 찾을 수 없습니다.",
        pending: "이미 진행 중인 인수가 있습니다.", cooldown: "시설 인수 대기시간 중입니다.", protected: "킹 주변 1칸에 있는 시설은 인수할 수 없습니다.",
        limit: "시설 보유 한도에 도달했습니다.", ap: "AP가 부족합니다. 인수 제안에는 2 AP가 필요합니다.", funds: "자금이 부족합니다.",
        obLimit: "OB의 게임당 구매 한도를 초과하는 시설은 인수할 수 없습니다.",
        upkeep: "{side} 상권 유지비 -{amount}",
        cash: "최종 현금", debt: "남은 부채·이자", capture: "포획·시설 파괴 수익", taxes: "납부한 유지세", missiles: "미사일·궤도포·기관포 지출",
        stockRealized: "주식 실현 손익", stockUnrealized: "보유 주식 평가 손익", stockReturn: "주식 총 매수액 대비 수익률", noStocks: "주식 거래 없음",
        tollIncome: "통행료 수익", tollPaid: "지불한 통행료", districtUpkeep: "상권 유지비", takeoverSpent: "시설 인수·방어 지출", takeoverIncome: "시설 매각 수입",
        badInvestor: "체스는 해도 투자는…", investor: "거래소의 큰손", warmonger: "군수산업 VIP", landlord: "체스판 건물주", hunter: "현상금 사냥꾼", survivor: "자본주의 생존자",
        returnNote: "주식 수익률은 실현·평가 손익의 합을 누적 매수액으로 나눈 값입니다. 지출 항목은 서로 중복되지 않습니다."
    };
    const t = (key, values = {}) => {
        const text = window.GameLanguage?.text(`capital.${key}`, defaults[key] || key, values) || defaults[key] || key;
        return text.replace(/\{([^}]+)\}/g, (match, name) => values[name] === undefined ? match : String(values[name]));
    };
    function node(parent, tag, text, className) {
        const element = document.createElement(tag);
        if (text !== undefined) element.textContent = text;
        if (className) element.className = className;
        parent.appendChild(element);
        return element;
    }
    function button(parent, text, action, disabled) {
        const element = node(parent, "button", text);
        element.type = "button";
        element.disabled = disabled;
        element.addEventListener("click", action);
        return element;
    }
    function renderTile(host, key) {
        const target = document.getElementById("districtTileInfo");
        if (!target) return;
        target.replaceChildren();
        const {state, fmt, canAct, claimProperty} = host;
        const group = R.districtAt(state, key);
        if (group) node(target, "p", t("districtTile", {center: group.center, count: group.cells.length, bonus: group.bonus * 100}), "hint");
        const owner = state.properties[key];
        const unit = state.board[8 - Number(key[1])]?.["abcdefgh".indexOf(key[0])];
        if (owner && owner !== state.turn && unit?.color === state.turn && window.EconomyRules.enabled(state, "property")) {
            button(target, t("propertyClaim", {amount: fmt(host.propertyClaimPrice(key))}), () => claimProperty(key), !canAct());
        }
    }
    function render(host) {
        const {state, fmt, sideName, facilityName, canAct, send} = host;
        const data = R.ensure(state), actor = host.actor();
        const districtList = document.getElementById("districtList");
        const districtPanel = document.getElementById("districtPanel");
        if (districtPanel) districtPanel.hidden = !window.EconomyRules.enabled(state, "property") || !window.EconomyRules.enabled(state, "districts");
        const groups = ["w", "b"].flatMap(color => R.districts(state, color));
        if (districtList) {
            districtList.replaceChildren();
            node(districtList, "p", t("districtRules"), "hint");
            node(districtList, "p", t("propertyClaimHint"), "hint");
            for (const group of groups) node(districtList, "p", t("district", {side: sideName(group.color), center: group.center, count: group.cells.length, bonus: group.bonus * 100, upkeep: fmt(group.upkeep)}), "district-summary");
            if (!groups.length) node(districtList, "p", t("districtEmpty"), "hint");
        }
        document.querySelectorAll(".square").forEach(element => {
            const key = "abcdefgh"[Number(element.dataset.c)] + (8 - Number(element.dataset.r));
            const group = groups.find(item => item.center === key);
            element.classList.toggle("district-center", Boolean(group));
            element.querySelector(".district-center-mark")?.remove();
            if (group) {
                const mark = node(element, "span", "◆", "district-center-mark");
                mark.setAttribute("aria-hidden", "true");
            }
        });
        const list = document.getElementById("takeoverList");
        const panel = document.getElementById("takeoverPanel");
        if (panel) panel.hidden = !window.EconomyRules.enabled(state, "facilities") || !window.EconomyRules.enabled(state, "takeovers");
        if (list) {
            list.replaceChildren();
            node(list, "p", t("takeoverRules"), "hint");
            node(list, "p", t("takeoverExtra"), "hint");
            for (const request of data.takeovers) {
                const facility = state.facilities.find(item => item.id === request.facilityId);
                const card = node(list, "div", undefined, "takeover-request");
                node(card, "b", t("request", {buyer: sideName(request.buyer), seller: sideName(request.seller), facility: facilityName(facility?.kind || "launcher"), square: "abcdefgh"[facility?.c ?? request.c] + (8 - (facility?.r ?? request.r)), amount: fmt(request.cost)}));
                if (request.seller === actor && canAct()) {
                    button(card, t("defend", {amount: fmt(request.defense)}), () => send({op: "takeoverRespond", id: request.id, defend: true}), state.players[actor].money < request.defense);
                    button(card, t("concede", {amount: fmt(request.cost)}), () => send({op: "takeoverRespond", id: request.id, defend: false}), false);
                    if (panel) panel.open = true;
                } else node(card, "p", t("wait"), "hint");
            }
            if (!data.takeovers.length) node(list, "p", t("takeoverEmpty"), "hint");
        }
        const actions = document.getElementById("selectedFacilityActions");
        actions?.querySelector(".takeover-offer")?.remove();
        const facility = state.facilities.find(item => item.id === state.selectedFacilityId);
        if (facility && facility.color !== actor && actions && window.EconomyRules.enabled(state, "takeovers")) {
            const quote = R.takeoverQuote(state, actor, facility.id, host.isKing);
            const section = node(actions, "div", undefined, "takeover-offer");
            button(section, t("offer", {amount: fmt(quote.cost)}), () => send({op: "takeoverOffer", id: facility.id}), !canAct() || Boolean(quote.error));
            if (quote.error) node(section, "p", t(quote.error), "hint");
        }
        if (state.selected) renderTile(host, "abcdefgh"[state.selected.c] + (8 - state.selected.r));
        else document.getElementById("districtTileInfo")?.replaceChildren();
    }
    function report(host) {
        const target = document.getElementById("economicReport");
        if (!target) return;
        target.replaceChildren();
        node(target, "h3", t("report"));
        const grid = node(target, "div", undefined, "economic-report-grid");
        for (const color of ["w", "b"]) {
            const result = R.report(host.state, color, host.stocks);
            const column = node(grid, "section");
            node(column, "h4", host.sideName(color));
            node(column, "strong", t(result.title), "economic-report-title");
            const rows = [["cash", result.cash], ["debt", result.debt], ["capture", result.ledger.capture], ["taxes", result.ledger.taxes], ["missiles", result.ledger.missiles], ["stockRealized", result.ledger.stockRealized], ["stockUnrealized", result.unrealized], ["tollIncome", result.ledger.tollIncome], ["tollPaid", result.ledger.tollPaid], ["districtUpkeep", result.ledger.districtUpkeep], ["takeoverSpent", result.ledger.takeoverSpent], ["takeoverIncome", result.ledger.takeoverIncome]];
            const dl = node(column, "dl");
            for (const [label, amount] of rows) {
                node(dl, "dt", t(label));
                node(dl, "dd", host.fmt(Math.round(amount || 0)));
            }
            node(column, "p", t("stockReturn") + ": " + (result.stockReturn === null ? t("noStocks") : `${result.stockReturn >= 0 ? "+" : ""}${result.stockReturn.toFixed(1)}%`));
        }
        node(target, "p", t("returnNote"), "hint");
    }
    window.EconomicExpansionUI = {render, renderTile, report, t, defaults};
})();
