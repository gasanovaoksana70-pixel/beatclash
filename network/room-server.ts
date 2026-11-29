import { BattleEngine } from "../game/match";
import type { MatchInput } from "../game/types";
import type { RoomState, RoundAction, WireMessage } from "./protocol";

export type Member = { token: string; room: RoomState; socketUrl?: string };
export type TrackInfo = NonNullable<RoomState["track"]>;
type RoundInput = {
    movement?: MatchInput;
    actions?: { sequence: number; action: RoundAction }[];
};
type Player = { token: string; seen: number; ready: boolean; inLobby: boolean; movement: MatchInput; sequence: number;
    send?: (message: WireMessage) => void; mask: number; actions: RoundAction[] };

export class RoomError extends Error {
    constructor(readonly status: number, message: string) { super(message); }
}

export class RoomServer {
    private guest?: Player;
    private readonly host: Player;
    private startsAt: number | null = null;
    private engine: BattleEngine | null = null;
    private lastTick = 0;
    private track: TrackInfo | null = null;
    private lockstep = false;
    private frame = -1;
    private finished = false;

    constructor(readonly code: string, token: string, private readonly now: () => number = Date.now) {
        this.host = this.makePlayer(token);
    }

    private makePlayer(token: string): Player {
        return { token, seen: this.now(), ready: false, inLobby: true, movement: {}, sequence: 0, mask: 0, actions: [] };
    }

    member(): Member {
        return { token: this.host.token, room: this.snapshot() };
    }

    join(token: string): Member {
        if (this.guest) throw new RoomError(409, "В комнате уже два игрока.");
        this.guest = this.makePlayer(token);
        return { token, room: this.snapshot() };
    }

    // Android pauses the game while the system file picker is on screen.
    private memberTimeout() { return this.startsAt === null ? 180000 : 15000; }
    expired() { return this.now() - this.host.seen > this.memberTimeout(); }

    private player(token: string | undefined) {
        if (token === this.host.token) return this.host;
        if (this.guest && token === this.guest.token) return this.guest;
        throw new RoomError(403, "Ты больше не в этой комнате.");
    }

    authorizeTrack(token: string | undefined) {
        if (this.player(token) !== this.host) throw new RoomError(403, "Трек выбирает хост.");
        if (this.startsAt !== null) throw new RoomError(409, "Раунд уже начался.");
    }

    attach(token: string, send: (message: WireMessage) => void) {
        const player = this.player(token);
        if (player.send || this.startsAt !== null) throw new RoomError(409, "Соединение уже открыто.");
        player.send = send;
        return {
            input: (mask: number, action?: RoundAction) => {
                if (this.player(token) !== player || !this.lockstep || this.finished) return;
                player.seen = this.now();
                player.mask = Number.isInteger(mask) ? mask & 15 : 0;
                if (player.actions.length < 16 && (action === "mix" || action === 0 || action === 1)) player.actions.push(action);
            },
            close: () => {
                if (player.send !== send) return;
                player.send = undefined;
                if (this.lockstep && (player === this.host || player === this.guest)) this.resetRound();
            },
        };
    }

    chooseTrack(token: string | undefined, name: string, duration: number, catalogId?: string): TrackInfo {
        this.authorizeTrack(token);
        if (!Number.isFinite(duration) || duration <= 0) throw new RoomError(400, "Не удалось прочитать MP3.");
        this.track = { name: name.slice(0, 180), duration: Math.min(75, duration), revision: (this.track?.revision ?? 0) + 1, catalogId };
        this.resetRound();
        return this.track;
    }

    authorizeAudio(token: string | undefined, revision: number) {
        this.player(token);
        if (this.track?.revision !== revision) throw new RoomError(409, "Хост выбрал другой трек.");
        return this.track?.catalogId;
    }

    leave(token: string | undefined) {
        if (this.player(token) === this.host) return true;
        this.guest = undefined;
        this.resetRound();
        return false;
    }

