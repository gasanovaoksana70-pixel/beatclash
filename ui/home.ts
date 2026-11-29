import type { LanRoom } from "../network/client";
import { attractMode } from "./attract";
import { catalog } from "../audio/catalog";
import { PORTRAITS } from "./art";
import { note, palette } from "./theme";
import { movementSetting } from "./preferences";
import { roundGuide } from "./guide";

type Page = "home" | "play" | "settings" | "online" | "join" | "room" | "server";

function arcadeButton(label: string | (() => string), press: () => void, name: string, enabled = () => true) {
    return UIButton(UIText(label).style({
        color: "#ffe7bb", fontSize: 19, fontWeight: 800, textAlign: "center",
    })).named(name).onClick(() => { if (enabled()) press(); }).style({
        minHeight: 46, paddingHorizontal: 14, paddingVertical: 8, justifyContent: "center", alignItems: "center",
        borderRadius: 8, borderWidth: 4, borderColor: "#ffe0b0",
        bgGradient: "linear-gradient(180deg, #a02262, #530c39 32%, #420b32 87%, #881851)",
        opacity: () => enabled() ? 1 : 0.5,
        $pressed: { bgColor: "#ad356c", transform: "translateY(2px)" },
    });
}

function heading(text: string | (() => string)) {
    return UIText(text).style({
        color: "#ffe7bb", fontSize: 20, fontFamily: "monospace", fontWeight: 800, textAlign: "center",
    });
}

