import { RoundAudio } from "../audio/music";
import type { Track } from "../audio/tracks";
import { BattleEngine } from "../game/match";
import { applyInputStep, seededRandom } from "../game/replay";
import { mixMultiplier, mixProgress } from "../game/mix";
import { arenaFree } from "../game/world";
import type { LanRoom } from "../network/client";
import type { MatchEvent } from "../game/types";
import { createHud } from "../ui/hud";
import type { HudState, RoundPhase } from "../ui/hud";
import { ArenaView } from "./arena";
import type { ArenaArt } from "./arena";
import { MatchControls } from "./controls";
import { musicShake } from "./music-shake";

class RoundSystem extends System<"round", Scene2D> {
    tick!: (dt: number) => void;

    protected update(dt: number) {
        this.tick(dt);
    }
}

const initialHud: HudState = { phase: "playing", player: 0, bot: 0, seconds: 0, cooldown: 0, atDeck: false, mix: null, track: "", audioNeedsRetry: false, slots: [null, null] };

export class MatchSession {
    private readonly scene = new Scene2D({ background: "#1b1421", filter: "nearest" });
    private match = new BattleEngine();
    private networkFrame = 0;
    private readonly controls = new MatchControls();
    private readonly movementWidget = this.controls.widget();
    private readonly state = signal<HudState>(initialHud);
    private online?: LanRoom;
    private eventKeys = new WeakMap<MatchEvent, string>();
    private networkEvents = new Set<string>();
    private readonly view: ArenaView;
    private audio?: RoundAudio;
    private track?: Track;
    private handled = new WeakSet<MatchEvent>();
    private roundLength = 0;
    private phase: RoundPhase = "playing";
    private settingsFromPause = false;
    private readonly hud = createHud(() => this.state.value, () => this.muted.value, {
        pause: () => this.pause(),
        settings: () => this.openSettings(),
        resume: () => this.resume(),
        rematch: () => {
            if (this.online) this.leaveView();
            else if (this.track) this.start(this.track);
        },
        menu: () => this.leaveView(),
        useItem: (slot) => this.useItem(slot),
        toggleMute: () => this.toggleMute(),
        mixAction: () => this.mixAction(),
    });

    constructor(art: ArenaArt, private readonly muted: { value: boolean }, private readonly setMuted: (value: boolean) => void,
        private readonly returnToMenu: (room?: LanRoom) => void) {
        this.view = new ArenaView(this.scene, art, this.match);
        this.scene.widgets(this.hud.header, this.movementWidget, this.hud.slots, this.hud.mix, this.hud.dialog);
        this.scene.system(RoundSystem, { tick: (dt) => this.tick(dt) });
        this.scene.onBack(() => this.back());
        this.scene.onOpen(() => {
            this.view.fit();
            app.setKeepAwake(true);
        });
        this.scene.onClose(() => {
            this.controls.reset();
            this.audio?.dispose();
            this.audio = undefined;
            app.setKeepAwake(false);
        });
        device.addEventListener("resize", () => this.view.fit());
        app.addEventListener("pause", () => {
            this.controls.reset();
            if (this.online) this.online.setMovement({});
            else this.pause();
        });
        Input.on("keydown", ({ code, repeat }) => {
            if (repeat || Scene2D.active !== this.scene) return;
            if (code === "Escape") {
                this.back();
            }
            if (code === "KeyQ") this.useItem(0);
            if (code === "KeyE") this.useItem(1);
            if (code === "Space" || code === "KeyF") this.mixAction();
        });
    }

