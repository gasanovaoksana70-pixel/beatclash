import { analyzePickedTrack } from "../audio/analyze";
import type { TrackRhythm } from "../audio/rhythm";
import { catalogTrack } from "../audio/catalog";
import { customTrack, fileProblem, pickMp3 } from "../audio/tracks";
import type { Track } from "../audio/tracks";
import { member, trackPicker, waitingRoom } from "./lobby";
import { gameButton, note, palette } from "./theme";

export function createMenu(start: (track: Track, player?: AudioPlayer) => void, ready: () => boolean, loadMessage: () => string, back: () => void, muted: () => boolean) {
    const picked = signal<File | null>(null);
    const builtIn = signal<Track | undefined>(undefined);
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

    const selected = () => Boolean(picked.value || builtIn.value);
    const music = UIColumn(
        trackPicker({
            uploadLabel: () => selectingFile.value ? "Загрузка…" : picked.value ? "Заменить MP3" : "Выбрать свой MP3",
            upload: () => void pickFile(), choose: chooseSong, editable: () => true, busy: () => selectingFile.value,
        }),
        note(() => builtIn.value?.name ?? picked.value?.name ?? "Выбери трек для баттла").style({ color: palette.player }),
        note(() => analyzing.value ? "Определяем ритм трека…" : rhythm.value?.bpm ? "≈ " + rhythm.value.bpm + " BPM" : "")
            .style({ display: () => analyzing.value || rhythm.value?.bpm ? "flex" : "none" }),
        gameButton(() => previewing.value ? "Стоп" : "Послушать", togglePreview).named("preview")
            .style({ display: () => selected() ? "flex" : "none" }),
    ).style({ gap: 6 });
    const actions = UIColumn(
        gameButton(() => ready() ? "▶  Начать баттл" : "Загрузка сцены…", () => {
            if (selected() && !selectingFile.value) play();
        }, true).named("start").style({ opacity: () => selected() && ready() && !selectingFile.value ? 1 : 0.5 }),
        note(() => status.value || loadMessage()).style({
            color: palette.warning, display: () => status.value || loadMessage() ? "flex" : "none",
        }),
    ).style({ gap: 6 });
    const screen = waitingRoom({
        title: "Комната с ботом", players: UIRow(member("player", "Игрок", "Ты"), member("bot", "Бот", "Готов")),
        music, actions, leave: back, backId: "solo-back",
    }).named("beatclash-menu").onClose(stopPreview);
    app.addEventListener("pause", stopPreview);
    return screen;
}
