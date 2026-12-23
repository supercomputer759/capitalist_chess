const test = require('node:test');
const assert = require('node:assert/strict');
const ChaosAI = require('../js/chaosAI.js');
const PSYCHO = require('../js/psycho.js');
const GAMBLER = require('../js/gambler.js');
const CHAOSGPT = require('../js/chaosgpt.js');

function harness(random = () => 0.5) {
    const state = {started: true, gameOver: false, turn: 'b'};
    const timers = [];
    const calls = {actions: [], turns: 0};
    const config = {enabled: true, botColor: 'b', minActions: 2, maxActions: 2, minDelay: 300, maxDelay: 1000, earlyEndChance: 0};
    ChaosAI.start({
        state,
        config,
        getCandidates: () => ['move', 'teleport'],
        execute: action => calls.actions.push(action),
        endTurn: () => { calls.turns++; state.turn = 'w'; },
        random,
        wait: (callback, delay) => { timers.push({callback, delay}); return timers.length; }
    });
    return {state, timers, calls, config};
}

test('CRASH runs the configured number of actions then ends its turn', () => {
    const h = harness();
    assert.equal(h.timers[0].delay, 650);
    h.timers.shift().callback();
    h.timers.shift().callback();
    h.timers.shift().callback();
    assert.equal(h.calls.actions.length, 2);
    assert.equal(h.calls.turns, 1);
    assert.equal(h.state.turn, 'w');
});

test('CRASH can pass with zero actions', () => {
    const state = {started: true, gameOver: false, turn: 'b'};
    const timers = [];
    let ended = 0;
    ChaosAI.start({
        state,
        config: {enabled: true, botColor: 'b', minActions: 0, maxActions: 0, minDelay: 300, maxDelay: 1000},
        getCandidates: () => ['move'], execute() {}, endTurn: () => ended++, random: () => 0,
        wait: callback => (timers.push(callback), timers.length)
    });
    timers.shift()();
    assert.equal(ended, 1);
});

test('CRASH stops without acting after the game ends', () => {
    const h = harness();
    h.state.gameOver = true;
    h.timers.shift().callback();
    assert.equal(h.calls.actions.length, 0);
    assert.equal(h.calls.turns, 0);
});

test('PSYCHO keeps the requested destruction weights and makes king sacrifice possible', () => {
    assert.deepEqual({...PSYCHO.actionWeights}, {
        enemyCapture: 20,
        friendlyCapture: 20,
        remove: 15,
        teleport: 15,
        spawn: 10,
        transform: 5,
        ability: 15
    });
    assert.equal(PSYCHO.personality.protectOwnKing, false);
    assert.equal(PSYCHO.personality.protectAlliedPieces, false);
    assert.equal(PSYCHO.personality.allowSelfCapture, true);
    assert.equal(PSYCHO.turn.randomEnd, true);
});

test('PSYCHO selects an available behavior by its category weight', () => {
    const candidates = [
        {category: 'enemyCapture', name: 'enemy'},
        {category: 'friendlyCapture', name: 'ally'},
        {category: 'remove', name: 'remove'},
        {category: 'teleport', name: 'teleport'},
        {category: 'spawn', name: 'spawn'},
        {category: 'transform', name: 'transform'},
        {category: 'ability', name: 'ability'}
    ];
    assert.equal(ChaosAI.chooseAction(candidates, PSYCHO, () => 0.19).name, 'enemy');
    assert.equal(ChaosAI.chooseAction(candidates, PSYCHO, () => 0.20).name, 'ally');
    assert.equal(ChaosAI.chooseAction(candidates, PSYCHO, () => 0.40).name, 'remove');
});

test('CRASH can still choose any action uniformly and economics keep a separate chance', () => {
    const candidates = [{category: 'enemyCapture', name: 'enemy'}, {category: 'economy', name: 'job'}];
    assert.equal(ChaosAI.chooseAction(candidates, null, () => 0.9).name, 'job');
    assert.equal(ChaosAI.chooseAction(candidates, PSYCHO, () => 0.14).name, 'job');
});

test('GAMBLER exposes the requested economic risk weights', () => {
    assert.deepEqual({...GAMBLER.actionWeights}, {
        piecePurchase: 20,
        stockInvestment: 15,
        propertyInvestment: 10,
        allIn: 15,
        loan: 15,
        pieceSale: 5,
        auctionBid: 10,
        move: 5,
        ability: 5
    });
    assert.equal(Object.values(GAMBLER.actionWeights).reduce((sum, weight) => sum + weight, 0), 100);
    assert.equal(GAMBLER.turn.minActions, 0);
    assert.equal(GAMBLER.turn.maxActions, 12);
    assert.equal(GAMBLER.personality.avoidBankruptcy, true);
});

test('GAMBLER redistributes weight across available action groups', () => {
    const candidates = [
        {category: 'stockInvestment', name: 'stock'},
        {category: 'move', name: 'move'},
        {category: 'ability', name: 'ability'}
    ];
    assert.equal(ChaosAI.chooseAction(candidates, GAMBLER, () => 0.49).name, 'stock');
    assert.equal(ChaosAI.chooseAction(candidates, GAMBLER, () => 0.96).name, 'ability');
});

test('urgent cash recovery actions override personality weights', () => {
    const candidates = [
        {category: 'allIn', name: 'risk'},
        {category: 'pieceSale', name: 'recover', urgent: true}
    ];
    assert.equal(ChaosAI.chooseAction(candidates, GAMBLER, () => 0.99).name, 'recover');
});


test('CHAOSGPT uses context 45 percent of the time and mixes the requested action weights', () => {
    assert.deepEqual({...CHAOSGPT.actionWeights}, {
        move: 10, teleport: 12, enemyCapture: 10, friendlyCapture: 8,
        spawn: 10, remove: 8, transform: 8, ability: 12,
        economy: 10, investment: 6, auction: 4, pass: 4
    });
    assert.equal(CHAOSGPT.decisionStyle.contextWeight, 0.45);
    assert.equal(CHAOSGPT.personality.allowSelfKingCapture, true);
    const actions = [
        {category: 'move', name: 'random', contextScore: 0},
        {category: 'enemyCapture', name: 'contextual', contextScore: 3}
    ];
    assert.equal(ChaosAI.chooseAction(actions, CHAOSGPT, () => 0).name, 'contextual');
    assert.equal(ChaosAI.chooseAction(actions, CHAOSGPT, () => 0.99).name, 'contextual');
});

test('CHAOSGPT pass action ends its turn immediately', () => {
    const state = {started: true, gameOver: false, turn: 'b'};
    const timers = [];
    let ended = 0;
    let commented = 0;
    ChaosAI.start({
        state,
        config: {enabled: true, botColor: 'b', minActions: 1, maxActions: 1, earlyEndChance: 0, minDelay: 1, maxDelay: 1},
        personality: CHAOSGPT,
        getCandidates: () => [{kind: 'pass', category: 'pass'}],
        execute() { throw new Error('pass should not go through the board executor'); },
        onAction: () => commented++,
        endTurn: () => ended++,
        random: () => 0.9,
        wait: callback => (timers.push(callback), timers.length)
    });
    timers.shift()();
    assert.equal(ended, 1);
    assert.equal(commented, 1);
});