    start(track: Track, prepared?: AudioPlayer, online?: LanRoom) {
        this.online = online;
        this.view.showFighterTags(!online);
        this.networkEvents.clear();
        this.track = track;
        this.audio?.dispose();
        this.controls.reset();
        this.handled = new WeakSet();
        this.roundLength = track.duration;
        this.match = new BattleEngine(online?.seed === undefined ? Math.random : seededRandom(online.seed));
        this.networkFrame = 0;
        this.match.start(track.duration);
        this.audio = new RoundAudio(track, this.muted.value, () => { if (!this.online) this.finish(); }, prepared);
        this.setPhase("playing");
        this.view.draw(this.match);
        this.audio.play();
        if (Scene2D.active !== this.scene) this.scene.open();
    }

    private tick(dt: number) {
        if (!this.audio || !this.track) return;
        if (this.online) {
            this.tickOnline(dt);
            return;
        }
        if (this.phase !== "playing") return;
        const frame = Math.min(0.1, Math.max(0, dt));
        this.audio.monitor(frame);
        const duration = this.audio.duration;
        if (duration !== undefined) this.roundLength = Math.min(this.track.duration, duration);
        this.match.update(frame, this.controls.input());
        this.drawMatch();
        this.playFeedback();
        if (this.match.elapsed >= this.roundLength || this.match.ended) this.finish();
        else this.syncHud();
    }

    private pause() {
        if (this.phase !== "playing" || this.online) return;
        if (!this.audio || Scene2D.active !== this.scene) return;
        this.controls.reset();
        this.audio.pause();
        this.setPhase("paused");
    }

    private resume() {
        if ((this.phase !== "paused" && this.phase !== "settings") || !this.audio) return;
        if (this.phase === "settings" && this.settingsFromPause) {
            this.setPhase("paused");
            return;
        }
        if (!this.online) this.audio.play();
        this.setPhase("playing");
    }

    private openSettings() {
        if (!this.audio || (this.phase !== "playing" && this.phase !== "paused")) return;
        this.settingsFromPause = this.phase === "paused";
        this.controls.reset();
        if (this.online) this.online.setMovement({});
        else if (!this.settingsFromPause) this.audio.pause();
        this.setPhase("settings");
    }

    private back() {
        if (this.phase === "ended") this.leaveView();
        else if (this.phase !== "playing") this.resume();
        else if (this.online) this.openSettings();
        else this.pause();
    }

    private finish() {
        if (this.phase === "ended") return;
        this.audio?.pause();
        this.controls.reset();
        this.setPhase("ended");
        this.audio?.effect("win");
    }

    private useItem(slot: number) {
        if (this.phase !== "playing") return;
        if (this.online) {
            if (slot === 0 || slot === 1) this.online.action(slot);
            return;
        }
        const item = this.match.player.slots[slot];
        if (this.match.useSlot(slot) && item) device.vibrate("light");
        this.syncHud();
    }

    private mixAction() {
        if (this.phase !== "playing") return;
        if (this.online) {
            this.online.action("mix");
            return;
        }
        const result = this.match.mixAction(this.match.player);
        if (result === "hit") device.vibrate("light");
        this.syncHud();
    }

    private toggleMute() {
        if (this.audio?.needsRetry) {
            this.setMuted(false);
            this.audio.setMuted(false);
            if (this.online || this.phase === "playing") this.audio.play();
            if (this.online) this.audio.sync(this.match.elapsed);
        } else {
            this.setMuted(!this.muted.value);
            this.audio?.setMuted(this.muted.value);
        }
        this.syncHud();
    }

    private setPhase(phase: RoundPhase) {
        this.phase = phase;
        if (phase !== "playing") this.view.resetCamera();
        this.syncHud();
        this.hud.showPhase(phase);
        this.movementWidget.style.display = phase === "playing" ? "flex" : "none";
    }

