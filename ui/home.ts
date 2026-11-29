import type { LanRoom } from "../network/client";
import { menuIntro } from "./attract";
import { member, trackPicker, waitingRoom } from "./lobby";
import { gameButton, note, palette } from "./theme";
import { movementSetting } from "./preferences";

type Page = "home" | "play" | "settings" | "online" | "join" | "server";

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
    const intro = menuIntro(muted);
    const play = arcadeButton("Играть", () => go("play"), "play");
    const settings = arcadeButton("Настройки", () => go("settings"), "settings");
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
        page.value = to;
        if (visible) {
            if (to === "home") intro.start();
            else intro.stop();
        }
    };
    const roomStatus = () => note(room.status).style({ color: palette.warning, display: () => room.status() ? "flex" : "none" });
    const connect = async (host: boolean, code = "") => {
        if (await room.connect(host ? "host" : "guest", code)) lobby.open();
    };
    const onlinePage = () => room.usesServerSetting() && !room.serverAddress() ? "server" : "online";
    const back = () => {
        if (room.working()) return;
        switch (page.value) {
            case "join": go("online"); break;
            case "server": go(room.serverAddress() ? "online" : "play"); break;
            case "online": go("play"); break;
            default: go("home");
        }
    };

    const leaveRoom = () => {
        if (room.working()) return;
        room.leave();
        show("online");
    };
    const guestPresent = () => Boolean(room.view()?.guest);
    function readiness(host: boolean) {
        if (!host && !guestPresent()) return "Ожидание игрока";
        const own = room.seat === (host ? "host" : "guest");
        const isReady = host ? room.view()?.hostReady : room.view()?.guestReady;
        return (own ? "Ты · " : "") + (isReady ? "Готов" : "Не готов");
    }
    const kick = gameButton("×", () => void room.kick()).named("kick-guest").style({
        display: () => room.seat === "host" && guestPresent() &&
            (room.view()?.startsIn === null || room.view()?.finished || room.view()?.round?.ended) ? "flex" : "none",
    });
    const previewing = signal(false);
    const previewError = signal("");
    let preview: AudioPlayer | undefined;
    const stopPreview = () => {
        preview?.removeEventListener("completed", stopPreview);
        preview?.stop();
        preview = undefined;
        previewing.value = false;
    };
    effect(() => { void room.track(); stopPreview(); previewError.value = ""; });
    function listen() {
        if (previewing.value) { stopPreview(); return; }
        const track = room.track();
        if (!track) return;
        try {
            preview = new AudioPlayer(track.source);
            preview.volume = muted() ? 0 : 1;
            preview.addEventListener("completed", stopPreview);
            preview.play();
            previewing.value = true;
            previewError.value = "";
        } catch {
            stopPreview();
            previewError.value = "Не удалось прослушать трек.";
        }
    }
    const music = UIColumn(
        trackPicker({
            online: true, uploadLabel: () => room.working() ? "Загрузка…" : room.view()?.track ? "Заменить MP3" : "Загрузить MP3",
            upload: () => void room.pickTrack(), choose: id => void room.chooseCatalog(id),
            editable: () => room.seat === "host" && room.view()?.startsIn === null, busy: room.working,
        }),
        note(() => room.view()?.track?.name ?? (room.seat === "host" ? "Выбери трек для обоих игроков" : "Хост выбирает трек. Он загрузится автоматически."))
            .style({ color: palette.player, lineClamp: 2 }),
        note(() => "≈ " + room.track()?.rhythm?.bpm + " BPM").style({ display: () => room.track()?.rhythm?.bpm ? "flex" : "none" }),
        gameButton(() => previewing.value ? "Стоп" : "Послушать", listen).named("room-preview")
            .style({ display: () => room.track() ? "flex" : "none" }),
        note(() => previewError.value).style({ display: () => previewError.value ? "flex" : "none" }),
    ).style({ gap: 6 });
    const readyEnabled = () => ready() && !!room.track() && !room.working() && room.view()?.startsIn === null;
    const actions = UIColumn(
        gameButton(() => (room.seat === "host" ? room.view()?.hostReady : room.view()?.guestReady) ? "Отменить готовность" : "Готов", () => {
            if (readyEnabled()) void room.ready();
        }, true).named("room-ready").style({ opacity: () => readyEnabled() ? 1 : 0.5 }),
        note(() => {
            const state = room.view();
            if (state?.finished || state?.round?.ended) return "Ожидаем возвращения второго игрока.";
            if (state?.startsIn != null) return "Старт через " + Math.max(1, Math.ceil(state.startsIn / 1000));
            if (state?.track && !room.track()) return "Загружаем трек…";
            return state?.guest ? "" : "Передай код второму игроку.";
        }),
        roomStatus(),
        note(() => "Пинг · " + room.latency.value + " мс").style({ display: () => room.latency.value === null ? "none" : "flex" }),
    ).style({ gap: 6 });
    const lobby = waitingRoom({
        title: () => "Комната · " + (room.view()?.code ?? ""),
        players: UIRow(member("player", "Хост", () => readiness(true)),
            member("bot", () => guestPresent() ? "Игрок 2" : "Свободно", () => readiness(false), guestPresent, kick)),
        music, actions, leave: leaveRoom, backId: "leave-room",
    }).named("beatclash-online-room").onClose(stopPreview);
    app.addEventListener("pause", stopPreview);

    const content = UIColumn(() => {
        switch (page.value) {
            case "home": return [
                UIRow(play.style({ flex: 1 }), settings.style({ flex: 1 })).style({ gap: 8 }),
                gameButton("Повторить заставку", intro.start).named("title-replay"),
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
        }
    }).style({ width: "100%", gap: 7 });

    const screen = UIScreen(
        UIBox(
            UIImage(asset("../assets/ui/club-depth.png")).style({ position: "absolute", width: "100%", height: "100%" }),
            intro.background.style({ position: "absolute", width: "100%", height: "100%",
                display: () => page.value === "home" ? "flex" : "none" }),
            UIScrollable(UIColumn(
                UIBox(content).style({
                    width: "100%", maxWidth: 410, padding: 10,
                    bgColor: () => page.value === "home" ? "#00000000" : "#160d20ed",
                    borderColor: "#693557", borderWidth: () => page.value === "home" ? 0 : 1, borderRadius: 7,
                }),
            ).style({ width: "100%", alignItems: "center", paddingHorizontal: 12, paddingBottom: 12 }))
                .style({
                    position: "absolute", left: 0, right: 0, bottom: 0, showScrollbar: false,
                    top: () => page.value === "home" ? "64%" : "10%",
                }),
        ).style({
            width: "100%", height: "100%", overflow: "hidden",
            bgGradient: "linear-gradient(180deg, #111421, #223c55 58%, #3292b9)",
        }),
    ).style({ bgColor: "#111421" }).named("beatclash-home").onBack(back)
        .onOpen(() => { visible = true; if (page.value === "home") intro.start(); })
        .onClose(() => { visible = false; intro.stop(); codeInput?.blur(); serverInput?.blur(); });


    app.addEventListener("pause", intro.stop);
    app.addEventListener("resume", () => { if (visible && page.value === "home") intro.start(); });

    function show(to: Page) {
        go(to);
        if (!visible) screen.open();
    }

    return {
        open: () => show("home"),
        openOnline: () => show(onlinePage()),
        closeRoom: () => lobby.close(),
        restoreRoom: () => room.view() ? lobby.open() : show("online"),
    };
}
