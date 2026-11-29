import { detectRhythm, ENVELOPE_RATE, ROUND_SECONDS } from "./rhythm";
import type { AudioFrame, TrackRhythm } from "./rhythm";
import { createMp3Decoder } from "./vendor/minimp3";

// LeCodes 2.14 exposes picked files as host handles. This is the same byte reader
// used by FetchResponse.bytes(). Reading the handle directly keeps ownership with File.
declare const _creatorFetch: { toBytes(id: number): Uint8Array };

async function readFile(file: File) {
    const readable = file as File & { bytes?: () => Uint8Array | Promise<Uint8Array>; arrayBuffer?: () => Promise<ArrayBuffer> };
    if (typeof readable.bytes === "function") return await readable.bytes();
    if (typeof readable.arrayBuffer === "function") return new Uint8Array(await readable.arrayBuffer());
    const handle = (file as File & { _h?: { id: number } })._h;
    if (!handle || typeof _creatorFetch === "undefined") throw new Error("File bytes unavailable");
    const bytes = _creatorFetch.toBytes(handle.id);
    if (!bytes.length || (file.size > 0 && bytes.length !== file.size)) throw new Error("Incomplete MP3");
    return bytes;
}

const db = (power: number) => 10 * Math.log10(Math.max(1e-8, power));

class AudioEnvelope {
    readonly frames: AudioFrame[] = [];
    private window: number;
    private windowEnd: number;
    private readonly coefficients: number[];
    private readonly left = [0, 0, 0];
    private readonly right = [0, 0, 0];
    private readonly energy = [0, 0, 0, 0];
    private leftEnergy = 0;
    private rightEnergy = 0;
    private count = 0;

    constructor(private readonly rate: number) {
        this.window = Math.round(rate / ENVELOPE_RATE);
        this.windowEnd = this.window;
        this.coefficients = [140, 550, 2100].map(hz => 1 - Math.exp(-2 * Math.PI * hz / rate));
    }

    append(pcm: Int16Array, channels: number) {
        for (let index = 0; index < pcm.length && this.frames.length < ROUND_SECONDS * ENVELOPE_RATE; index += channels) {
            const left = pcm[index] / 32768;
            this.leftEnergy += left * left;
            this.filter(left, this.left);
            if (channels === 2) {
                const right = pcm[index + 1] / 32768;
                this.rightEnergy += right * right;
                this.filter(right, this.right);
            }
            this.count++;
            if (this.count < this.window) continue;
            const total = this.count * channels;
            this.frames.push({
                loudness: db((this.leftEnergy + this.rightEnergy) / total),
                bands: this.energy.map(value => db(value / total)),
            });
            this.energy.fill(0);
            this.leftEnergy = this.rightEnergy = this.count = 0;
            const end = Math.round((this.frames.length + 1) * this.rate / ENVELOPE_RATE);
            this.window = end - this.windowEnd;
            this.windowEnd = end;
        }
    }

    private filter(sample: number, state: number[]) {
        for (let band = 0; band < state.length; band++) {
            state[band] += this.coefficients[band] * (sample - state[band]);
        }
        const low = state[0];
        const lowerMid = state[1] - low;
        const upperMid = state[2] - state[1];
        const high = sample - state[2];
        this.energy[0] += low * low;
        this.energy[1] += lowerMid * lowerMid;
        this.energy[2] += upperMid * upperMid;
        this.energy[3] += high * high;
    }
}

export async function analyzeMp3(bytes: Uint8Array, active: () => boolean = () => true): Promise<TrackRhythm | undefined> {
    const decoder = createMp3Decoder();
    decoder.decoder_init();
    decoder.decoder_set_mp3_data_size(bytes.length);
    new Uint8Array(decoder.memory.buffer, decoder.decoder_mp3_data_offset(), bytes.length).set(bytes);
    let envelope: AudioEnvelope | undefined;
    let rate = 0;
    let expectedChannels = 0;
    for (let seconds = 0; seconds < ROUND_SECONDS;) {
        if (!active()) return;
        decoder.decoder_decode(Math.min(0.55, ROUND_SECONDS - seconds) + 0.05);
        const size = decoder.decoder_pcm_data_size();
        if (!size) break;
        const channels = decoder.decode_results_num_channels();
        const sampleRate = decoder.decode_results_sampling_rate();
        if (sampleRate < 8000 || sampleRate > 48000 || (channels !== 1 && channels !== 2)) break;
        if (envelope && (sampleRate !== rate || channels !== expectedChannels)) break;
        rate = sampleRate;
        expectedChannels = channels;
        envelope ??= new AudioEnvelope(rate);
        envelope.append(new Int16Array(decoder.memory.buffer, decoder.decoder_pcm_data_offset(), size / 2), channels);
        const position = decoder.decoder_current_time();
        if (!Number.isFinite(position) || position <= seconds) break;
        seconds = position;
        // Leave the UI and preview audio responsive between chunks.
        await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    if (active() && envelope?.frames.length) return detectRhythm(envelope.frames);
}

export async function analyzePickedTrack(file: File, active: () => boolean) {
    const bytes = await readFile(file);
    if (active() && bytes.length <= 30 * 1024 * 1024) return analyzeMp3(bytes, active);
}