    private syncHud() {
        const previous = this.state.value;
        const guest = this.online?.seat === "guest";
        const player = guest ? this.match.bot : this.match.player;
        const bot = guest ? this.match.player : this.match.bot;
        const { elapsed } = this.match;
        const seconds = this.phase === "ended" ? 0 : Math.max(0, Math.ceil(this.roundLength - elapsed));
        const track = this.track?.name ?? "";
        const audioNeedsRetry = !this.muted.value && Boolean(this.audio?.needsRetry);
        const cooldown = player.cooldownTotal > 0 ? Math.round(100 * player.cooldown / player.cooldownTotal) / 100 : 0;
        const atDeck = this.phase === "playing" && player.inZone && !player.moving && arenaFree(player);
        const run = player.mix;
        const mix = run ? {
            progress: Math.round(100 * mixProgress(run, elapsed)) / 100,
            target: run.target,
            streak: run.streak,
            multiplier: mixMultiplier(run.streak),
        } : null;
        const [left, right] = player.slots;
        if (previous.online === this.online?.seat && previous.phase === this.phase && previous.seconds === seconds && previous.track === track &&
            previous.player === player.score && previous.bot === bot.score && previous.slots[0] === left && previous.slots[1] === right &&
            previous.audioNeedsRetry === audioNeedsRetry && previous.cooldown === cooldown && previous.atDeck === atDeck &&
            previous.mix?.progress === mix?.progress && previous.mix?.streak === mix?.streak && previous.mix?.target === mix?.target) return;
        this.state.value = {
            phase: this.phase, seconds, track, audioNeedsRetry, cooldown, atDeck, mix, online: this.online?.seat,
            player: player.score, bot: bot.score, slots: [left, right],
        };
    }

    private tickOnline(dt: number) {
        const online = this.online;
        if (!online || this.phase === "ended") return;
        online.setMovement(this.phase === "playing" ? this.controls.input() : {});
        if (online.seed !== undefined) {
            for (const step of online.takeSteps()) this.networkFrame = applyInputStep(this.match, this.networkFrame, step);
            this.audio?.monitor(Math.min(dt, 0.1));
            this.audio?.sync(this.match.elapsed);
            this.drawMatch();
            this.playFeedback();
            if (this.match.ended) this.finish();
            else this.syncHud();
            return;
        }
        const snapshot = online.view()?.round;
        if (!snapshot) return;
        Object.assign(this.match, snapshot);
        this.audio?.monitor(Math.min(dt, 0.1));
        this.audio?.sync(snapshot.elapsed);
        this.drawMatch();
        this.playFeedback();
        if (snapshot.ended) this.finish();
        else this.syncHud();
    }

    networkDisconnected() {
        if (!this.online || Scene2D.active !== this.scene) return;
        this.online = undefined;
        this.scene.close();
    }

    private drawMatch() {
        const playing = this.phase === "playing";
        const time = playing ? this.audio?.shakeTime(this.match.elapsed) : undefined;
        this.view.draw(this.match, musicShake(this.track?.rhythm, time), playing);
    }

    private leaveView() {
        const online = this.online;
        this.online = undefined;
        if (online && this.phase !== "ended") online.leave();
        else if (online) void online.lobby();
        this.scene.close();
        this.returnToMenu(online);
    }

    private playFeedback() {
        const seen = new Set<string>();
        for (const event of this.match.events) {
            if (this.online) {
                let key = this.eventKeys.get(event);
                if (!key) {
                    const startedAt = this.match.elapsed - event.total + event.ttl;
                    key = [event.type, event.actorId, event.text, event.x, event.y, startedAt.toFixed(3)].join("|");
                    this.eventKeys.set(event, key);
                }
                seen.add(key);
                if (this.networkEvents.has(key)) continue;
            } else {
                if (this.handled.has(event)) continue;
                this.handled.add(event);
            }
            if (event.type === "pickup") this.audio?.effect("pickup");
            else if (event.type === "gooseBreach") this.audio?.effect("breach");
            else if (event.type === "hit" || event.type === "stun" || event.type === "air") this.audio?.effect("hit");
            else if (event.type === "shield" || event.type === "block") this.audio?.effect("shield");
        }
        if (this.online) this.networkEvents = seen;
    }
}
