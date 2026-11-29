import { analyzePickedTrack } from "../audio/analyze";
import type { TrackRhythm } from "../audio/rhythm";
import { catalog, catalogTrack } from "../audio/catalog";
import { customTrack, fileProblem, pickMp3 } from "../audio/tracks";
import type { Track } from "../audio/tracks";
import { ARENA_SIZE, AUDIENCE_SPOTS, GIFT_POINTS, arenaDancer } from "../game/world";
import { ACTOR_CELL, AUDIENCE_IMAGES, CROWD_ROWS, FIGHTER_IMAGES, FIGHTER_TAGS, STAGE_IMAGE, STAGE_STRIPS, audienceSize } from "../scene/layout";
import { ITEM_ICONS } from "./art";
import { arenaTag, scoreboard } from "./hud";
import { gameButton, note, palette } from "./theme";

const idleScore = { player: 0, bot: 0, seconds: 75 };

const MENU_AUDIENCE = [
    { x: 132, y: 351 }, { x: 223, y: 336 }, { x: 342, y: 347 },
    { x: 618, y: 338 }, { x: 735, y: 354 }, { x: 831, y: 349 },
    { x: 99, y: 425 }, { x: 181, y: 400 }, { x: 281, y: 412 },
    { x: 677, y: 409 }, { x: 773, y: 403 }, { x: 864, y: 420 },
    { x: 171, y: 470 }, { x: 311, y: 473 }, { x: 443, y: 481 },
    { x: 539, y: 467 }, { x: 646, y: 471 }, { x: 786, y: 472 },
];

export function arenaPreview(decorative = false) {
    const { width, height } = ARENA_SIZE;
    const box = (x: number, y: number, w: number, h: number) => ({
        position: "absolute" as const, left: `${x / width * 100}%` as const, top: `${y / height * 100}%` as const,
        width: `${w / width * 100}%` as const, height: `${h / height * 100}%` as const,
    });
    const actor = (image: string, x: number, y: number, size: number, frame = 0, row = 0) =>
        UIImage(image).setSourceRect(frame * ACTOR_CELL, row * ACTOR_CELL, ACTOR_CELL, ACTOR_CELL)
            .style(box(x - size / 2, y - size, size, size));
    const crowd = decorative ? [...AUDIENCE_SPOTS, ...MENU_AUDIENCE].sort((a, b) => a.y - b.y) : AUDIENCE_SPOTS;
    return UIBox(
        ...STAGE_STRIPS.map((strip) => UIImage(STAGE_IMAGE).setSourceRect(0, strip.sourceY, width, strip.sourceHeight)
            .style(box(0, strip.y, width, strip.height))),
        ...(["player", "bot"] as const).flatMap((id) => {
            const { x, y } = arenaDancer(id);
            return [
                actor(FIGHTER_IMAGES[id], x, y, ACTOR_CELL),
                ...(decorative ? [] : [UIImage(FIGHTER_TAGS[id]).style(box(x - 51, y - 111.5, 102, 27))]),
            ];
        }),
        ...crowd.map(({ x, y }, index) => actor(AUDIENCE_IMAGES[index % AUDIENCE_IMAGES.length],
            x, y, audienceSize(index), index % 4, CROWD_ROWS[index % CROWD_ROWS.length])),
    ).style({ width: "100%", aspectRatio: width / height });
}

