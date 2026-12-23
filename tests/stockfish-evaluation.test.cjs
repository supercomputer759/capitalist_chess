const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../js/stockfishEvaluation.js');

const evaluation = global.StockfishEvaluation;

test('승률 손실 등급 경계가 설정값대로 적용된다', () => {
    assert.equal(evaluation.classify({winLoss: 1}), 'best');
    assert.equal(evaluation.classify({winLoss: 1.01}), 'excellent');
    assert.equal(evaluation.classify({winLoss: 3}), 'excellent');
    assert.equal(evaluation.classify({winLoss: 3.01}), 'good');
    assert.equal(evaluation.classify({winLoss: 7}), 'good');
    assert.equal(evaluation.classify({winLoss: 7.01}), 'inaccuracy');
    assert.equal(evaluation.classify({winLoss: 13}), 'inaccuracy');
    assert.equal(evaluation.classify({winLoss: 13.01}), 'mistake');
    assert.equal(evaluation.classify({winLoss: 22}), 'mistake');
    assert.equal(evaluation.classify({winLoss: 22.01}), 'blunder');
});

test('강제수와 오프닝 북 표시는 일반 등급보다 우선한다', () => {
    assert.equal(evaluation.classify({winLoss: 30, forced: true, book: true}), 'forced');
    assert.equal(evaluation.classify({winLoss: 0, book: true}), 'book');
});

test('Great는 1순위와 큰 2순위 차이가 있을 때만, Brilliant는 검증 신호가 있을 때만 적용된다', () => {
    assert.equal(evaluation.classify({winLoss: 0, bestCandidateRank: 0, bestMoveGap: 5}), 'great');
    assert.equal(evaluation.classify({winLoss: 0, bestCandidateRank: 1, bestMoveGap: 20}), 'best');
    assert.equal(evaluation.classify({winLoss: 0, bestCandidateRank: 0, bestMoveGap: 1}), 'best');
    assert.equal(evaluation.classify({winLoss: 1, brilliant: true}), 'brilliant');
    assert.equal(evaluation.classify({winLoss: null}), 'unrated');
});

test('점수는 승률로 변환되고 경제 보상은 평가 등급과 별도 계산된다', () => {
    assert.equal(evaluation.scoreToWinPercent(0), 50);
    assert.ok(evaluation.winPercentLoss(400, 0) > 20);
    assert.equal(evaluation.economyBonus('good', 1), 100);
    assert.equal(evaluation.economyBonus('mistake', 1), 0);
    assert.equal(evaluation.config.economy.penaltiesEnabled, false);
    assert.deepEqual({...evaluation.config.analysisTimeMs}, {normal: 200, tactical: 350});
});
