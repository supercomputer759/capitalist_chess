(function (root) {
    "use strict";

    let timer = null;
    let runId = 0;

    function randomInt(min, max, random = Math.random) {
        return Math.floor(random() * (max - min + 1)) + min;
    }

    function start({state, config, getCandidates, execute, endTurn, random = Math.random, wait = setTimeout}) {
        stop();
        if (!state?.started || state.gameOver || !config?.enabled || state.turn !== config.botColor)
            return false;
        const currentRun = ++runId;
        const count = randomInt(config.minActions, config.maxActions, random);
        let actionIndex = 0;

        const step = () => {
            if (currentRun !== runId || !state.started || state.gameOver || state.turn !== config.botColor)
                return;
            if (actionIndex >= count || (actionIndex > 0 && random() < config.earlyEndChance)) {
                timer = null;
                endTurn();
                return;
            }
            const candidates = getCandidates();
            if (candidates.length) {
                const action = candidates[randomInt(0, candidates.length - 1, random)];
                execute(action);
            }
            actionIndex++;
            const delay = randomInt(config.minDelay, config.maxDelay, random);
            timer = wait(step, delay);
        };

        timer = wait(step, randomInt(config.minDelay, config.maxDelay, random));
        return true;
    }

    function stop() {
        runId++;
        if (timer !== null)
            clearTimeout(timer);
        timer = null;
    }

    root.ChaosAI = {start, stop, randomInt};
    if (typeof module !== "undefined")
        module.exports = root.ChaosAI;
})(typeof window === "undefined" ? globalThis : window);
