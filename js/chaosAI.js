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

    function weightedChoice(candidates, weights, random) {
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
        const decisionStyle = personality.decisionStyle;
        if (personality.id === "chaosgpt" && decisionStyle && random() < decisionStyle.contextWeight) {
            const available = candidates.filter(action => (Number(weights[action.category]) || 0) > 0);
            if (available.length) {
                const bestScore = Math.max(...available.map(action => Number(action.contextScore) || 0));
                const shortlist = available.filter(action => (Number(action.contextScore) || 0) >= bestScore - 0.75);
                return randomChoice(shortlist, random);
            }
        }
        return weightedChoice(candidates, weights, random);
    }

    function start({state, config, personality = null, getCandidates, execute, endTurn, onAction, random = Math.random, wait = setTimeout}) {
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
                if (action?.kind === "pass") {
                    onAction?.(action, true);
                    timer = null;
                    endTurn();
                    return;
                }
                const result = execute(action);
                if (result)
                    onAction?.(action, result);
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

    root.ChaosAI = {start, stop, randomInt, chooseAction, weightedChoice};
    if (typeof module !== "undefined")
        module.exports = root.ChaosAI;
})(typeof window === "undefined" ? globalThis : window);
