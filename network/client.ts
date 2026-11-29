import { analyzeMp3 } from "../audio/analyze";
import type { TrackRhythm } from "../audio/rhythm";
import { fileProblem, pickMp3, mp3Name } from "../audio/tracks";
import { catalogTrack } from "../audio/catalog";
import type { Track } from "../audio/tracks";
import type { MatchInput } from "../game/types";
import type { RoomState, RoundAction, Seat, StepMessage, WireMessage } from "./protocol";
import type { Member } from "./room-server";

const PREFIX = "/beatclash-lan";
const CONNECTION_HELP = "Сервер недоступен. Проверь адрес и подключение к интернету.";

const SERVER_KEY = "beatclash-server";

class RequestError extends Error {
    constructor(readonly status: number, message: string) { super(message); }
}

async function api(origin: string, path: string, options?: Parameters<typeof fetch>[1]) {
    const response = await fetch(origin + PREFIX + path, { timeout: 6000, ...options });
    if (response.status !== 200) {
        let message = CONNECTION_HELP;
        try { message = response.json<{ message?: string }>().message ?? message; } catch {}
        throw new RequestError(response.status, message);
    }
    return response;
}

export class LanRoom {
    private readonly state = signal<RoomState | null>(null);
    private readonly loaded = signal<Track | null>(null);
    private readonly message = signal("");
    private readonly pending = signal(false);
    private member?: Member & { origin: string };
    private readonly server = signal(localStorage.getItem(SERVER_KEY) ?? "https://beatclash.onrender.com");
    private timer?: ReturnType<typeof setTimeout>;
    private sequence = 0;
    private actions: { sequence: number; action: RoundAction }[] = [];
    private movement: MatchInput = {};
    private activeRevision = 0;
    private busy = false;
    private started = false;
    private lastContact = 0;
    private socket?: WebSocket;
    private mask = 0;
    private steps: StepMessage[] = [];
    private pingAt = 0;
    readonly latency = signal<number | null>(null);
    seed?: number;
    takeSteps() { return this.steps.splice(0); }
    seat: Seat = "host";

    constructor(
        private readonly begin: (track: Track, room: LanRoom) => void,
        private readonly disconnected: () => void,
    ) {}

    view = () => this.state.value;
    track = () => this.loaded.value;
    status = () => this.message.value;
    working = () => this.pending.value;

    serverAddress = () => this.server.value;
    usesServerSetting = () => device.platform !== "web";

    setServerAddress(value: string) {
        const input = value.trim();
        const address = /^https?:\/\//i.test(input) ? input : "http://" + input;
        const match = /^(https?):\/\/([a-z\d-]+(?:\.[a-z\d-]+)*)(?::(\d{1,5}))?\/?$/i.exec(address);
        const https = match?.[1].toLowerCase() === "https";
        const port = match?.[3] === undefined ? (https ? 443 : 4501) : Number(match[3]);
        if (!match || port < 1 || port > 65535) {
            this.message.value = "Введи адрес сервера, например 192.168.0.107:4501.";
            return false;
        }
        const origin = match[1].toLowerCase() + "://" + match[2] + (https && port === 443 ? "" : ":" + port);
        this.server.value = origin;
        localStorage.setItem(SERVER_KEY, origin);
        this.message.value = "";
        return true;
    }

    async connect(seat: Seat, code = "") {
        if (this.pending.value || this.member) return false;
        this.message.value = "";
        const origin = this.usesServerSetting() ? this.server.value : "";
        if (this.usesServerSetting() && !origin) {
            this.message.value = "Укажи адрес сервера.";
            return false;
        }
        if (seat === "guest" && !/^\d{6}$/.test(code)) {
            this.message.value = "Введи шестизначный код комнаты.";
            return false;
        }
        this.pending.value = true;
        try {
            const path = seat === "host" ? "/create" : "/" + code + "/join";
            const response = await api(origin, path, { method: "POST" });
            const member = response.json<Member>();
            if (!member?.token || !member.room?.code) throw new Error("Invalid room response");
            this.member = { ...member, origin };
            this.seat = seat;
            this.state.value = this.member.room;
            this.lastContact = Date.now();
            if (member.socketUrl) this.openSocket(member.socketUrl, member);
            this.schedule(0);
            return true;
        } catch (error) {
            this.message.value = error instanceof RequestError ? error.message : CONNECTION_HELP;
            return false;
        } finally {
            this.pending.value = false;
        }
    }

