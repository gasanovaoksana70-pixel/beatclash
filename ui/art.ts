import type { Direction, Item } from "../game/types";

export const ROUND_BUTTON = asset("../assets/ui/slot.png");

export const ITEM_ICONS: Record<Item | "punch", string> = {
    punch: asset("../assets/ui/item-punch.png"),
    cross: asset("../assets/ui/item-cross.png"),
    hammer: asset("../assets/ui/item-hammer.png"),
    goose: asset("../assets/ui/item-goose.png"),
};

export const DIRECTION_ICONS: Record<Direction, [normal: string, pressed: string]> = {
    up: [asset("../assets/ui/dpad-up.png"), asset("../assets/ui/dpad-up-pressed.png")],
    down: [asset("../assets/ui/dpad-down.png"), asset("../assets/ui/dpad-down-pressed.png")],
    left: [asset("../assets/ui/dpad-left.png"), asset("../assets/ui/dpad-left-pressed.png")],
    right: [asset("../assets/ui/dpad-right.png"), asset("../assets/ui/dpad-right-pressed.png")],
};

export const PORTRAITS = {
    player: asset("../assets/ui/portrait-player.png"),
    bot: asset("../assets/ui/portrait-bot.png"),
};
