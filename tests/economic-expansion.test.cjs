const {test} = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/economyExpansion.js');
const {env} = require('./gameHarness.cjs');
const royal = piece => piece?.type === 'k';

function fixture() {
    const e = env();
    e.state.players.w.money = 50000;
    e.state.players.b.money = 20000;
    e.state.facilities = [{id: 1, kind: 'launcher', color: 'b', r: 2, c: 0, hp: 2, ammo: [], autoDefense: true}];
    return e;
}

test('상권은 상하좌우 연결만 계산하고 중심 땅 상실 시 즉시 분할된다', () => {
    const {state} = fixture();
    state.properties = {a2: 'w', b2: 'w', c2: 'w', d3: 'w'};
    let groups = R.districts(state, 'w');
    assert.equal(groups.length, 1);
    assert.equal(groups[0].center, 'b2');
    assert.equal(groups[0].bonus, .25);
    assert.equal(R.upkeep(state, 'w'), 45);
    state.properties.d2 = 'w';
    assert.equal(R.districts(state, 'w')[0].bonus, .5);
    state.properties.b2 = 'b';
    groups = R.districts(state, 'w');
    assert.equal(groups.length, 1);
    assert.deepEqual([...groups[0].cells].sort(), ['c2', 'd2', 'd3']);
    assert.equal(groups[0].bonus, .25);
    delete state.properties.d2;
    assert.equal(R.districts(state, 'w').length, 0);
});

test('상권 통행료와 유지비는 가격 배율 및 기능 설정을 반영한다', () => {
    const e = fixture();
    e.state.properties = {a2: 'w', b2: 'w', c2: 'w'};
    e.state.economyRules.priceMultiplier = 2;
    assert.equal(R.upkeep(e.state, 'w'), 90);
    e.state.economyRules.features.districts = false;
    const base = e.s.propertyToll('a2');
    e.state.economyRules.features.districts = true;
    assert.equal(e.s.propertyToll('a2'), Math.round(base * 1.25));
    e.state.economyRules.features.property = false;
    assert.equal(R.upkeep(e.state, 'w'), 0);
});

test('시설 인수는 예치·AP를 차감하고 소유자 턴에서만 방어하며 중복 정산을 막는다', () => {
    const {state} = fixture();
    const offered = R.offer(state, 'w', 1, royal);
    const request = offered.request;
    assert.equal(request.cost, 7500);
    assert.equal(state.players.w.money, 42500);
    assert.equal(state.players.w.ap, 1);
    assert.equal(R.respond(state, 'b', request.id, true, royal).error, 'turn');
    state.turn = 'b';
    const defended = R.respond(state, 'b', request.id, true, royal);
    assert.equal(defended.status, 'defended');
    assert.equal(state.facilities[0].color, 'b');
    assert.equal(state.players.w.money, 50000 - request.defense);
    assert.equal(state.players.b.money, 20000 - request.defense);
    assert.equal(R.respond(state, 'b', request.id, true, royal).error, 'target');
    assert.equal(R.ensure(state).ledger.w.takeoverSpent, request.defense);
    state.turn = 'w';
    state.players.w.ap = 3;
    assert.equal(R.offer(state, 'w', 1, royal).error, 'cooldown');
});

test('응답 없이 소유자 턴을 마치면 탄약과 내구도를 보존하여 시설을 인수한다', () => {
    const {state} = fixture();
    state.facilities[0].ammo = ['ssm', 'patriot'];
    state.facilities[0].hp = 1;
    const {request} = R.offer(state, 'w', 1, royal);
    assert.equal(request.cost, Math.ceil((5000 + 1500 + 2400) * 1.5));
    assert.equal(R.endTurn(state, 'w', royal).length, 0);
    state.turn = 'b';
    assert.equal(R.endTurn(state, 'b', royal)[0].status, 'acquired');
    assert.equal(state.facilities[0].color, 'w');
    assert.equal(state.facilities[0].hp, 1);
    assert.deepEqual(state.facilities[0].ammo, ['ssm', 'patriot']);
    assert.equal(state.facilities[0].autoDefense, false);
    assert.equal(state.players.b.money, 20000 + request.cost);
});

