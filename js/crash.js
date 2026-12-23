(function (root) {
    "use strict";

    const CRASH = Object.freeze({
        id: "crash",
        name: "CRASH",
        actionWeights: null,
        turn: Object.freeze({minActions: 0, maxActions: 12, randomEnd: true}),
        personality: Object.freeze({uniformChoice: true, preferVariety: true})
    });

    root.CRASH = CRASH;
    if (typeof module !== "undefined")
        module.exports = CRASH;
})(typeof window === "undefined" ? globalThis : window);