export function createHome(room: LanRoom, solo: () => void, ready: () => boolean,
    muted: () => boolean, toggleSound: () => void) {
    const page = signal<Page>("home");
    const intro = attractMode(muted);
    const browse = signal(false);
    const lobbyGuide = roundGuide();
    const play = intro.cabinet("Играть", "play", () => go("play"));
    const settings = intro.cabinet("Настройки", "settings", () => go("settings"), true);
    let codeInput: UIInput | undefined;
    let serverInput: UIInput | undefined;
    let visible = false;
    const go = (to: Page) => {
        if (page.value === "join" && to !== "join") {
            const input = codeInput;
            codeInput = undefined;
            input?.blur();
        }
        if (page.value === "server" && to !== "server") {
            const input = serverInput;
            serverInput = undefined;
            input?.blur();
        }
        browse.value = false;
        page.value = to;
        if (visible) { if (to === "home") intro.open(); else intro.close(); }
    };
    const roomStatus = () => note(room.status).style({ color: palette.warning, display: () => room.status() ? "flex" : "none" });
    const connect = async (host: boolean, code = "") => {
        if (await room.connect(host ? "host" : "guest", code)) go("room");
    };
    const onlinePage = () => room.usesServerSetting() && !room.serverAddress() ? "server" : "online";
    const back = () => {
        if (room.working()) return;
        switch (page.value) {
            case "room": room.leave(); go("online"); break;
            case "join": go("online"); break;
            case "server": go(room.serverAddress() ? "online" : "play"); break;
            case "online": go("play"); break;
            default: go("home");
        }
    };

    const member = (host: boolean) => {
        const present = () => host || Boolean(room.view()?.guest);
        return UIRow(
            UIImage(PORTRAITS[host ? "player" : "bot"]).style({ width: 38, height: 38, opacity: () => present() ? 1 : 0.3 }),
            UIColumn(
                UIText(() => host ? "Хост" : present() ? "Игрок 2" : "Свободно").style({ color: palette.text, fontSize: 14, fontWeight: 700 }),
                UIText(() => {
                    if (!present()) return "Ожидание игрока";
                    const own = room.seat === (host ? "host" : "guest");
                    const ready = host ? room.view()?.hostReady : room.view()?.guestReady;
                    return (own ? "Ты · " : "") + (ready ? "Готов" : "Не готов");
                }).style({ color: palette.player, fontSize: 11 }),
            ).style({ flex: 1, gap: 2 }),
            UIButton(UIText("×").style({ color: "#ffe7bb", fontSize: 24, textAlign: "center" }))
                .named("kick-guest").onClick(() => void room.kick()).style({
                    width: 36, height: 36, alignItems: "center", justifyContent: "center",
                    bgColor: "#701c41", borderRadius: 4,
                    display: () => !host && room.seat === "host" && present() &&
                        (room.view()?.startsIn === null || room.view()?.finished || room.view()?.round?.ended) ? "flex" : "none",
                }),
        ).style({ flex: 1, minWidth: 0, gap: 7, alignItems: "center", padding: 6, bgColor: "#28192f", borderRadius: 5 });
    };
    const readyLabel = () => (room.seat === "host" ? room.view()?.hostReady : room.view()?.guestReady) ? "Отменить готовность" : "Готов";
    const readyEnabled = () => ready() && !!room.track() && !room.working() &&
        room.view()?.startsIn === null;

    const content = UIColumn(() => {
        switch (page.value) {
            case "home": return [
                play, settings,
            ];
            case "play": return [
                heading("Режим игры"),
                arcadeButton("С ботом", solo, "play-bot"),
                arcadeButton("Онлайн", () => go(onlinePage()), "play-online"),
                arcadeButton("‹  Назад", back, "back"),
            ];
            case "settings": return [
                heading("Настройки"),
                arcadeButton(() => muted() ? "Звук выключен" : "Звук включён", toggleSound, "sound-setting"),
                movementSetting(),
                arcadeButton("‹  Назад", back, "back"),
            ];
            case "online": return [
                heading("Онлайн"),
                arcadeButton(() => room.working() ? "Подключаемся…" : "Создать комнату", () => void connect(true), "create-room", () => !room.working()),
                arcadeButton("Присоединиться", () => go("join"), "join-room", () => !room.working()),
                ...(room.usesServerSetting() ? [arcadeButton("Адрес сервера", () => go("server"), "server-settings",
                    () => !room.working())] : []),
                roomStatus(),
                arcadeButton("‹  Назад", back, "back"),
            ];
            case "server": {
                const input = UIInput({
                    type: "url", placeholder: "192.168.0.107:4501", height: 46,
                    color: palette.text, bgColor: "#170f21", textAlign: "center", fontSize: 17,
                    borderWidth: 1, borderColor: palette.accent, borderRadius: 5,
                }).style({ enterKey: "go" }).named("server-address");
                input.value = room.serverAddress();
                serverInput = input;
                const save = (value: string) => {
                    if (page.value === "server" && serverInput === input && room.setServerAddress(value)) go("online");
                };
                return [
                    heading("Адрес сервера"),
                    input.onSubmit(save),
                    arcadeButton("Сохранить", () => save(input.value), "server-save"),
                    roomStatus(),
                    arcadeButton("‹  Назад", back, "back"),
                ];
            }
            case "join": {
                const cleanCode = (value: string) => value.replace(/[^0-9]/g, "").slice(0, 6);
                const input = UIInput({
                    type: "phone", placeholder: "Код комнаты", height: 46,
                    color: palette.text, bgColor: "#170f21", textAlign: "center", fontSize: 20, letterSpacing: 2,
                    borderWidth: 1, borderColor: palette.accent, borderRadius: 5,
                }).style({ enterKey: "go" }).named("room-code");
                codeInput = input;
                const submit = (value: string) => {
                    if (page.value !== "join" || codeInput !== input || room.working()) return;
                    const code = cleanCode(value);
                    input.blur();
                    void connect(false, code);
                };
                input.onChange((value) => {
                    if (codeInput !== input) return;
                    const code = cleanCode(value);
                    if (code !== value) input.value = code;
                }).onSubmit(submit);
                return [
                    heading("Код комнаты"),
                    input,
                    arcadeButton("Войти", () => submit(input.value), "enter-room", () => !room.working()),
                    roomStatus(),
                    arcadeButton("‹  Назад", back, "back"),
                ];
            }
            case "room": return [
                heading(() => "Код " + (room.view()?.code ?? "")),
                note(() => room.view()?.track?.name ?? (room.seat === "host" ? "Выбери трек для обоих игроков" : "Хост выбирает трек. Он загрузится автоматически.")).style({ lineClamp: 2 }),
                note(() => {
                    const bpm = room.track()?.rhythm?.bpm;
                    return bpm ? "≈ " + bpm + " BPM" : "";
                }).style({ display: () => room.track()?.rhythm?.bpm ? "flex" : "none" }),
                UIRow(arcadeButton(() => room.working() ? "Загрузка…" : room.view()?.track ? "Заменить MP3" : "Загрузить MP3",
                    () => void room.pickTrack(), "room-track", () => !room.working()).style({
                    flex: 1,
                }),
                arcadeButton(() => browse.value ? "Свернуть" : "Фонотека", () => { browse.value = !browse.value; }, "room-catalog", () => !room.working())
                    .style({ flex: 1 })).style({ gap: 6, display: () => room.seat === "host" && room.view()?.startsIn === null ? "flex" : "none" }),
                ...(browse.value && room.seat === "host" && room.view()?.startsIn === null ? catalog.map(song =>
                    arcadeButton(song.name + " · " + song.bpm, () => { browse.value = false; void room.chooseCatalog(song.id); }, "room-song-" + song.id)) : []),
                UIRow(member(true), member(false)).style({ gap: 6 }),
                note(() => {
                    const state = room.view();
                    if ((state?.finished || state?.round?.ended)) return "Ожидаем возвращения второго игрока.";
                    if (state?.startsIn != null) return "Старт через " + Math.max(1, Math.ceil(state.startsIn / 1000));
                    if (state?.track && !room.track()) return "Загружаем трек…";
                    if (!state?.guest) return "Передай код второму игроку.";
                    return "";
                }).style({ color: palette.player }),
                roomStatus(),
                arcadeButton(readyLabel, () => void room.ready(), "room-ready", readyEnabled)
                    .style({ display: () => room.view()?.startsIn === null ? "flex" : "none" }),
                lobbyGuide,
                note(() => room.latency.value === null ? "" : "Пинг · " + room.latency.value + " мс").style({ display: () => room.latency.value === null ? "none" : "flex" }),
                arcadeButton("Выйти", back, "leave-room"),
            ];
        }
    }).style({ width: "100%", gap: 7 });

    const screen = UIScreen(
        UIBox(
            intro.backdrop,
            UIRow(intro.title).style({ position: "absolute", top: "8%", width: "100%", justifyContent: "center",
                display: () => page.value === "home" ? "flex" : "none" }),
            UIScrollable(UIColumn(
                UIBox(content).style({
                    width: "100%", maxWidth: () => page.value === "room" ? 540 : 330, padding: 10,
                    bgColor: () => page.value === "home" ? "#00000000" : "#160d20ed",
                    borderColor: "#693557", borderWidth: () => page.value === "home" ? 0 : 1, borderRadius: 7,
                }),
            ).style({ width: "100%", alignItems: "center", paddingHorizontal: 12, paddingBottom: 12 }))
                .style({
                    position: "absolute", left: 0, right: 0, bottom: 0, showScrollbar: false,
                    top: () => page.value === "home" ? "56%" : page.value === "room" ? "2%" : "14%",
                }),
        ).style({
            width: "100%", height: "100%", overflow: "hidden",
            bgGradient: "linear-gradient(180deg, #111421, #223c55 58%, #3292b9)",
        }),
    ).style({ bgColor: "#111421" }).named("beatclash-home").onBack(back)
        .onOpen(() => { visible = true; if (page.value === "home") intro.open(); })
        .onClose(() => { intro.close(); visible = false; codeInput?.blur(); serverInput?.blur(); });

    app.addEventListener("pause", () => intro.close());
    app.addEventListener("resume", () => { if (visible && page.value === "home") intro.open(); });

    function show(to: Page) {
        go(to);
        if (!visible) screen.open();
    }

    return {
        open: () => show("home"),
        openOnline: () => show(onlinePage()),
        restoreRoom: () => show(room.view() ? "room" : "online"),
    };
}
