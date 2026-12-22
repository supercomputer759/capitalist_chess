(function (root) {
    "use strict";

    const PSYCHO = Object.freeze({
        id: "psycho",
        name: "PSYCHO",
        actionWeights: Object.freeze({
            enemyCapture: 20,
            friendlyCapture: 20,
            remove: 15,
            teleport: 15,
            spawn: 10,
            transform: 5,
            ability: 15
        }),
        turn: Object.freeze({
            minActions: 0,
            maxActions: 12,
            randomEnd: true
        }),
        personality: Object.freeze({
            protectOwnKing: false,
            protectAlliedPieces: false,
            preferDestruction: true,
            allowSelfCapture: true,
            preferMassDestruction: true
        }),
        economyChance: 0.15
    });

    root.PSYCHO = PSYCHO;
    if (typeof module !== "undefined")
        module.exports = PSYCHO;
})(typeof window === "undefined" ? globalThis : window);
