import { MIX_HALF_WINDOW } from "../game/mix";
import { palette } from "./theme";

export interface MixHudState {
    progress: number;
    target: number;
    streak: number;
    multiplier: number;
}

export function mixPanel(mix: () => MixHudState | null, atDeck: () => boolean, action: () => void) {
    const meter = UIBox(
        UIBox().style({
            position: "absolute", top: 0, bottom: 0, width: `${MIX_HALF_WINDOW * 200}%`,
            left: () => `${((mix()?.target ?? 0.5) - MIX_HALF_WINDOW) * 100}%`, bgColor: "#65d9a6", borderRadius: 2,
        }),
        UIBox().style({
            position: "absolute", top: 0, bottom: 0, width: 4,
            left: () => `${(mix()?.progress ?? 0) * 98}%`, bgColor: "#fff1e4", borderRadius: 1,
        }),
    ).style({
        position: "relative", width: "100%", height: 12, bgColor: "#3b2b47", borderRadius: 3, overflow: "hidden",
        display: () => mix() ? "flex" : "none",
    });

    const button = UIButton(UIColumn(
        UIRow(
            UIText("МИКС").style({
                fontFamily: "monospace", fontWeight: 700, fontSize: 11, color: palette.text,
            }),
            UIText(() => {
                const state = mix();
                return state ? "×" + state.multiplier : "";
            }).style({ fontFamily: "monospace", fontWeight: 700, fontSize: 12, color: palette.player }),
        ).style({ width: "100%", alignItems: "center", justifyContent: "space-between" }),
        meter,
        UIText(() => {
            const state = mix();
            return state ? "Серия " + state.streak + "  ·  +" + (5 * state.multiplier) : "";
        }).style({ fontFamily: "monospace", fontSize: 9, color: "#e3cedd", display: () => mix() ? "flex" : "none" }),
    ).style({ width: "100%", gap: 4 })).onClick(action).named("mix-action").style({
        width: "100%", minHeight: 45, padding: 6, gap: 4, borderRadius: 6,
        bgColor: "#38263c", borderColor: "#76546e", borderWidth: 1, alignItems: "center",
        display: () => mix() || atDeck() ? "flex" : "none",
        $pressed: { bgColor: "#57354e" },
    });

    return UIWidget(UIColumn(
        button,
    ).style({
        display: () => mix() || atDeck() ? "flex" : "none",
        gap: 4, alignItems: "center", bgColor: "#190e1de6", borderColor: "#5d4058", borderWidth: 1,
        borderRadius: 5, padding: 5, width: 178, $portrait: { width: 164 },
    })).style({ bottom: "safe-bottom", paddingBottom: 12, $portrait: { paddingBottom: 153 } });
}
