const test = require('node:test');
const assert = require('node:assert/strict');
const {env} = require('./gameHarness.cjs');

test('trade exchanges cash and pieces after spending one AP', () => {
    const e = env();
    const {state, window} = e;
    const whitePawn = e.unit('p', 'w');
    const blackPawn = e.unit('p', 'b');
    state.board[6][0] = whitePawn;
    state.board[1][0] = blackPawn;
    state.players.w.money = 2000;
    state.players.b.money = 2000;
    const beforeAp = state.players.w.ap;
    assert.equal(window.handleTradeAction('w', {
        op: 'offer', giveCash: 100, receiveCash: 50,
        givePieces: [whitePawn.id], receivePieces: [blackPawn.id]
    }), true);
    assert.equal(state.players.w.ap, beforeAp - 1);
    assert.equal(state.tradeOffers.length, 1);
    assert.equal(window.handleTradeAction('b', {op: 'accept', id: state.tradeOffers[0].id}), true);
    assert.equal(state.tradeOffers.length, 0);
    assert.equal(state.players.w.money, 1950);
    assert.equal(state.players.b.money, 2050);
    assert.equal(whitePawn.color, 'b');
    assert.equal(blackPawn.color, 'w');
    assert.equal(whitePawn.purchaseLocked, true);
    assert.equal(blackPawn.attackLockedTurns, 3);
    assert.ok(state.board.some(row => row.some(piece => piece === whitePawn)));
    assert.ok(state.board.some(row => row.some(piece => piece === blackPawn)));
});

test('king trade is blocked and replies cost no AP', () => {
    const e = env();
    const {state, window} = e;
    const whiteKing = state.board.flat().find(piece => piece?.type === 'k' && piece.color === 'w');
    const beforeAp = state.players.w.ap;
    assert.equal(window.handleTradeAction('w', {op: 'offer', givePieces: [whiteKing.id]}), false);
    assert.equal(state.players.w.ap, beforeAp);
    assert.equal(window.handleTradeAction('w', {op: 'offer', giveCash: 10}), true);
    const offer = state.tradeOffers[0];
    assert.equal(window.handleTradeAction('b', {op: 'reject', id: offer.id}), true);
    assert.equal(state.players.b.ap, 3);
});
