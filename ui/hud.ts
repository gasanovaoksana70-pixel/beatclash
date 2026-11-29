import type { Seat } from "../network/protocol";
import type { Item } from "../game/types";
import { ITEM_ICONS, PORTRAITS } from "./art";
import { mixPanel } from "./mix";
import type { MixHudState } from "./mix";
import { gameButton, note, palette } from "./theme";
import { movementSetting } from "./preferences";

export type RoundPhase = "playing" | "paused" | "settings" | "ended";

export interface HudState {
    phase: RoundPhase;
    online?: Seat;
    player: number;
    bot: number;
    seconds: number;
    cooldown: number;
    atDeck: boolean;
    mix: MixHudState | null;
    track: string;
    audioNeedsRetry: boolean;
    slots: readonly [Item | null, Item | null];
}

export interface HudActions {
    pause(): void;
    settings(): void;
    resume(): void;
    rematch(): void;
    menu(): void;
    useItem(slot: number): void;
    toggleMute(): void;
    mixAction(): void;
}

function score(role: "player" | "bot", value: () => number, online?: () => Seat | undefined) {
    const facingRight = role === "player";
    const color = facingRight ? palette.player : palette.bot;
    const portrait = UIBox(UIImage(PORTRAITS[role]).style({ width: "100%", height: "100%", borderRadius: 4 })).style({
        width: 30, height: 30, borderRadius: 5, borderColor: facingRight ? "#37605b" : "#654056", borderWidth: 1,
        bgGradient: facingRight ? "linear-gradient(135deg, #254c4d, #1c3239)" : "linear-gradient(135deg, #4d263e, #282034)",
        $portrait: { width: 34, height: 34 },
    });
    const numbers = UIColumn(
        UIText(() => online?.() ? (online() === "host") === facingRight ? "ТЫ" : "СОПЕРНИК" : facingRight ? "ИГРОК" : "БОТ").style({ fontFamily: "monospace", fontSize: 8, fontWeight: 700, letterSpacing: 1.2, color }),
        UIText(() => String(value()).padStart(4, "0")).style({
            fontFamily: "monospace", fontSize: 20, letterSpacing: 1, color: palette.text,
        }),
    ).style({ alignItems: facingRight ? "flex-start" : "flex-end" });
    return UIRow(...(facingRight ? [portrait, numbers] : [numbers, portrait])).style({
        flex: 1, gap: 7, alignItems: "center", justifyContent: facingRight ? "flex-start" : "flex-end",
    });
}

export function scoreboard(
    state: () => Pick<HudState, "player" | "bot" | "seconds">,
    controls?: { pause: () => void; settings: () => void; online: () => Seat | undefined },
) {
    const clock = UIColumn(
        UIText("◷ РАУНД").style({
            fontFamily: "monospace", letterSpacing: 1.2, fontSize: 8, color: "#b4a1bc", textAlign: "center",
        }),
        UIText(() => {
            const seconds = state().seconds;
            return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
        }).style({
            fontFamily: "monospace", fontSize: 20, letterSpacing: 1.3, color: palette.text, textAlign: "center",
        }),
    ).style({ alignItems: "center", justifyContent: "center" });
    const pauseButton = controls ? [UIButton(UIRow(
        UIBox().style({ width: 4, height: 13, bgColor: palette.text, borderRadius: 1 }),
        UIBox().style({ width: 4, height: 13, bgColor: palette.text, borderRadius: 1 }),
    ).style({ gap: 3 })).style({
        width: 43, height: 36, bgColor: "#39253a", borderRadius: 6, borderColor: "#6e4462", borderWidth: 1,
        alignItems: "center", justifyContent: "center", $pressed: { bgColor: "#66415e" },
        display: () => controls.online() ? "none" : "flex",
    }).named("pause").onClick(controls.pause),
    UIButton(UIText("⚙").style({
        fontSize: 17, color: palette.text, fontWeight: 700, textAlign: "center",
    })).style({
        width: 32, height: 36, bgColor: "#39253a", borderRadius: 6, borderColor: "#6e4462", borderWidth: 1,
        alignItems: "center", justifyContent: "center", $pressed: { bgColor: "#66415e" },
    }).named("match-settings").onClick(controls.settings)] : [];

    return UIRow(
        score("player", () => controls?.online() === "guest" ? state().bot : state().player, controls?.online),
        UIRow(clock, ...pauseButton).style({ gap: 6, alignItems: "center" }),
        score("bot", () => controls?.online() === "guest" ? state().player : state().bot, controls?.online),
    ).style({
        height: 43, paddingHorizontal: 13, gap: 8, alignItems: "center",
        backgroundImage: asset("../assets/ui/scoreboard.png"), backgroundSize: "fill",
        $portrait: { height: 58, paddingHorizontal: 8 },
    });
}

