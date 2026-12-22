const test = require('node:test');
const assert = require('node:assert/strict');
const ChaosAI = require('../js/chaosAI.js');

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