    async pickTrack() {
        if (this.pending.value || !this.member || this.seat !== "host") return;
        const member = this.member;
        this.pending.value = true;
        this.message.value = "";
        try {
            const file = await pickMp3();
            if (!file || this.member !== member) return;
            const problem = fileProblem(file);
            if (problem) throw new Error(problem);
            const body = new FormData();
            body.append("track", file, mp3Name(file));
            await this.request(member, "track", { body, timeout: 90000 });
        } catch (error) {
            if (this.member === member) this.message.value = error instanceof Error ? error.message : "Не удалось выбрать трек.";
        } finally {
            this.pending.value = false;
        }
    }

    async ready() {
        if (!this.loaded.value || !this.activeRevision) return;
        await this.command("ready", { headers: { "x-beatclash-revision": String(this.activeRevision) } });
    }

    async chooseCatalog(id: string) {
        if (this.seat === "host") await this.command("catalog", { headers: { "x-beatclash-song": id } });
    }

    private openSocket(url: string, member: Member) {
        let socket: WebSocket;
        try { socket = new WebSocket(url); } catch { return; }
        this.socket = socket;
        socket.addEventListener("open", () => socket.send(JSON.stringify({ code: member.room.code, token: member.token })));
        socket.addEventListener("message", raw => {
            if (this.socket !== socket) return;
            let msg: WireMessage | { type: "pong"; time: number } | { type: "connected" };
            try { msg = JSON.parse(raw); } catch { return; }
            if (msg.type === "start" && this.loaded.value) {
                this.seed = msg.seed;
                this.mask = 0;
                this.steps = [];
                this.started = true;
                this.begin(this.loaded.value, this);
            } else if (msg.type === "step" && this.seed !== undefined) {
                this.steps.push(msg);
            } else if (msg.type === "pong") {
                this.latency.value = Math.max(0, Date.now() - msg.time);
            } else if (msg.type === "connected") {
                this.pingAt = Date.now();
                socket.send(JSON.stringify({ type: "ping", time: this.pingAt }));
            }
        });
        socket.addEventListener("close", () => {
            if (this.socket !== socket) return;
            this.socket = undefined;
            this.latency.value = null;
        });
    }

    async kick() { await this.command("kick"); }

    leave() {
        const member = this.member;
        this.clear();
        if (member) void this.request(member, "leave").catch(() => {});
    }

    async lobby() {
        const room = this.state.value;
        if (this.seed !== undefined || room?.finished || room?.round?.ended) await this.command("lobby");
        this.seed = undefined;
        this.started = false;
        this.movement = {};
        this.actions = [];
    }

    setMovement(movement: MatchInput) {
        this.movement = movement;
        const mask = Number(!!movement.up) + 2 * Number(!!movement.down) + 4 * Number(!!movement.left) + 8 * Number(!!movement.right);
        if (mask !== this.mask && this.seed !== undefined) this.socket?.send(JSON.stringify({ mask }));
        this.mask = mask;
    }

    action(action: RoundAction) {
        if (this.seed !== undefined) {
            this.socket?.send(JSON.stringify({ mask: this.mask, action }));
            return;
        }
        if (this.actions.length < 16) this.actions.push({ sequence: ++this.sequence, action });
    }

    private clear() {
        if (this.timer !== undefined) clearTimeout(this.timer);
        this.member = undefined;
        const socket = this.socket;
        this.socket = undefined;
        socket?.close();
        this.seed = undefined;
        this.steps = [];
        this.latency.value = null;
        this.state.value = null;
        this.loaded.value = null;
        this.activeRevision = 0;
        this.started = false;
        this.movement = {};
        this.actions = [];
        this.message.value = "";
    }