export function arenaTag() {
    return UIRow(
        UIBox().style({ width: 5, height: 5, bgColor: "#ff638f", borderRadius: 3 }),
        UIText("НЕОНОВЫЙ КЛУБ").style({
            fontFamily: "monospace", fontWeight: 700, fontSize: 8, letterSpacing: 1, color: "#f2e1f7",
        }),
    ).style({
        alignItems: "center", gap: 5, paddingHorizontal: 5, paddingVertical: 3,
        bgColor: "#140e1dde", borderColor: "#5b405f", borderWidth: 1, borderRadius: 4,
    });
}

function slot(index: number, item: () => Item | null, cooldown: () => number, activate: () => void) {
    const imageSize = 43;
    const art = () => UIImage(ITEM_ICONS.punch).style({ width: imageSize, height: imageSize });
    const dim = art().style({ opacity: 0.30 });
    const bright = art().style({ position: "absolute", top: 0, left: 0 });
    effect(() => {
        const source = ITEM_ICONS[item() ?? "punch"];
        dim.src = source;
        bright.src = source;
    });
    const recovery = () => Math.round((1 - cooldown()) * imageSize);
    const icon = UIBox(
        dim,
        UIBox(bright).style({
            position: "absolute", top: 0, left: 0, width: imageSize,
            height: recovery, overflow: "hidden",
        }),
        UIBox().style({
            position: "absolute", top: recovery, width: "100%", height: 1, left: 0,
            bgColor: "#f3dce6", opacity: () => cooldown() > 0 ? 0.65 : 0,
        }),
    ).style({ position: "relative", width: imageSize, height: imageSize, overflow: "hidden" });

    return UIButton(icon).named("slot-" + index).onClick(activate).style({
        width: 63, height: 63, alignItems: "center", justifyContent: "center",
        backgroundImage: asset("../assets/ui/slot.png"), backgroundSize: "fill",
        $portrait: { width: 54, height: 54 },
        $pressed: { opacity: 0.73, transform: "translateY(2px)" },
    });
}

export function createHud(state: () => HudState, muted: () => boolean, actions: HudActions) {
    const header = UIWidget(scoreboard(state, {
        pause: actions.pause,
        online: () => state().online,
        settings: actions.settings,
    })).style({
        top: "safe-top", left: "safe-left", right: "safe-right",
    });
    const slots = UIWidget(UIRow(
        slot(0, () => state().slots[0], () => state().cooldown, () => actions.useItem(0)),
        slot(1, () => state().slots[1], () => state().cooldown, () => actions.useItem(1)),
    ).style({ gap: 10 })).style({
        bottom: "safe-bottom", right: "safe-right", paddingRight: 18, paddingBottom: 13,
        $portrait: { paddingRight: 8 },
    });
    const mix = mixPanel(
        () => state().mix,
        () => state().atDeck,
        actions.mixAction,
    );

    const title = UIText(() => {
        const { phase, player, bot } = state();
        if (phase === "paused") return "Пауза";
        if (phase === "settings") return "Настройки";
        return player === bot ? "Ничья" : player > bot ? "Ты победил!" : state().online ? "Соперник победил" : "Бот победил";
    }).style({ color: palette.text, fontSize: 30, fontWeight: 800, textAlign: "center" });
    const dialog = UIWidget(UIColumn(
        title,
        note(() => {
            const { phase, player, bot } = state();
            if (phase === "settings" || phase === "paused") return state().online ? "Онлайн-матч продолжается." : "";
            return state().online ? "Ты " + player + "  ·  Соперник " + bot : "Игрок " + player + "  •  Бот " + bot;
        }),
        UIColumn(() => {
            switch (state().phase) {
                case "paused":
                    return [
                        gameButton("Продолжить", actions.resume, true).named("resume"),
                        gameButton("Настройки", actions.settings).named("pause-settings"),
                    ];
                case "settings":
                    return [
                        movementSetting(),
                        gameButton(() => state().audioNeedsRetry ? "Восстановить звук" : muted() ? "Включить звук" : "Выключить звук", actions.toggleMute).named("mute"),
                        gameButton("Назад", actions.resume, true).named("close-settings"),
                    ];
                case "ended":
                    return [gameButton(() => state().online ? "В комнату" : "Реванш", actions.rematch, true).named("rematch")];
                default:
                    return [];
            }
        }).style({ gap: 8 }),
        gameButton(() => state().online ? "Выйти из матча" : "В меню", actions.menu).named("menu")
            .style({ display: () => state().online && state().phase === "ended" ? "none" : "flex" }),
    ).style({
        width: 282, maxWidth: "100%", padding: 18, gap: 8, borderRadius: 10,
        bgGradient: "linear-gradient(135deg, #352138, #201722)", borderWidth: 1, borderColor: "#825574",
    })).style({ display: "none", overlayColor: "#110a1bbb" }).onBack(() => {
        if (state().phase === "paused" || state().phase === "settings") actions.resume();
        else actions.menu();
    });

    return {
        header, slots, mix, dialog,
        showPhase(phase: RoundPhase) {
            if (phase === "playing") {
                slots.show();
                mix.show();
                dialog.hide();
            } else {
                slots.hide();
                mix.hide();
                dialog.show();
            }
        },
    };
}
