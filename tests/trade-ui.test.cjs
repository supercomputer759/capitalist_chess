const {test} = require('node:test');
const assert = require('node:assert/strict');
const {env} = require('./gameHarness.cjs');

function setup(role = 'single') {
    const e = env(), nodes = new Map(), doc = e.s.document;
    class Element {
        constructor(tag = 'div') {
            this.tagName = tag;
            this.children = [];
            this.dataset = {};
            this.value = '0';
            this.scrollTop = 0;
            this.classList = {toggle() {}};
            this.attributes = {};
        }
        appendChild(child) {this.children.push(child); return child;}
        replaceChildren() {this.children = [];}
        setAttribute(key, value) {this.attributes[key] = value;}
        contains(node) {return this === node || this.children.some(child => child.contains(node));}
        focus() {doc.activeElement = this;}
        querySelectorAll(selector) {
            return this.children.flatMap(child => [
                ...((selector.startsWith('.') ? (child.className || '').split(' ').includes(selector.slice(1)) : child.tagName === selector) ? [child] : []),
                ...child.querySelectorAll(selector)
            ]);
        }
    }
    doc.getElementById = id => {
        if (!nodes.has(id)) nodes.set(id, new Element());
        return nodes.get(id);
    };
    doc.createElement = tag => new Element(tag);
    doc.querySelectorAll = () => [];
    const actions = [];
    if (role !== 'single') e.window.multiplayer = {socket: {readyState: 1}, code: 'ROOM', token: 'token', role, sendAction: action => actions.push(action)};
    e.state.players.w.money = 2000;
    e.state.players.b.money = 2000;
    const white = e.unit('p'), rook = e.unit('r'), black = e.unit('n', 'b');
    e.state.board[6][0] = white;
    e.state.board[6][1] = rook;
    e.state.board[1][0] = black;
    const get = id => doc.getElementById(id);
    const choices = id => get(id).querySelectorAll('.trade-piece-choice');
    const render = () => e.s.renderTradePanel();
    return {...e, nodes, get, choices, render, actions, white, rook, black};
}

test('기물 아이콘을 클릭해 복수 선택하고 기존 거래 처리로 보낸다', () => {
    const e = setup();
    e.render();
    assert.equal(e.choices('tradeGivePieces').length, 2);
    assert.equal(e.get('sendTradeOffer').disabled, true);
    const buttons = e.choices('tradeGivePieces');
    assert.ok(buttons[0].children[0].innerHTML.includes('assets/pieces/wp.png'));
    buttons[0].onclick();
    buttons[1].onclick();
    e.choices('tradeReceivePieces')[0].onclick();
    e.get('tradeGiveCash').value = '150';
    e.get('tradeGiveCash').oninput();
    assert.equal(e.get('sendTradeOffer').disabled, false);
    e.get('sendTradeOffer').onclick();
    const offer = e.state.tradeOffers[0];
    assert.equal(offer.giveCash, 150);
    assert.deepEqual([...offer.givePieces], [e.white.id, e.rook.id]);
    assert.deepEqual([...offer.receivePieces], [e.black.id]);
    assert.equal(e.state.players.w.ap, 2);
});

test('반복 렌더는 현금 입력·선택 버튼·스크롤을 유지하고 사라진 기물만 선택 해제한다', () => {
    const e = setup();
    e.render();
    const original = e.choices('tradeGivePieces')[0];
    original.onclick();
    e.get('tradeGiveCash').value = '250';
    e.get('tradeGivePieces').scrollTop = 76;
    e.render();
    assert.equal(e.choices('tradeGivePieces')[0], original);
    assert.equal(original.attributes['aria-pressed'], 'true');
    assert.equal(e.get('tradeGiveCash').value, '250');
    assert.equal(e.get('tradeGivePieces').scrollTop, 76);
    e.state.board[5][0] = e.state.board[6][0];
    e.state.board[6][0] = null;
    original.focus();
    e.render();
    const moved = e.choices('tradeGivePieces').find(button => button.dataset.pieceId === e.white.id);
    assert.equal(moved.attributes['aria-pressed'], 'true');
    assert.equal(e.s.document.activeElement, moved);
    assert.equal(moved.title.startsWith('a3'), true);
    e.state.board[5][0] = null;
    e.render();
    assert.equal(e.get('tradeGiveCount').textContent, '0개 선택');
});

test('빈 제안·자금 초과·소수·잘못된 금액은 보내지 않고 초기화는 선택과 금액을 지운다', () => {
    const e = setup();
    e.render();
    for (const value of ['0', '-1', '2001', '1.5', 'NaN', 'Infinity']) {
        e.get('tradeGiveCash').value = value;
        e.get('tradeGiveCash').oninput();
        assert.equal(e.get('sendTradeOffer').disabled, true, value);
        e.get('sendTradeOffer').onclick();
        assert.equal(e.state.tradeOffers.length, 0);
    }
    e.get('tradeGiveCash').value = '10';
    e.choices('tradeGivePieces')[0].onclick();
    e.get('tradeClearDraft').onclick();
    assert.equal(e.get('tradeGiveCash').value, '0');
    assert.equal(e.get('tradeGiveCount').textContent, '0개 선택');
    assert.equal(e.get('sendTradeOffer').disabled, true);
});

test('게스트 제안은 호스트로 전송하고 상대 턴·관전에서는 선택과 전송이 막힌다', () => {
    const e = setup('guest');
    e.state.turn = 'b';
    e.render();
    e.choices('tradeGivePieces')[0].onclick();
    e.get('sendTradeOffer').onclick();
    assert.equal(e.actions[0].type, 'trade');
    assert.equal(e.actions[0].givePieces[0], e.black.id);
    e.state.turn = 'w';
    e.render();
    assert.equal(e.get('sendTradeOffer').disabled, true);
    assert.equal(e.choices('tradeGivePieces')[0].disabled, true);
    e.get('sendTradeOffer').onclick();
    assert.equal(e.actions.length, 1);
    e.window.multiplayer.role = 'spectator';
    e.render();
    assert.equal(e.get('tradeGiveCash').disabled, true);
});

test('제안 카드는 받을 자산과 줄 자산을 구분하고 수락·만료 상태를 연결한다', () => {
    const e = setup('guest');
    e.state.tradeOffers.push({id: 1, from: 'w', to: 'b', giveCash: 100, receiveCash: 50, givePieces: [e.white.id], receivePieces: [e.black.id], expiresAt: Date.now() + 60000});
    e.render();
    const panel = e.get('tradeOffersList');
    assert.equal(panel.querySelectorAll('.trade-offer').length, 1);
    assert.equal(panel.querySelectorAll('.trade-offer-cash')[0].textContent, '$50');
    assert.equal(panel.querySelectorAll('.trade-offer-cash')[1].textContent, '$100');
    const buttons = panel.querySelectorAll('button');
    buttons.find(button => button.textContent === '수락').onclick();
    assert.equal(e.actions[0].op, 'accept');
    assert.equal(e.actions[0].id, 1);
    e.state.tradeOffers[0].expiresAt = Date.now() - 1;
    e.render();
    assert.equal(panel.querySelectorAll('.trade-offer').length, 0);
    assert.equal(e.state.tradeOffers.length, 1);
});