test('킹 보호·시설 한도·OB 한도·자금·AP·관전 턴·기능 설정을 검증한다', () => {
    const checks = [
        [s => s.board[2][1] = {type: 'k', color: 'b'}, 'protected'],
        [s => s.players.w.money = 0, 'funds'],
        [s => s.players.w.ap = 1, 'ap'],
        [s => s.turn = 'b', 'turn'],
        [s => s.economyRules.features.takeovers = false, 'disabled'],
        [s => s.warfareSettings.launcherLimit = 0, 'limit'],
        [s => {s.players.w.orbitalBreakersPurchased = 3; s.facilities[0].ammo = ['orbitalBreaker'];}, 'obLimit']
    ];
    for (const [change, expected] of checks) {
        const {state} = fixture();
        change(state);
        assert.equal(R.offer(state, 'w', 1, royal).error, expected);
        assert.equal(R.ensure(state).takeovers.length, 0);
    }
});

test('시설 파괴·게임 종료·새 킹 보호는 예치금을 한 번만 전액 반환한다', () => {
    for (const reason of ['destroyed', 'closed', 'protected']) {
        const {state} = fixture();
        R.offer(state, 'w', 1, royal);
        if (reason === 'destroyed') {state.facilities = []; R.cleanup(state); R.cleanup(state);}
        if (reason === 'closed') {R.close(state); R.close(state);}
        if (reason === 'protected') {state.board[2][1] = {type: 'k', color: 'b'}; R.endTurn(state, 'b', royal);}
        assert.equal(state.players.w.money, 50000, reason);
        assert.equal(R.ensure(state).takeovers.length, 0);
    }
});

test('주식 결산은 실현·평가 손익과 누적 매수액 수익률을 구분한다', () => {
    const {state} = fixture();
    state.players.w.holdings = {test: 5};
    state.players.w.stockBasis = {test: 500};
    R.record(state, 'w', 'stockBought', 1000);
    R.record(state, 'w', 'stockRealized', -100);
    R.record(state, 'w', 'missiles', 12000);
    const result = R.report(state, 'w', {test: {price: 50}});
    assert.equal(result.unrealized, -250);
    assert.equal(result.stockReturn, -35);
    assert.equal(result.title, 'badInvestor');
    assert.equal(result.ledger.missiles, 12000);
});

test('실제 이동·통행료·부동산 인수는 현금과 결산 기록을 함께 갱신한다', () => {
    const e = fixture();
    e.state.board[4][0] = e.unit('r');
    e.state.board[4][1] = e.unit('p', 'b');
    e.state.properties.b4 = 'b';
    e.s.makeMove(4, 0, 4, 1);
    assert.ok(R.ensure(e.state).ledger.w.capture > 0);
    assert.ok(R.ensure(e.state).ledger.w.tollPaid > 0);
    e.state.players.w.ap = 3;
    e.state.selected = {r: 4, c: 1};
    e.state.visits.b4 = 1;
    const price = Math.ceil(e.s.propertyPrice('b4') * R.RULES.propertyClaimRate);
    const previous = e.state.players.b.money;
    e.s.buyProperty();
    assert.equal(e.state.properties.b4, 'w');
    assert.equal(e.state.players.b.money, previous + price);
    e.state.turn = 'w';
    e.state.players.w.ap = 3;
    e.state.board[4][1] = e.unit('p', 'b');
    e.state.board[4][2] = e.unit('p', 'w');
    e.state.properties.c4 = 'b';
    e.state.visits.c4 = 1;
    e.state.selected = {r: 4, c: 2};
    const reclaimPrice = Math.ceil(e.s.propertyPrice('c4') * R.RULES.propertyClaimRate);
    const whiteCash = e.state.players.w.money;
    e.s.buyProperty();
    assert.equal(e.state.properties.c4, 'w');
    assert.equal(e.state.players.b.money, previous + price + reclaimPrice);
    assert.equal(e.state.players.w.money, whiteCash - reclaimPrice);
});

test('실제 멀티 전송 상태에는 예치금·요청·결산 장부가 포함된다', () => {
    const e = fixture();
    R.offer(e.state, 'w', 1, royal);
    R.record(e.state, 'w', 'capture', 100);
    const snapshot = e.window.serializeGameState();
    assert.equal(snapshot.economicExpansion.takeovers.length, 1);
    assert.equal(snapshot.economicExpansion.ledger.w.capture, 100);
    assert.equal(snapshot.players.w.money, e.state.players.w.money);
    // 게스트 요청은 기존의 호스트 권한 검사를 거칩니다.
    e.state.turn = 'b';
    assert.equal(e.window.handleWarfareAction('w', {op: 'takeoverOffer', id: 1}), false);
});