export function createMenu(start: (track: Track, player?: AudioPlayer) => void, ready: () => boolean, loadMessage: () => string, back: () => void, muted: () => boolean) {
    const picked = signal<File | null>(null);
    const builtIn = signal<Track | undefined>(undefined);
    const browsing = signal(false);
    let pendingTrack: Track | undefined;
    const status = signal("");
    const selectingFile = signal(false);
    const previewing = signal(false);
    const analyzing = signal(false);
    const rhythm = signal<TrackRhythm | undefined>(undefined);
    let analysisVersion = 0;
    let preview: AudioPlayer | undefined;

    function stopPreview() {
        preview?.stop();
        previewing.value = false;
        // LeCodes Desktop does not seek. Recreate the player before the next preview.
        if (preview && device.platform === "desktop") {
            preview.removeEventListener("completed", resetPreview);
            preview = undefined;
        }
    }

    async function pickFile() {
        if (selectingFile.value) return;
        selectingFile.value = true;
        try {
            const file = await pickMp3();
            if (!file) return;
            const problem = fileProblem(file);
            if (problem) {
                status.value = problem;
                return;
            }
            stopPreview();
            preview?.removeEventListener("completed", resetPreview);
            picked.value = file;
            builtIn.value = pendingTrack = undefined;
            browsing.value = false;
            preview = undefined;
            status.value = "";
            void analyze(file);
        } catch {
            status.value = "Не удалось открыть файл. Попробуй выбрать MP3 ещё раз.";
        } finally {
            selectingFile.value = false;
        }
    }

    async function analyze(file: File) {
        const version = ++analysisVersion;
        const current = () => version === analysisVersion;
        analyzing.value = true;
        rhythm.value = undefined;
        try {
            const result = await analyzePickedTrack(file, current);
            if (!current()) return;
            rhythm.value = result;
            if (pendingTrack?.source === file) pendingTrack.rhythm = result;
            if (!result) status.value = "Не удалось проанализировать MP3. Можно начать баттл без тряски в такт.";
        } catch (error) {
            if (current()) status.value = "Не удалось проанализировать MP3. Можно начать баттл без тряски в такт.";
            console.warn("BeatClash: MP3 analysis failed", error);
        } finally {
            if (current()) analyzing.value = false;
        }
    }

    function chooseSong(id: string) {
        stopPreview();
        preview?.removeEventListener("completed", resetPreview);
        preview = undefined;
        pendingTrack = undefined;
        analysisVersion++;
        analyzing.value = false;
        picked.value = null;
        builtIn.value = catalogTrack(id);
        rhythm.value = builtIn.value?.rhythm;
        browsing.value = false;
        status.value = "";
    }

    function preparePreview() {
        if (preview) return preview;
        const file = builtIn.value?.source ?? picked.value;
        if (!file) return undefined;
        let player: AudioPlayer;
        try { player = new AudioPlayer(file); }
        catch { status.value = "Плеер не открыл аудио. Выбери другой MP3 или трек из фонотеки."; return; }
        player.volume = muted() ? 0 : 1;
        player.addEventListener("completed", resetPreview);
        preview = player;
        return player;
    }

    function resetPreview() {
        previewing.value = false;
    }

    function togglePreview() {
        if (previewing.value) {
            stopPreview();
            return;
        }
        const player = preparePreview();
        if (!player) return;
        previewing.value = true;
        player.time = 0;
        player.play();
        player.volume = muted() ? 0 : 1;
    }

    function play() {
        if (!ready()) return;
        status.value = "";
        const file = picked.value;
        const track = builtIn.value ?? (file && customTrack(file, rhythm.value));
        if (!track) {
            void pickFile();
            return;
        }
        const player = preparePreview();
        if (!player) return;
        stopPreview();
        player.removeEventListener("completed", resetPreview);
        // Transfer the prepared player before closing the menu. Its close handler only stops previews.
        preview = undefined;
        if (analyzing.value) pendingTrack = track;
        start(track, device.platform === "desktop" ? undefined : player);
    }

    const arena = UIColumn(
        scoreboard(() => idleScore),
        UIBox(
            arenaPreview(),
            UIBox(arenaTag()).style({ position: "absolute", left: 6, top: 5 }),
        ).style({ width: "100%" }),
    ).style({
        flexGrow: 1, flexShrink: 1, minWidth: 0, borderRadius: 8, borderWidth: 1, borderColor: palette.line, overflow: "hidden",
        bgColor: "#1b1421", $portrait: { flexGrow: 0, flexShrink: 0, width: "100%" },
    });

    const music = UIColumn(
        UIColumn(
            UIText("Твой трек").style({ color: palette.text, fontWeight: 800, fontSize: 21 }),
            UIText("Музыка твоего баттла").style({ color: palette.muted, fontSize: 12 }),
        ).style({ gap: 3 }),
        gameButton(() => {
            const file = picked.value;
            return file ? "Заменить MP3" : "Выбрать свой MP3";
        }, () => void pickFile()).named("choose-mp3"),
        gameButton(() => browsing.value ? "Свернуть фонотеку" : "Фонотека · 10 треков", () => { browsing.value = !browsing.value; }).named("catalog"),
        UIColumn(() => browsing.value ? catalog.map(song => gameButton(song.name + " · " + song.bpm, () => chooseSong(song.id)).named("song-" + song.id)) : []).style({ gap: 4 }),
        UIColumn(
            UIText(() => builtIn.value?.name ?? picked.value?.name ?? "").style({ color: palette.player, fontSize: 12, lineClamp: 2 }),
            note(() => {
                if (analyzing.value) return "Определяем ритм трека…";
                const result = rhythm.value;
                if (!result) return "";
                return result.bpm ? "≈ " + result.bpm + " BPM" : "Устойчивый темп не определился";
            }).style({ display: () => analyzing.value || rhythm.value ? "flex" : "none" }),
            gameButton(() => previewing.value ? "Стоп" : "Послушать", togglePreview).named("preview"),
        ).style({ gap: 7, display: () => picked.value || builtIn.value ? "flex" : "none" }),
        gameButton(() => {
            if (!ready()) return "Загрузка сцены…";
            return "▶  Начать баттл";
        }, play, true).named("start").style({ display: () => picked.value || builtIn.value ? "flex" : "none" }),
        UIColumn(() => {
            const message = status.value || loadMessage();
            return message ? [note(message).style({ color: palette.warning })] : [];
        }).style({ display: () => status.value || loadMessage() ? "flex" : "none" }),
        note("У пульта нажми «Микс». Лови зелёную зону и собирай серию.").style({ fontSize: 11 }),
        note("75 секунд на раунд").style({ fontSize: 10 }),
    ).style({
        width: 252, padding: 13, gap: 8, bgGradient: "linear-gradient(145deg, #221824, #19141e)",
        borderColor: palette.line, borderWidth: 1, borderRadius: 8,
        $portrait: { width: "100%" },
    });

    const instructions = UIColumn(
        UIText("Предметы с танцпола").style({ fontSize: 18, fontWeight: 800, color: palette.text }),
        note("Подбери подарок на золотой точке и получи +" + GIFT_POINTS + " очков.").style({ fontSize: 11 }),
        UIRow(...[
            ["cross", "Крест", "Щит на 10 секунд"],
            ["goose", "Гусь", "Проламывает стену"],
            ["hammer", "Кувалда", "Подбрасывает соперника"],
        ].map(([kind, name, description]) => UIColumn(
            UIImage(ITEM_ICONS[kind as "cross" | "goose" | "hammer"]).style({ width: 42, height: 42 }),
            UIText(name).style({ color: palette.text, fontSize: 12, fontWeight: 700, textAlign: "center" }),
            note(description).style({ fontSize: 10 }),
        ).style({ alignItems: "center", gap: 3, flex: 1, minWidth: 0, padding: 4, borderRadius: 7, bgColor: palette.panel }))).style({ gap: 6 }),
    ).style({ gap: 8 });

    const screen = UIScreen(UIScrollable(
        UIColumn(
            UIRow(
                UIImage(asset("../assets/ui/logo.png")).style({ width: 152, height: 21 }),
                UIText("ИГРОК  VS  БОТ").style({
                    fontFamily: "monospace", fontSize: 10, letterSpacing: 1, color: palette.player,
                }),
            ).style({ alignItems: "center", justifyContent: "space-between", paddingVertical: 8 }),
            UIRow(arena, music).style({ alignItems: "flex-start", gap: 10, $portrait: { flexDirection: "column" } }),
            instructions,
            gameButton("‹  Главное меню", back).named("solo-back"),
        ).style({ width: "100%", maxWidth: 1140, alignSelf: "center", gap: 11, padding: 10 }),
    ).style({
        width: "100%", height: "100%", paddingLeft: "safe-left", paddingRight: "safe-right",
        paddingTop: "safe-top", paddingBottom: "safe-bottom", showScrollbar: false,
    })).style({ bgGradient: "radial-gradient(ellipse at 50% 5%, #24122c, #100d15)" }).named("beatclash-menu").onClose(stopPreview).onBack(back);
    app.addEventListener("pause", stopPreview);
    return screen;
}
