import { ROUND_SECONDS } from "./rhythm";
import type { TrackRhythm } from "./rhythm";

export interface Track {
    name: string;
    source: ConstructorParameters<typeof AudioPlayer>[0];
    duration: number;
    rhythm?: TrackRhythm;
}

export function fileProblem(file: File): string | null {
    const name = (file.name || "").trim();
    const mime = (file as File & { type?: string }).type || "";
    if (name.includes(".") && !/\.mp3$/i.test(name) && !/^audio\/(mpeg|mp3)$/i.test(mime)) return "Выбери файл MP3.";
    if (file.size === 0 || file.size > 30 * 1024 * 1024) return "Размер MP3 должен быть от 1 байта до 30 МБ.";
    return null;
}

export function pickMp3() {
    return openFilePicker({ accept: "audio/*" });
}

export function mp3Name(file: File) {
    const name = (file.name || "Мой трек").trim();
    return /\.mp3$/i.test(name) ? name : name + ".mp3";
}

export function customTrack(file: File, rhythm?: TrackRhythm): Track {
    return { name: mp3Name(file), source: file, duration: ROUND_SECONDS, rhythm };
}