test('호스트는 게스트의 빈 땅 구매·점유 땅 인수를 처리하고 범위 밖 선택은 거부한다', () => {
    const e = fixture();
    e.window.multiplayer = {socket: {readyState: 1}, code: 'ROOM', token: 'token', role: 'host'};
    e.state.turn = 'b';
    e.state.visits.b4 = 1;
    e.state.board[4][1] = e.unit('p', 'b');
    e.state.properties.b4 = 'w';
    e.window.handleMultiplayerAction({type: 'buyProperty', selected: {r: 4, c: 1}});
    assert.equal(e.state.properties.b4, 'b');
    e.state.visits.c4 = 1;
    e.window.handleMultiplayerAction({type: 'buyProperty', selected: {r: 4, c: 2}});
    assert.equal(e.state.properties.c4, 'b');
    const cash = e.state.players.b.money;
    e.window.handleMultiplayerAction({type: 'buyProperty', selected: {r: -1, c: 0}});
    assert.equal(e.state.players.b.money, cash);
});

test('실제 턴 전환은 방어 기회를 한 턴 제공하고 이후에만 인수와 상권 유지비를 정산한다', () => {
    const e = fixture();
    e.state.properties = {a2: 'w', b2: 'w', c2: 'w'};
    const {request} = R.offer(e.state, 'w', 1, royal);
    e.s.endTurn();
    assert.equal(e.state.turn, 'b');
    assert.equal(R.ensure(e.state).takeovers.length, 1);
    const sellerCash = e.state.players.b.money;
    e.s.endTurn();
    assert.equal(e.state.turn, 'w');
    assert.equal(e.state.facilities[0].color, 'w');
    assert.equal(e.state.players.b.money, sellerCash + request.cost);
    assert.equal(R.ensure(e.state).ledger.w.districtUpkeep, 45);
    assert.ok(R.ensure(e.state).ledger.w.taxes > 0);
});

test('실제 장전과 기관포 요격 비용은 서로 다른 플레이어 장부에 기록된다', () => {
    const e = fixture();
    e.state.facilities = [
        {id: 1, kind: 'launcher', color: 'w', r: 6, c: 0, hp: 2, ammo: []},
        {id: 2, kind: 'turret', color: 'b', r: 4, c: 0, hp: 2, ammo: [], autoDefense: true}
    ];
    e.s.loadMissiles('w', 1, 'ssm', 1);
    assert.equal(R.ensure(e.state).ledger.w.missiles, 1500);
    e.state.players.w.ap = 3;
    e.state.warfareSettings.turretChance = 0;
    const before = e.state.players.b.money;
    e.s.launchMissiles('w', 1, [{r: 2, c: 0}]);
    assert.equal(R.ensure(e.state).ledger.b.missiles, before - e.state.players.b.money);
    assert.ok(R.ensure(e.state).ledger.b.missiles > 0);
});

test('새 UI는 상대 시설 인수·방어 버튼을 연결하고 결산서를 양쪽 진영에 표시한다', () => {
    const e = fixture();
    class Element {
        constructor() {this.children = []; this.textContent = ''; this.events = {}; this.classList = {toggle() {}};}
        appendChild(child) {this.children.push(child); child.parent = this; return child;}
        replaceChildren() {this.children = [];}
        addEventListener(name, fn) {this.events[name] = fn;}
        setAttribute() {}
        remove() {this.parent.children = this.parent.children.filter(child => child !== this);}
        querySelector(selector) {
            for (const child of this.children) {
                if (child.className === selector.slice(1)) return child;
                const nested = child.querySelector(selector);
                if (nested) return nested;
            }
            return null;
        }
    }
    const nodes = new Map();
    e.s.document.getElementById = id => {
        if (!nodes.has(id)) nodes.set(id, new Element());
        return nodes.get(id);
    };
    e.s.document.createElement = () => new Element();
    const sent = [], host = e.s.economicExpansionHost();
    host.send = action => sent.push(action);
    e.state.selectedFacilityId = 1;
    e.window.EconomicExpansionUI.render(host);
    const offerButton = nodes.get('selectedFacilityActions').querySelector('.takeover-offer').children[0];
    assert.equal(offerButton.disabled, false);
    offerButton.events.click();
    assert.equal(sent[0].op, 'takeoverOffer');
    R.offer(e.state, 'w', 1, royal);
    e.state.turn = 'b';
    e.window.EconomicExpansionUI.render(host);
    assert.equal(nodes.get('takeoverPanel').open, true);
    const card = nodes.get('takeoverList').querySelector('.takeover-request');
    card.children[1].events.click();
    assert.equal(sent[1].op, 'takeoverRespond');
    assert.equal(sent[1].defend, true);
    e.window.EconomicExpansionUI.report(host);
    const grid = nodes.get('economicReport').querySelector('.economic-report-grid');
    assert.equal(grid.children.length, 2);
    assert.ok(grid.children.every(column => column.children.some(child => child.children.length === 24)));
});
