import { catalog } from "../audio/catalog";
import { PORTRAITS } from "./art";
import { roundGuide } from "./guide";
import { gameButton, palette } from "./theme";

type Label = string | (() => string);

export function member(role: "player" | "bot", label: Label, status: Label, present = () => true, extra?: UIButton) {
    return UIRow(
        UIImage(PORTRAITS[role]).style({ width: 39, height: 39, opacity: () => present() ? 1 : 0.35 }),
        UIColumn(
            UIText(label).style({ color: palette.text, fontSize: 19, fontWeight: 400 }),
            UIText(status).style({ color: role === "player" ? palette.player : palette.bot, fontSize: 16 }),
        ).style({ flex: 1, gap: 3 }),
        ...(extra ? [extra] : []),
    ).style({ flex: 1, minWidth: 0, gap: 8, alignItems: "center" });
}

export function trackPicker(options: {
    online?: boolean;
    uploadLabel: () => string;
    upload: () => void;
    choose: (id: string) => void;
    editable: () => boolean;
    busy: () => boolean;
}) {
    const browsing = signal(false);
    const prefix = options.online ? "room-" : "";
    const browse = () => browsing.value && options.editable();
    const choose = (id: string) => {
        if (options.busy()) return;
        browsing.value = false;
        options.choose(id);
    };
    const buttons = UIRow(
        gameButton(options.uploadLabel, () => { if (!options.busy()) options.upload(); })
            .named(options.online ? "room-track" : "choose-mp3").style({ flex: 1 }),
        gameButton(() => browse() ? "Свернуть" : "Фонотека · " + catalog.length, () => {
            if (!options.busy()) browsing.value = !browsing.value;
        }).named(prefix + "catalog").style({ flex: 1 }),
    ).style({ gap: 8, opacity: () => options.busy() ? 0.55 : 1 });
    return UIColumn(buttons, UIColumn(() => browse() ? catalog.map(song =>
        gameButton(song.name + " · " + song.bpm + " BPM", () => choose(song.id)).named(prefix + "song-" + song.id)
    ) : []).style({ gap: 4 })).style({ gap: 4, display: () => options.editable() ? "flex" : "none" });
}

export function waitingRoom(options: {
    title: Label;
    players: ReturnType<typeof UIRow>;
    music: ReturnType<typeof UIColumn>;
    actions: ReturnType<typeof UIColumn>;
    leave: () => void;
    backId: string;
}) {
    const heading = (label: Label, size: number) => UIText(label).style({ color: palette.text, fontWeight: 400, fontSize: size });
    return UIScreen(UIScrollable(UIColumn(
        UIRow(heading(options.title, 24).style({ flex: 1 }), gameButton("‹  Выйти", options.leave).named(options.backId))
            .style({ alignItems: "center", gap: 8 }),
        options.players.style({ gap: 14 }),
        UIRow(
            UIColumn(heading("Трек раунда", 17), options.music).style({ flex: 1, minWidth: 0, gap: 8 }),
            UIColumn(options.actions, roundGuide()).style({ flex: 1, minWidth: 0, gap: 8 }),
        ).style({ gap: 20, alignItems: "stretch", $portrait: { flexDirection: "column", gap: 12 } }),
    ).style({ width: "100%", maxWidth: 1000, alignSelf: "center", padding: 16, gap: 16 })).style({
        width: "100%", height: "100%", paddingLeft: "safe-left", paddingRight: "safe-right",
        paddingTop: "safe-top", paddingBottom: "safe-bottom", showScrollbar: false,
    })).style({ bgGradient: "linear-gradient(155deg, #2c1930, #17111f 65%)" }).onBack(options.leave);
}
