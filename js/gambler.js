(function (root) {
    "use strict";

    const GAMBLER = Object.freeze({
        id: "gambler",
        name: "GAMBLER",
        actionWeights: Object.freeze({
            piecePurchase: 20,
            stockInvestment: 15,
            propertyInvestment: 10,
            allIn: 15,
            loan: 15,
            pieceSale: 5,
            auctionBid: 10,
            move: 5,
            ability: 5
        }),
        turn: Object.freeze({
            minActions: 0,
            maxActions: 12,
            randomEnd: true
        }),
        personality: Object.freeze({
            riskTolerance: 1,
            preferInvestment: true,
            avoidBankruptcy: false,
            auctionOverbidMultiplier: Object.freeze([2, 5]),
            useCreditWhenAvailable: true
        })
    });

    root.GAMBLER = GAMBLER;
    if (typeof module !== "undefined")
        module.exports = GAMBLER;
})(typeof window === "undefined" ? globalThis : window);
