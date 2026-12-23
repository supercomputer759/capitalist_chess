(function (root) {
    "use strict";

    const config = Object.freeze({
        multiPV: 3,
        confidenceMinimum: 0.6,
        analysisTimeMs: Object.freeze({normal: 200, tactical: 350}),
        winLoss: Object.freeze({best: 1, excellent: 3, good: 7, inaccuracy: 13, mistake: 22}),
        greatGap: 5,
        brilliant: Object.freeze({confidenceMinimum: 0.75, maxWinLoss: 1, minimumWinningChance: 55}),
        economy: Object.freeze({
            penaltiesEnabled: false,
            bonuses: Object.freeze({brilliant: 600, great: 300, best: 300, excellent: 180, good: 100, interesting: 40}),
            penalty: Object.freeze({mistake: 0, blunder: 0})
        })
    });

    function scoreToWinPercent(score) {
        if (!Number.isFinite(Number(score))) return null;
        const cp = Math.max(-12000, Math.min(12000, Number(score)));
        return 100 / (1 + Math.exp(-cp / 400));
    }

    function winPercentLoss(bestScore, playedScore) {
        const best = scoreToWinPercent(bestScore);
        const played = scoreToWinPercent(playedScore);
        return best === null || played === null ? null : Math.max(0, best - played);
    }

    function classify({
        winLoss,
        bestCandidateRank = -1,
        bestMoveGap = 0,
        forced = false,
        book = false,
        brilliant = false
    } = {}) {
        if (forced) return "forced";
        if (book) return "book";
        if (!Number.isFinite(winLoss)) return "unrated";
        if (brilliant) return "brilliant";
        if (bestCandidateRank === 0 && bestMoveGap >= config.greatGap) return "great";
        if (winLoss <= config.winLoss.best) return "best";
        if (winLoss <= config.winLoss.excellent) return "excellent";
        if (winLoss <= config.winLoss.good) return "good";
        if (winLoss <= config.winLoss.inaccuracy) return "inaccuracy";
        if (winLoss <= config.winLoss.mistake) return "mistake";
        return "blunder";
    }

    function economyBonus(gradeKey, confidence = 1) {
        const bonus = config.economy.bonuses[gradeKey] || 0;
        if (!bonus || !Number.isFinite(confidence)) return 0;
        return Math.round(bonus * (0.5 + 0.5 * Math.max(0, Math.min(1, confidence))));
    }

    root.StockfishEvaluation = Object.freeze({config, scoreToWinPercent, winPercentLoss, classify, economyBonus});
})(typeof window === "undefined" ? globalThis : window);
