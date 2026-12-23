(function (root) {
    "use strict";

    const CHAOSGPT = Object.freeze({
        id: "chaosgpt",
        name: "CHAOSGPT",
        actionWeights: Object.freeze({
            move: 10,
            teleport: 12,
            enemyCapture: 10,
            friendlyCapture: 8,
            spawn: 10,
            remove: 8,
            transform: 8,
            ability: 12,
            economy: 10,
            investment: 6,
            auction: 4,
            pass: 4
        }),
        turn: Object.freeze({minActions: 0, maxActions: 12, randomEnd: true}),
        personality: Object.freeze({
            observeBoard: true,
            reactToOpponent: true,
            mixEconomicActions: true,
            allowIllegalMoves: true,
            allowFriendlyCapture: true,
            allowSelfKingCapture: false,
            preferVariety: true
        }),
        decisionStyle: Object.freeze({contextWeight: 0.45, randomnessWeight: 0.55, reconsiderAfterEachAction: true})
    });

    root.CHAOSGPT = CHAOSGPT;
    if (typeof module !== "undefined")
        module.exports = CHAOSGPT;
})(typeof window === "undefined" ? globalThis : window);
