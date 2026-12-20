const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../js/warfareRules.js');

function setup() {
    return {
        started: true,
        turnNo: 1,
        board: Array.from({length: 8}, () => Array(8).fill(null)),
        facilities: [],
        players: {
            w: {money: 10000, ap: 3},
            b: {money: 10000, ap: 3}
        },
        warfareSettings: W.normalizeSettings()
    };
}

test('시설은 종류별 제한, 보드 점유, HP 파괴를 적용한다', () => {
    const state = setup();
    state.players.w.money = 50000;
    state.players.w.ap = 10;
    const launcher = W.place(state, 'w', 'launcher', 7, 0);
    assert.ok(launcher);
    assert.equal(W.place(state, 'w', 'launcher', 7, 1) !== null, true);
    assert.equal(W.place(state, 'w', 'launcher', 7, 2), null);
    assert.equal(W.place(state, 'b', 'turret', 7, 0), null);
    assert.equal(W.damage(state, launcher).destroyed, false);
    assert.equal(launcher.hp, 1);
    assert.equal(W.damage(state, launcher).destroyed, true);
    assert.equal(W.facilityAt(state, 7, 0), null);
});

test('시설 수리는 1회 AP 지불로 전체 HP를 회복하고 개별 대기시간을 둔다', () => {
    const state = setup();
    const facility = W.place(state, 'w', 'turret', 7, 0);
    W.damage(state, facility);
    const spend = (cost, ap) => {
        if (state.players.w.money < cost || state.players.w.ap < ap) return false;
        state.players.w.money -= cost;
        state.players.w.ap -= ap;
        return true;
    };
    const repaired = W.repair(state, 'w', facility.id, state.players.w, 2, spend);
    assert.equal(repaired.ap, 1);
    assert.equal(facility.hp, state.warfareSettings.facilityHp);
    assert.equal(W.repair(state, 'w', facility.id, state.players.w, 3, spend), false);
});

test('장전은 1~2발 단위, 용량과 OB 판당 제한을 지킨다', () => {
    const state = setup();
    state.players.w.money = 50000;
    state.players.w.ap = 10;
    const launcher = W.place(state, 'w', 'launcher', 7, 0);
    const spend = (cost, ap) => {
        if (state.players.w.money < cost || state.players.w.ap < ap) return false;
        state.players.w.money -= cost;
        state.players.w.ap -= ap;
        return true;
    };
    assert.equal(W.loadMissiles(state, 'w', launcher.id, 'ssm', 2, state.players.w, spend).amount, 2);
    assert.equal(W.loadMissiles(state, 'w', launcher.id, 'ssm', 2, state.players.w, spend).amount, 2);
    assert.equal(W.loadMissiles(state, 'w', launcher.id, 'ssm', 1, state.players.w, spend), false);
    launcher.ammo = [];
    for (let i = 0; i < 3; i++) assert.ok(W.loadMissiles(state, 'w', launcher.id, 'orbitalBreaker', 1, state.players.w, spend));
    assert.equal(W.loadMissiles(state, 'w', launcher.id, 'orbitalBreaker', 1, state.players.w, spend), false);
});

test('패트리엇은 먼저 요격하고 포탑은 실패한 SSM에만 탄환 단위 비용을 낸다', () => {
    const state = setup();
    const patriot = W.place(state, 'b', 'launcher', 4, 4);
    const turret = W.place(state, 'b', 'turret', 4, 5);
    patriot.ammo = ['patriot'];
    state.players.b.money = 1000;
    const rolls = [0.99, 0];
    const result = W.resolveDefenses(state, 'w', {r: 4, c: 4}, 'ssm', () => rolls.shift() ?? 0.99);
    assert.equal(result.intercepted, true);
    assert.equal(result.defenses[0].kind, 'patriot');
    assert.equal(result.defenses[1].kind, 'turret');
    assert.equal(result.defenses[1].shots, 1);
    assert.equal(result.defenses[1].cost, 2);
    assert.equal(state.players.b.money, 998);
    const second = W.resolveDefenses(state, 'w', {r: 4, c: 4}, 'orbitalBreaker', () => 0);
    assert.equal(second.intercepted, false);
    assert.equal(second.defenses.length, 0);
});
