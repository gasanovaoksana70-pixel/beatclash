import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { setlist, songSeconds, kickAt } from "../audio/score.ts";

const require = createRequire(import.meta.url);
const encoder = runInNewContext(readFileSync(require.resolve("lamejs/lame.min.js"), "utf8") + "\nlamejs");
const folder = new URL("../assets/set/", import.meta.url);
mkdirSync(folder, { recursive: true });
const rate = 32000;
const tau = 2 * Math.PI;
const phase = (pitch, t) => tau * 440 * 2 ** ((pitch - 69) / 12) * t;

function exportMp3(name, mix) {
    const mp3 = new encoder.Mp3Encoder(1, rate, 96);
    const chunks = [];
    for (let start = 0; start < mix.length; start += 1152) {
        const pcm = Int16Array.from(mix.subarray(start, start + 1152), v => 32760 * Math.tanh(v));
        chunks.push(Buffer.from(mp3.encodeBuffer(pcm)));
    }
    chunks.push(Buffer.from(mp3.flush()));
    writeFileSync(new URL(name + ".mp3", folder), Buffer.concat(chunks));
}

function render(song, index) {
    const mix = new Float32Array(rate * (songSeconds + 0.1));
    const sixteenth = 15 / song.bpm;
    let random = 0x714a12 + index;
    function noise() {
        random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
        return random / 2147483648 - 1;
    }
    function note(at, seconds, synth) {
        const offset = Math.round(at * rate);
        const count = Math.min(Math.ceil(seconds * rate), mix.length - offset);
        for (let j = 0; j < count; j++) mix[offset + j] += synth(j / rate);
    }
    for (let n = 0; n * sixteenth < songSeconds; n++) {
        const step = n % 16, bar = Math.floor(n / 16);
        const at = n * sixteenth;
        const bass = song.root + song.chords[Math.floor(bar / 2) % 4];
        const breakdown = bar % 16 === 7;
        if (kickAt(song, bar, step)) {
            note(at, 0.36, t => 0.94 * Math.exp(-t * 13) * Math.sin(tau * (46 * t + 2.4 * (1 - Math.exp(-42 * t)))));
        }
        if (step === 4 || step === 12 || (bar % 4 === 3 && step === 15)) {
            note(at, 0.21, t => 0.4 * Math.exp(-t * 23) * (noise() + 0.5 * Math.sin(tau * 178 * t)));
        }
        if (step % 2 === 0 || (step >= 12 && bar % 4 === 3)) {
            let last = 0;
            const decay = step === 14 && !breakdown ? 24 : 96;
            note(at + (step % 4 ? 0.009 : 0), 0.16, t => {
                const white = noise(), hat = (white - last) * Math.exp(-decay * t) * 0.12;
                last = white;
                return hat;
            });
        }
        if (step % 4 === 0 || (step === 11 && !breakdown)) {
            const pitch = bass + (step === 12 ? 7 : 0);
            note(at, sixteenth * 3.4, t => {
                const a = phase(pitch, t);
                return 0.37 * (Math.sin(a) + 0.22 * Math.sin(2 * a)) * (1 - Math.exp(-100 * t)) * Math.exp(-6 * t);
            });
        }
        if (step === 0) {
            for (const interval of [0, 3, 7]) {
                note(at, sixteenth * 15, t => 0.083 * Math.sin(phase(bass + 12 + interval, t)) * Math.min(1, t * 9) * Math.exp(-1.8 * t));
            }
        }
        if (step % 2 === (index % 2) && (!breakdown || step < 8)) {
            const pitch = bass + 24 + song.riff[(Math.floor(step / 2) + (bar % 4 === 3 ? 3 : 0)) % 8];
            const lead = t => {
                const a = phase(pitch, t);
                const wave = Math.sin(a + (0.45 + song.voice * 0.42) * Math.sin(a * (song.voice === 2 ? 3 : 2)) * Math.exp(-8 * t));
                return 0.23 * wave * (1 - Math.exp(-180 * t)) * Math.exp(-(5 + song.voice * 1.4) * t);
            };
            note(at, 0.42, lead);
            note(at + sixteenth * 3, 0.32, t => lead(t) * 0.21);
        }
    }
    for (let i = mix.length - rate; i < mix.length; i++) mix[i] *= (mix.length - i) / rate;
    exportMp3(song.id, mix);
}

setlist.forEach(render);
const horn = new Float32Array(rate * 5);
for (let i = 0; i < horn.length; i++) {
    const t = i / rate, pulse = t % 0.72;
    const env = Math.min(1, pulse * 90) * Math.max(0, Math.min(1, (0.38 - pulse) * 60)) * Math.min(1, (5 - t) * 16);
    horn[i] = env * (0.31 * Math.sin(tau * 875 * t) + 0.12 * Math.sin(tau * 1750 * t));
}
exportMp3("forklift", horn);
