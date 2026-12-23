(function (root) {
    "use strict";

    // 널리 쓰이는 정통 오프닝의 주요 전개를 UCI로 기록합니다.
    const lines = [
        // 스페인 오프닝
        "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6",
        "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7",
        "e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1 f6e4",
        "e2e4 e7e5 g1f3 b8c6 f1b5 f7f5",
        "e2e4 e7e5 g1f3 b8c6 f1b5 f8c5 c2c3",
        // 이탈리안·투 나이츠·스카치·킹스 갬빗
        "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6",
        "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3",
        "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5",
        "e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4",
        "e2e4 e7e5 f2f4 e5f4 g1f3 g7g5",
        "e2e4 e7e5 f2f4 e5f4 g1f3 g7g5 h2h4",
        // 시실리안
        "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4",
        "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3",
        "e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4",
        "e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4",
        "e2e4 c7c5 b1c3 b8c6 g2g3",
        "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6",
        "e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 c1e3",
        "e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5",
        // 프렌치·카로칸·스칸디나비안·알레킨·피르츠
        "e2e4 e7e6 d2d4 d7d5 b1c3",
        "e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 e4e5",
        "e2e4 e7e6 d2d4 d7d5 b1c3 f8b4",
        "e2e4 c7c6 d2d4 d7d5 b1c3 d5e4",
        "e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4",
        "e2e4 c7c6 d2d4 d7d5 e4e5 c8f5",
        "e2e4 d7d5 e4d5 d8d5 b1c3",
        "e2e4 g8f6 e4e5 f6d5 d2d4",
        "e2e4 d7d6 d2d4 g8f6 b1c3 g7g6",
        "e2e4 d7d6 d2d4 g8f6 b1c3 c7c6",
        // 퀸즈 갬빗·슬라브·퀸즈 인디언
        "d2d4 d7d5 c2c4 e7e6 b1c3 g8f6",
        "d2d4 d7d5 c2c4 d5c4 e2e3",
        "d2d4 d7d5 c2c4 c7c6 b1c3 g8f6",
        "d2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3",
        "d2d4 g8f6 c2c4 e7e6 g1f3 b7b6",
        "d2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3",
        // 인디언 디펜스·그륀펠드·님조·베노니
        "d2d4 g8f6 c2c4 g7g6 b1c3 f8g7",
        "d2d4 g8f6 c2c4 g7g6 b1c3 d7d5",
        "d2d4 g8f6 c2c4 e7e6 b1c3 f8b4",
        "d2d4 g8f6 c2c4 e7e6 g1f3 f8b4",
        "d2d4 g8f6 c2c4 c7c5 d4d5 e7e6",
        "d2d4 g8f6 c2c4 c7c5 d4d5 e7e6 b1c3 e6d5",
        // 카탈란·런던·콜레·더치
        "d2d4 g8f6 c2c4 e7e6 g2g3 d7d5 f1g2",
        "d2d4 g8f6 g1f3 e7e6 c1f4",
        "d2d4 d7d5 g1f3 g8f6 e2e3 e7e6 f1d3",
        "d2d4 f7f5 c2c4 g8f6 b1c3",
        // 잉글리시·레티·킹스 인디언 어택
        "c2c4 e7e5 b1c3 g8f6 g2g3",
        "c2c4 g8f6 b1c3 e7e6 g1f3",
        "c2c4 c7c5 g1f3 b8c6 b1c3",
        "g1f3 d7d5 g2g3 g8f6 f1g2",
        "g1f3 d7d5 g2g3 c7c5 f1g2",
        "g1f3 g8f6 g2g3 g7g6 f1g2",
        "e2e4 e7e5 g1f3 b8c6 g2g3 g7g6 f1g2",
        // 기타 정통 오프닝
        "e2e4 e7e5 b1c3 g8f6 f2f4",
        "e2e4 e7e5 b1c3 b8c6 f2f4",
        "e2e4 c7c5 g1f3 e7e6 b2b3",
        "d2d4 d7d5 c1f4 g8f6 e2e3 e7e6",
        "d2d4 g8f6 c1g5 e7e6 e2e4"
    ].map(line => line.split(" "));

    function isBookMove(history, nextMove) {
        const played = Array.isArray(history) ? history : [];
        const move = String(nextMove || "").toLowerCase();
        return lines.some(line =>
            line.length > played.length &&
            played.every((item, index) => line[index] === item) &&
            line[played.length] === move
        );
    }

    root.OpeningBook = Object.freeze({isBookMove, lineCount: lines.length});
})(typeof window === "undefined" ? globalThis : window);
