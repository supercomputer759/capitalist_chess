const test = require('node:test');
const assert = require('node:assert/strict');
const ChaosAI = require('../js/chaosAI.js');
const CRASH = require('../js/crash.js');
const PSYCHO = require('../js/psycho.js');
const GAMBLER = require('../js/gambler.js');
const CHAOSGPT = require('../js/chaosgpt.js');
const {env} = require('./gameHarness.cjs');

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

test('CRASH remains uniform while exposing its own personality profile', () => {
    assert.equal(CRASH.id, 'crash');
    assert.equal(CRASH.personality.uniformChoice, true);
    assert.equal(ChaosAI.chooseAction([{name: 'one'}, {name: 'two'}], CRASH, () => 0.9).name, 'two');
});

test('기물 복제는 특수 상태를 유지하면서 새 ID와 이동 상태를 부여한다', () => {
    const source = {id: 'old', color: 'w', type: 'n', specialId: 'vampire', abilityCharges: {grow: 2}, moved: false};
    const clone = ChaosAI.clonePiece(source, () => 'new');
    assert.equal(clone.id, 'new');
    assert.equal(clone.moved, true);
    assert.equal(clone.specialId, 'vampire');
    assert.deepEqual(clone.abilityCharges, {grow: 2});
    assert.equal(source.id, 'old');
});

test('대전 방식에 따라 AI가 제어하는 진영을 판별한다', () => {
    assert.equal(ChaosAI.isAITurn({enabled: true, battleMode: 'duel', botColor: 'w'}, 'w'), true);
    assert.equal(ChaosAI.isAITurn({enabled: true, battleMode: 'duel', botColor: 'w'}, 'b'), true);
    assert.equal(ChaosAI.isAITurn({enabled: true, battleMode: 'player', botColor: 'b'}, 'w'), false);
    assert.equal(ChaosAI.isAITurn({enabled: true, battleMode: 'player', botColor: 'b'}, 'b'), true);
});

test('게임 제어도 AI끼리 대전할 때 양쪽 입력을 AI로 잠근다', () => {
    const {s, state} = env();
    state.chaosAI = {enabled: true, battleMode: 'duel', botColor: 'w'};
    assert.equal(s.isChaosAITurn('w'), true);
    assert.equal(s.isChaosAITurn('b'), true);
    state.chaosAI = {enabled: true, battleMode: 'player', botColor: 'b'};
    assert.equal(s.isChaosAITurn('w'), false);
    assert.equal(s.isChaosAITurn('b'), true);
});

test('공통 기억은 최근 성공한 행동 범주의 선택 비중을 조금 높인다', () => {
    const weights = {move: 10, ability: 10};
    const memory = {actions: [
        {category: 'ability', success: true},
        {category: 'ability', success: true}
    ]};
    const adjusted = ChaosAI.memoryAdjustedWeights(weights, memory);
    assert.equal(adjusted.move, 10);
    assert.equal(adjusted.ability, 12.5);
    assert.equal(weights.ability, 10);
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

test('무제한 연쇄도 안전 상한에서 멈추고 색상별 행동 기억을 남긴다', () => {
    const state = {started: true, gameOver: false, turn: 'b'};
    const timers = [];
    const config = {
        enabled: true,
        botColor: 'b',
        unlimitedActions: true,
        safetyMaxActions: 3,
        memory: {currentTurn: 7, byColor: {}}
    };
    let actions = 0, ended = 0;
    ChaosAI.start({
        state,
        config,
        getCandidates: () => [{kind: 'move', category: 'move'}],
        execute: () => { actions++; return true; },
        endTurn: () => { ended++; },
        random: () => 0.5,
        wait: callback => (timers.push(callback), timers.length)
    });
    while (timers.length)
        timers.shift()();
    assert.equal(actions, 3);
    assert.equal(ended, 1);
    assert.equal(config.memory.byColor.b.actions.length, 3);
    assert.equal(config.memory.byColor.b.outcomes, 3);
});

test('연속 실행 오류는 기록하고 다섯 번 실패하면 턴을 안전 종료한다', () => {
    const state = {started: true, gameOver: false, turn: 'b'};
    const timers = [];
    const config = {enabled: true, botColor: 'b', minActions: 12, maxActions: 12, minDelay: 0, maxDelay: 0, memory: {byColor: {}}};
    let ended = 0, errors = 0;
    ChaosAI.start({
        state,
        config,
        getCandidates: () => [{kind: 'ability', category: 'ability'}],
        execute: () => { throw new Error('bad action'); },
        onError: () => { errors++; },
        endTurn: () => { ended++; },
        random: () => 0.5,
        wait: callback => (timers.push(callback), timers.length)
    });
    while (timers.length)
        timers.shift()();
    assert.equal(ended, 1);
    assert.equal(errors, 6);
    assert.equal(config.memory.byColor.b.failures, 5);
    assert.equal(config.memory.byColor.b.actions.length, 5);
});