    private request(member: Member & { origin: string }, action: string, options?: Parameters<typeof fetch>[1]) {
        return api(member.origin, "/" + member.room.code + "/" + action, {
            method: "POST", ...options, headers: { ...options?.headers, "x-beatclash-token": member.token },
        });
    }

    private async command(action: string, options?: Parameters<typeof fetch>[1]) {
        const member = this.member;
        if (!member || this.pending.value) return;
        this.pending.value = true;
        this.message.value = "";
        try { await this.request(member, action, options); }
        catch (error) {
            if (this.member === member) this.message.value = error instanceof Error ? error.message : "Ошибка соединения.";
        } finally { this.pending.value = false; }
    }

    private schedule(delay: number) {
        this.timer = setTimeout(() => void this.poll(), delay);
    }

    private async download(member: Member & { origin: string }, info: NonNullable<RoomState["track"]>) {
        if (info.catalogId) {
            this.loaded.value = catalogTrack(info.catalogId) ?? null;
            if (this.loaded.value) this.activeRevision = info.revision;
            return;
        }
        if (this.busy) return;
        this.busy = true;
        try {
            const source = await this.request(member, "audio", {
                headers: { "x-beatclash-revision": String(info.revision) }, timeout: 90000,
            });
            const current = () => this.member === member && this.state.value?.track?.revision === info.revision;
            if (!current()) return;
            let rhythm: TrackRhythm | undefined;
            try {
                rhythm = await analyzeMp3(source.bytes(), current);
            } catch (error) {
                console.warn("BeatClash: MP3 analysis failed", error);
            }
            if (!current()) return;
            this.loaded.value = { name: info.name, duration: info.duration, source, rhythm };
            this.activeRevision = info.revision;
            this.message.value = "";
        } catch {
            if (this.member === member) this.message.value = "Не удалось загрузить трек. Повторяем загрузку…";
        } finally { this.busy = false; }
    }

    private async poll() {
        const member = this.member;
        if (!member) return;
        const actions = this.actions.slice();
        const sentAt = Date.now();
        try {
            if (this.socket && this.latency.value !== null && sentAt - this.pingAt >= 3000) {
                this.pingAt = sentAt;
                this.socket.send(JSON.stringify({ type: "ping", time: sentAt }));
            }
            const response = await this.request(member, "poll", this.started && this.seed === undefined ? {
                body: JSON.stringify({ movement: this.movement, actions }),
                headers: { "content-type": "application/json" }, timeout: 1600,
            } : { timeout: 2500 });
            if (this.member !== member) return;
            this.actions.splice(0, actions.length);
            this.lastContact = Date.now();
            const room = response.json<RoomState>();
            const old = this.state.value;
            this.state.value = room;
            if (room.track?.revision !== this.activeRevision) {
                this.loaded.value = null;
                if (room.track) void this.download(member, room.track);
            }
            if (room.startsIn === null) {
                if (this.started) {
                    this.started = false;
                    this.seed = undefined;
                    this.steps = [];
                    this.movement = {};
                    this.actions = [];
                    if (!old?.finished && !old?.round?.ended) {
                        this.message.value = "Второй игрок вышел из матча.";
                        this.disconnected();
                    }
                }
            } else if (!room.lockstep && !this.started && !room.round?.ended && this.loaded.value) {
                const remaining = room.startsIn - (Date.now() - sentAt) / 2;
                if (remaining <= 12 || room.round) {
                    this.started = true;
                    this.begin(this.loaded.value, this);
                } else {
                    this.schedule(Math.min(120, remaining));
                    return;
                }
            }
        } catch (error) {
            if (this.member !== member) return;
            if ((error instanceof RequestError && [403, 404].includes(error.status)) || Date.now() - this.lastContact > 45000) {
                this.clear();
                this.message.value = error instanceof RequestError ? error.message : "Связь с комнатой потеряна.";
                this.disconnected();
                return;
            }
        }
        if (this.member === member) this.schedule(this.seed !== undefined ? 1000 :
            this.started && !this.state.value?.round?.ended ? 28 : 350);
    }
}
