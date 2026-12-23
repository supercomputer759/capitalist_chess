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

    function isAITurn(config, color) {
        return Boolean(config?.enabled && (config.battleMode === "duel" || config.botColor === color));
    }

    function memoryAdjustedWeights(weights, memory) {
        if (!weights || !memory?.actions?.length)
            return weights;
        const recent = memory.actions.slice(-8);
        const adjusted = {...weights};
        for (const category of Object.keys(adjusted)) {
            const samples = recent.filter(action => action.category === category);
            if (samples.length < 2)
                continue;
            const successRate = samples.filter(action => action.success).length / samples.length;
            adjusted[category] *= 0.75 + successRate * 0.5;
        }
        return adjusted;
    }

    function chooseAction(candidates, personality = null, random = Math.random, memory = null) {
        if (!candidates.length)
            return null;
        const urgent = candidates.filter(action => action.urgent);
        if (urgent.length)
            return randomChoice(urgent, random);
        const economic = candidates.filter(action => action.category === "economy");
        if (economic.length && Number(personality?.economyChance) > 0 && random() < Number(personality.economyChance))
            return randomChoice(economic, random);
        const weights = memoryAdjustedWeights(personality?.actionWeights, memory);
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

    function remember(config, color, entry) {
        config.memory ||= {byColor: {}};
        config.memory.byColor ||= {};
        const memory = config.memory.byColor[color] ||= {actions: [], outcomes: 0, failures: 0};
        memory.actions.push({...entry, atTurn: Number(stateTurn(config)) || 0});
        if (memory.actions.length > 32)
            memory.actions.splice(0, memory.actions.length - 32);
        if (entry.success)
            memory.outcomes++;
        else if (entry.error)
            memory.failures++;
    }

    function stateTurn(config) {
        return config.memory?.currentTurn || 0;
    }

    function clonePiece(piece, createId = () => crypto.randomUUID()) {
        if (!piece || typeof piece !== "object")
            return null;
        const duplicate = JSON.parse(JSON.stringify(piece));
        duplicate.id = createId();
        duplicate.moved = true;
        return duplicate;
    }

    function start({state, config, personality = null, getCandidates, execute, endTurn, onAction, onError, random = Math.random, wait = setTimeout}) {
        stop();
        if (!state?.started || state.gameOver || !config?.enabled || state.turn !== config.botColor)
            return false;
        const currentRun = ++runId;
        const safetyMax = Math.max(1, Math.min(100, Number(config.safetyMaxActions) || 100));
        const requestedMax = config.unlimitedActions
            ? safetyMax
            : Math.max(0, Math.min(safetyMax, Number(config.maxActions) || 0));
        const requestedMin = config.unlimitedActions
            ? safetyMax
            : Math.max(0, Math.min(requestedMax, Number(config.minActions) || 0));
        const count = randomInt(requestedMin, requestedMax, random);
        let actionIndex = 0,
            failures = 0;

        const step = () => {
            if (currentRun !== runId || !state.started || state.gameOver || state.turn !== config.botColor)
                return;
            if (actionIndex >= count || (actionIndex > 0 && random() < config.earlyEndChance)) {
                timer = null;
                endTurn();
                return;
            }
            let candidates = [];
            try {
                candidates = getCandidates() || [];
            } catch (error) {
                failures++;
                onError?.(error, {phase: "candidates", actionIndex});
                remember(config, config.botColor, {kind: "candidateError", success: false, error: String(error?.message || error)});
            }
            if (!candidates.length) {
                timer = null;
                endTurn();
                return;
            }
            if (candidates.length) {
                const memory = config.memory?.byColor?.[config.botColor];
                const action = chooseAction(candidates, personality, random, memory);
                if (action?.kind === "pass") {
                    onAction?.(action, true);
                    remember(config, config.botColor, {kind: "pass", category: action.category, success: true});
                    timer = null;
                    endTurn();
                    return;
                }
                try {
                    const result = Boolean(execute(action));
                    onAction?.(action, result);
                    remember(config, config.botColor, {
                        kind: action.kind,
                        category: action.category,
                        target: action.to || action.at || action.square || null,
                        success: result
                    });
                    failures = result ? 0 : failures + 1;
                } catch (error) {
                    failures++;
                    onError?.(error, {phase: "execute", action, actionIndex});
                    remember(config, config.botColor, {kind: action.kind, category: action.category, success: false, error: String(error?.message || error)});
                }
            }
            actionIndex++;
            if (failures >= 5) {
                timer = null;
                onError?.(new Error("AI safety stop after repeated action failures"), {phase: "safety", actionIndex});
                endTurn();
                return;
            }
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

    root.ChaosAI = {start, stop, randomInt, chooseAction, weightedChoice, clonePiece, isAITurn, memoryAdjustedWeights};
    if (typeof module !== "undefined")
        module.exports = root.ChaosAI;
})(typeof window === "undefined" ? globalThis : window);
