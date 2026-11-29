import { ITEM_ICONS } from "./art";
import { palette } from "./theme";

export type TowerPrompt = "start" | "resume" | "build" | "failed" | "locked" | "reset" | "attack";

export function towerControls(prompt: () => TowerPrompt | undefined, value: () => number, action: () => void) {
    const buttonText = () => {
        switch (prompt()) {
            case "reset": return "Сбросить башню";
            case "attack": return "Сбить башню";
            default: return "";
        }
    };
    const statusText = () => {
        switch (prompt()) {
            case "start": return "Кулак · начать стройку";
            case "resume": return "Кулак · продолжить стройку";
            case "build": return "Кулак +" + value() + " · ↓ выход";
            case "failed": return "Ударь свою башню";
            case "locked": return "Стройка через " + value() + " с";
            default: return "";
        }
    };
    const button = UIButton(UIRow(
        UIImage(ITEM_ICONS.punch).style({
            width: 22, height: 22, display: () => prompt() === "reset" || prompt() === "attack" ? "flex" : "none",
        }),
        UIText(buttonText).style({ color: palette.text, fontFamily: "monospace", fontSize: 13, fontWeight: 700 }),
    ).style({ gap: 5, alignItems: "center" })).named("tower-action").onClick(action).style({
        minHeight: 42, paddingHorizontal: 10, justifyContent: "center", alignItems: "center",
        bgColor: "#38263c", borderColor: "#76546e", borderWidth: 1, borderRadius: 5,
        display: () => buttonText() ? "flex" : "none", $pressed: { bgColor: "#57354e" },
    });
    const status = UIText(statusText).style({
        color: palette.text, fontFamily: "monospace", fontSize: 11, padding: 6,
        bgColor: "#190e1de6", borderRadius: 3, display: () => statusText() ? "flex" : "none",
    });
    return UIWidget(UIColumn(button, status).style({ alignItems: "center" }))
        .style({ bottom: "safe-bottom", paddingBottom: 13, $portrait: { paddingBottom: 153 } });
}
