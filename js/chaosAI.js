(function (root) {
    "use strict";

    let timer = null;
    let runId = 0;

    function randomInt(min, max, random = Math.random) {
        return Math.floor(random() * (max - min + 1)) + min;
    }

    function randomChoice(list, random) {
        return list[Math.floor(random() * list.length)];
    }

    function chooseAction(candidates, personality = null, random = Math.random) {
        if (!candidates.length)
            return null;
        const urgent = candidates.filter(action => action.urgent);
        if (urgent.length)
            return randomChoice(urgent, random);
        const economic = candidates.filter(action => action.category === "economy");
        if (economic.length && Number(personality?.economyChance) > 0 && random() < Number(personality.economyChance))
            return randomChoice(economic, random);
        const weights = personality?.actionWeights;
        if (!weights)
            return randomChoice(candidates, random);
        const groups = new Map();
        for (const action of candidates) {
            const category = action.category || "other";
            const weight = Number(weights[category]) || 0;
            if (weight <= 0)
                continue;
            if (!groups.has(category))
                groups.set(category, {weight, actions: []});
            groups.get(category).actions.push(action);
        }
        const available = [...groups.values()];
        const totalWeight = available.reduce((sum, group) => sum + group.weight, 0);
        if (!totalWeight)
            return randomChoice(candidates, random);
        let roll = random() * totalWeight;
        for (const group of available) {
            roll -= group.weight;
            if (roll < 0)
                return randomChoice(group.actions, random);
        }
        return randomChoice(available.at(-1).actions, random);
    }

    function start({state, config, personality = null, getCandidates, execute, endTurn, random = Math.random, wait = setTimeout}) {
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
                const action = chooseAction(candidates, personality, random);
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

    root.ChaosAI = {start, stop, randomInt, chooseAction};
    if (typeof module !== "undefined")
        module.exports = root.ChaosAI;
})(typeof window === "undefined" ? globalThis : window);
