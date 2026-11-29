// Original BeatClash instrumentals. Steps are sixteenths, pitches are semitone offsets.
export interface ClubSong {
    id: string;
    name: string;
    bpm: number;
    root: number;
    chords: number[];
    riff: number[];
    kicks: number[];
    voice: number;
}

export const setlist: ClubSong[] = [
    { id: "ignition", name: "Зажигание", bpm: 128, root: 38, chords: [0, 3, -2, -5], riff: [0,7,12,10,7,3,5,7], kicks: [0,4,8,12], voice: 0 },
    { id: "nightbus", name: "Последний ночной", bpm: 96, root: 42, chords: [0,-4,-2,-5], riff: [7,3,2,0,3,7,10,5], kicks: [0,3,7,10,14], voice: 1 },
    { id: "laser", name: "Лазерный дождь", bpm: 142, root: 35, chords: [0,5,3,-2], riff: [12,7,10,14,7,5,3,10], kicks: [0,6,8,11], voice: 2 },
    { id: "freight", name: "Грузовой лифт", bpm: 112, root: 36, chords: [0,0,-5,3], riff: [0,0,7,6,0,3,7,10], kicks: [0,5,8,10,15], voice: 3 },
    { id: "glass", name: "Стеклянный бит", bpm: 134, root: 40, chords: [0,-2,3,5], riff: [14,12,7,3,5,10,7,2], kicks: [0,4,8,12,15], voice: 1 },
    { id: "underpass", name: "Под переходом", bpm: 88, root: 37, chords: [0,3,-5,-2], riff: [3,2,0,7,5,3,2,-2], kicks: [0,7,9,14], voice: 3 },
    { id: "comet", name: "Хвост кометы", bpm: 156, root: 41, chords: [0,-5,-2,3], riff: [0,7,10,12,15,12,7,5], kicks: [0,6,10,13], voice: 2 },
    { id: "chrome", name: "Хром", bpm: 120, root: 34, chords: [0,5,-2,-4], riff: [0,12,7,3,7,10,3,5], kicks: [0,4,8,11,12], voice: 0 },
    { id: "switch", name: "Стрелка", bpm: 148, root: 39, chords: [0,-2,5,3], riff: [7,10,7,2,3,0,5,12], kicks: [0,3,8,14], voice: 3 },
    { id: "sunup", name: "До рассвета", bpm: 104, root: 43, chords: [0,-5,3,-2], riff: [3,7,10,7,5,3,0,2], kicks: [0,6,8,12], voice: 1 },
];

export const songSeconds = 75;
export function kickAt(song: ClubSong, bar: number, step: number) {
    if (bar % 16 === 7 && step >= 8) return false;
    return song.kicks.includes(step) || (bar % 8 === 7 && step === 15);
}
export function rhythmFor(song: ClubSong) {
    const beats = [], accents = [];
    const stepTime = 15 / song.bpm;
    for (let n = 0; n * stepTime < songSeconds; n++) {
        const step = n % 16, bar = Math.floor(n / 16);
        if (step % 4 === 0) beats.push({ time: n * stepTime, strength: step === 0 ? 0.9 : 0.42 });
        if (kickAt(song, bar, step)) accents.push({ time: n * stepTime, strength: step === 0 ? 1 : 0.65 });
    }
    return { bpm: song.bpm, beats, accents };
}
