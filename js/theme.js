(function () {
    "use strict";

    const STORAGE_KEY = "capitalistChessTheme";
    const root = document.documentElement;
    const buttons = ["themeToggle", "lobbyThemeToggle"]
        .map(id => document.getElementById(id))
        .filter(Boolean);

    function text(key, fallback) {
        return window.GameLanguage?.text(key, fallback) || fallback;
    }

    function render() {
        const dark = root.dataset.theme === "dark";
        const label = text(dark ? "theme.lightMode" : "theme.darkMode", dark ? "라이트 모드" : "다크 모드");
        const title = text(dark ? "theme.switchToLight" : "theme.switchToDark", dark ? "라이트 모드로 전환" : "다크 모드로 전환");
        for (const button of buttons) {
            button.setAttribute("aria-pressed", String(dark));
            button.setAttribute("aria-label", title);
            button.title = title;
            const labelNode = button.querySelector("[data-theme-label]");
            if (labelNode) {
                labelNode.textContent = label;
                button.querySelector("[data-theme-icon]").textContent = dark ? "☀️" : "🌙";
            } else button.textContent = `${dark ? "☀️" : "🌙"} ${label}`;
        }
    }

    function toggle() {
        const dark = root.dataset.theme !== "dark";
        root.dataset.theme = dark ? "dark" : "light";
        try {
            localStorage.setItem(STORAGE_KEY, dark ? "dark" : "light");
        } catch (_) {}
        render();
    }

    for (const button of buttons)
        button.addEventListener("click", toggle);
    window.addEventListener("game-language-change", render);
    render();
})();