    command(token: string | undefined, action: string, revision: number, input?: RoundInput): RoomState {
        const player = this.player(token);
        player.seen = this.now();
        switch (action) {
            case "kick":
                if (player !== this.host) throw new RoomError(403, "Удалить игрока может только хост.");
                if (this.startsAt !== null && !((this.finished || this.engine?.ended) && this.host.inLobby)) {
                    throw new RoomError(409, "Раунд уже начался.");
                }
                this.guest = undefined;
                this.resetRound();
                break;
            case "ready":
                if (!this.track || this.startsAt !== null) throw new RoomError(409, "Дождись загрузки трека.");
                if (revision !== this.track.revision) throw new RoomError(409, "Хост выбрал другой трек.");
                player.ready = !player.ready;
                if (player === this.host && !player.ready && this.guest) this.guest.ready = false;
                if (this.host.ready && this.guest?.ready) {
                    this.host.inLobby = false;
                    this.guest.inLobby = false;
                    this.startsAt = this.now() + 2500;
                    this.lockstep = Boolean(this.host.send && this.guest.send);
                }
                break;
            case "lobby":
                if (this.finished || this.engine?.ended) {
                    player.inLobby = true;
                    if (this.host.inLobby && this.guest?.inLobby) this.resetRound();
                }
                break;
            case "poll":
                if (input && this.engine && !this.engine.ended) {
                    const movement = input.movement;
                    player.movement = {
                        up: movement?.up === true, down: movement?.down === true,
                        left: movement?.left === true, right: movement?.right === true,
                    };
                    const actor = player === this.host ? this.engine.player : this.engine.bot;
                    if (Array.isArray(input.actions)) {
                        for (const entry of input.actions.slice(0, 16)) {
                            if (!entry || !Number.isSafeInteger(entry.sequence) || entry.sequence <= player.sequence) continue;
                            player.sequence = entry.sequence;
                            if (entry.action === "mix") this.engine.mixAction(actor);
                            else if (entry.action === 0 || entry.action === 1) this.engine.useSlot(entry.action, actor);
                        }
                    }
                }
                break;
            default:
                throw new RoomError(404, "Команда не найдена.");
        }
        return this.snapshot();
    }

    tick() {
        const now = this.now();
        const guest = this.guest;
        if (guest && now - guest.seen > this.memberTimeout()) {
            this.guest = undefined;
            this.resetRound();
            return;
        }
        if (!guest || !this.track || this.startsAt === null || now < this.startsAt || this.engine?.ended) return;
        if (this.lockstep) {
            if (this.finished) return;
            const send = (message: WireMessage) => { this.host.send?.(message); guest.send?.(message); };
            if (this.frame < 0) {
                this.frame = 0;
                send({ type: "start", seed: Math.floor(Math.random() * 0x100000000) });
            }
            const last = Math.ceil(this.track.duration * 60);
            const frame = Math.min(last, Math.floor((now - this.startsAt) * 0.06));
            if (frame > this.frame) {
                send({ type: "step", frame, masks: [this.host.mask, guest.mask],
                    actions: [this.host.actions.splice(0), guest.actions.splice(0)] });
                this.frame = frame;
                this.finished = frame === last;
            }
            return;
        }
        if (!this.engine) {
            this.engine = new BattleEngine();
            this.engine.start(this.track.duration);
            this.lastTick = this.startsAt;
        }
        const movement = (player: Player) => now - player.seen < 350 ? player.movement : {};
        this.engine.update(Math.min(0.1, (now - this.lastTick) / 1000), movement(this.host), movement(guest));
        this.lastTick = now;
    }

    private resetRound() {
        if (this.lockstep) {
            this.host.send?.({ type: "stop" });
            this.guest?.send?.({ type: "stop" });
        }
        this.frame = -1;
        this.finished = this.lockstep = false;
        const reset = (player: Player) => {
            player.mask = 0;
            player.actions.length = 0;
            player.ready = false;
            player.inLobby = true;
            player.movement = {};
        };
        reset(this.host);
        if (this.guest) reset(this.guest);
        this.startsAt = null;
        this.engine = null;
    }

    private snapshot(): RoomState {
        const engine = this.engine;
        return {
            code: this.code, guest: Boolean(this.guest), hostReady: this.host.ready, guestReady: this.guest?.ready ?? false,
            track: this.track, startsIn: this.startsAt === null ? null : Math.max(0, this.startsAt - this.now()),
            lockstep: this.lockstep, finished: this.finished || !!engine?.ended,
            round: engine && {
                player: engine.player, bot: engine.bot, elapsed: engine.elapsed, duration: engine.duration, ended: engine.ended,
                hazards: engine.hazards, throws: engine.throws, pickups: engine.pickups, events: engine.events,
                wallBreak: engine.wallBreak, wallHoles: engine.wallHoles, goosePasses: engine.goosePasses,
            },
        };
    }
}
