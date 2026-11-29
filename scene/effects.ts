import type { BattleEngine } from "../game/match";
import type { MatchEvent } from "../game/types";
import { ARENA_SIZE } from "../game/world";
import { worldY } from "./layout";
import type { CameraOffset } from "./music-shake";

const { width: WIDTH, height: HEIGHT } = ARENA_SIZE;
const CAMERA_SHAKE_GAIN = 2 / 3;
const FACING_ANGLE = { right: 0, up: 90, left: 180, down: -90 };

interface Burst {
    duration: number;
    size: number;
    sparks: number;
    lift?: number;
    shake?: number;
    flash?: number;
    color?: string;
}

const BURSTS: Record<string, Burst> = {
    giftLand:     { duration: 0.40, size: 118, sparks: 8 },
    pickup:       { duration: 0.50, size: 134, sparks: 10, lift: 24 },
    stun:         { duration: 0.44, size: 150, sparks: 12, lift: 33, shake: 10 },
    air:          { duration: 0.65, size: 260, sparks: 18, lift: 32, shake: 17, flash: 0.17, color: "#e293ff" },
    shield:       { duration: 0.52, size: 150, sparks: 10, lift: 38 },
    block:        { duration: 0.44, size: 144, sparks: 12, lift: 40, shake: 6 },
    goose:        { duration: 0.46, size: 136, sparks: 10, lift: 37 },
    gooseBreach:  { duration: 0.65, size: 236, sparks: 18, shake: 14, flash: 0.14, color: "#ffac62" },
    gooseImpact:  { duration: 0.76, size: 370, sparks: 24, shake: 20, flash: 0.20, color: "#d9ff72" },
    tomatoImpact: { duration: 0.46, size: 136, sparks: 12, shake: 5 },
    bottleImpact: { duration: 0.46, size: 136, sparks: 14, shake: 5 },
};

function outlineTexture(sweep: boolean) {
    const canvas = new Canvas(128, 128, { pixelRatio: 2 });
    canvas.lineCap = "round";
    canvas.beginPath().arc(64, 64, 47, sweep ? -1.06 : 0, sweep ? 1.06 : 2 * Math.PI);
    canvas.strokeStyle = "#221229dd";
    canvas.lineWidth = sweep ? 17 : 13;
    canvas.stroke();
    canvas.strokeStyle = "#ffffff55";
    canvas.lineWidth = sweep ? 13 : 9;
    canvas.stroke();
    canvas.strokeStyle = "#ffffff";
    canvas.lineWidth = sweep ? 7 : 5;
    canvas.stroke();
    return canvas.texture();
}

function glowTexture() {
    const canvas = new Canvas(128, 128);
    const gradient = canvas.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.36, "#ffffffb0");
    gradient.addColorStop(1, "#ffffff00");
    canvas.fillStyle = gradient;
    canvas.fillRect(0, 0, 128, 128);
    return canvas.texture();
}

function beamTexture() {
    const canvas = new Canvas(128, 128);
    const gradient = canvas.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, "#ffffffbd");
    gradient.addColorStop(0.55, "#ffffff52");
    gradient.addColorStop(1, "#ffffff00");
    canvas.fillStyle = gradient;
    canvas.beginPath().moveTo(58, 0).lineTo(70, 0).lineTo(127, 128).lineTo(1, 128).closePath().fill();
    return canvas.texture();
}

function sparkTexture() {
    const canvas = new Canvas(32, 16);
    canvas.beginPath().moveTo(1, 8).lineTo(17, 1).lineTo(31, 8).lineTo(17, 15).closePath();
    canvas.strokeStyle = "#2e1539";
    canvas.lineWidth = 2;
    canvas.fillStyle = "#ffffff";
    canvas.fill().stroke();
    return canvas.texture();
}

export class ArenaEffects {
    private readonly texture = {
        ring: outlineTexture(false), slash: outlineTexture(true), glow: glowTexture(),
        spark: sparkTexture(),
    };
    private readonly layer = { ring: 5, slash: 6, glow: 5, spark: 6 };
    private readonly pool: Record<keyof ArenaEffects["texture"], Sprite[]> = { ring: [], slash: [], glow: [], spark: [] };
    private readonly used = { ring: 0, slash: 0, glow: 0, spark: 0 };
    private readonly filter = Material2D.sprite({ filter: "linear" });
    private readonly lamps: Sprite[];
    private readonly flash: Sprite;
    private zoom = 1;
    private cameraY = HEIGHT / 2;
    private shakeScale = 1;
    private shaking = false;

    constructor(private readonly scene: Scene2D) {
        const beam = beamTexture();
        this.lamps = [428, 550].map((x, index) => {
            const light = new Sprite({
                texture: beam, anchor: [0.5, 0], position: [x, worldY(51)], size: [280, 440],
                color: index === 0 ? "#69a6ff" : "#f16bff", renderPriority: 1,
                material: Material2D.additive({ filter: "linear" }),
            });
            scene.add(light);
            return light;
        });
        this.flash = new Sprite({
            position: [WIDTH / 2, HEIGHT / 2], size: [WIDTH, HEIGHT], renderPriority: 5, opacity: 0,
        });
        this.flash.z = -1;
        scene.add(this.flash);
    }

    fit(zoom: number, header: number, shortSide: number) {
        this.zoom = zoom;
        this.cameraY = HEIGHT / 2 + header / (2 * zoom);
        this.shakeScale = Math.max(0.7, Math.min(1, shortSide / 520));
        this.resetCamera();
    }

    resetCamera() {
        this.shaking = false;
        this.scene.camera.zoom = this.zoom;
        this.scene.camera.position = [WIDTH / 2, this.cameraY];
    }

    draw(match: BattleEngine, music?: CameraOffset, cameraActive = true) {
        const keys = Object.keys(this.used) as (keyof ArenaEffects["texture"])[];
        for (const kind of keys) this.used[kind] = 0;
        this.lamps.forEach((lamp, index) => {
            const phase = match.elapsed * (1.48 + index * 0.28) + index * 2.3;
            lamp.rotation = Math.sin(phase) * 32;
            lamp.opacity = 0.50 + 0.24 * Math.sin(phase * 0.85);
        });

        let kick = 0;
        let kickAge = 0;
        let side = 1;
        let tint = "#fff";
        let flash = 0;
        for (const event of match.events) {
            const burst = BURSTS[event.type];
            if (!burst) continue;
            const age = event.total - event.ttl;
            const t = age / burst.duration;
            if (t >= 1) continue;
            const color = burst.color ?? event.color;
            this.drawBurst(event, burst, t, color);
            const amplitude = (burst.shake ?? 0) * Math.max(0, 1 - age / 0.42) ** 1.3;
            if (amplitude > kick) {
                kick = amplitude;
                kickAge = age;
                side = event.x < WIDTH / 2 ? 1 : -1;
            }
            const flare = (burst.flash ?? 0) * Math.max(0, 1 - age / 0.20) ** 1.5;
            if (flare > flash) {
                flash = flare;
                tint = color;
            }
        }
        this.drawSwings(match);
        for (const kind of keys) {
            for (let i = this.used[kind]; i < this.pool[kind].length; i++) this.pool[kind][i].visible = false;
        }
        this.flash.visible = flash > 0;
        if (flash > 0) {
            this.flash.color = tint;
            this.flash.opacity = flash;
        }
        if (cameraActive) this.moveCamera(kick, kickAge, side, music);
    }

    private drawBurst(event: MatchEvent, burst: Burst, t: number, color: string) {
        const { x, y } = event;
        const origin = worldY(y - (burst.lift ?? 0));
        const expansion = 1 - (1 - t) ** 2;
        const radius = burst.size * (0.34 + expansion * 0.90);
        const round = event.type === "gooseBreach" || event.type === "block" || event.type === "shield";
        const ratio = round ? 0.86 : 0.55;
        const fade = 1 - t;
        this.paint("ring", x, origin, radius, radius * ratio, color, fade ** 0.8);
        this.paint("glow", x, origin, radius * 0.96, radius * (ratio + 0.20), color, 0.78 * fade ** 2);
        if (burst.size >= 200 && t >= 0.12) {
            this.paint("ring", x, origin, radius * 0.74, radius * ratio * 0.74, "#fff2d6", 0.83 * fade);
        }
        for (let i = 0; i < burst.sparks; i++) {
            const angle = Math.PI * 2 * i / burst.sparks + 0.5;
            const reach = burst.size * (0.11 + expansion * (0.27 + (i % 4) * 0.065));
            const sx = x + Math.cos(angle) * reach;
            const sy = origin + Math.sin(angle) * reach * ratio + t * 11;
            const core = (i % 3 === 0 ? 10 : 6) * (1 - t * 0.58);
            this.paint("spark", sx, sy, core * 2.5, core, i % 3 === 0 ? "#fff4e4" : color, fade, angle * 180 / Math.PI);
        }
    }

    private drawSwings({ player, bot }: BattleEngine) {
        for (const dancer of [player, bot]) {
            const hammer = dancer.attackType === "hammer";
            if (dancer.attack <= 0 || (!hammer && dancer.attackType !== "punch")) continue;
            const duration = hammer ? 0.45 : 0.24;
            const t = 1 - dancer.attack / duration;
            if (t >= 0.85) continue;
            const angle = FACING_ANGLE[dancer.facing] + (t - 0.38) * (hammer ? 85 : 43);
            const size = (hammer ? 180 : 133) * (0.72 + t * 0.40);
            this.paint("slash", dancer.x, worldY(dancer.y - 39), size, size,
                hammer ? "#ef95ff" : "#ffe49c", (1 - t / 0.85) ** 0.7, angle);
        }
    }

    private moveCamera(kick: number, age: number, side: number, music?: CameraOffset) {
        if (kick <= 0 && !music) {
            if (this.shaking) this.resetCamera();
            return;
        }
        this.shaking = true;
        const force = kick * this.shakeScale;
        const zoom = this.zoom * (1 + force * 0.0018);
        // Hold the first recoil across several frames before the camera rebounds.
        const rebound = Math.max(0, age - 0.045);
        const x = side * force * Math.cos(rebound * 57);
        const y = force * 0.38 * Math.cos(rebound * 73 + 0.72);
        this.scene.camera.zoom = this.zoom + (zoom - this.zoom) * CAMERA_SHAKE_GAIN;
        // Musical recoil is expressed in arena units, like the reference canvas.
        this.scene.camera.position = [
            WIDTH / 2 + (x / zoom - (music?.x ?? 0)) * CAMERA_SHAKE_GAIN,
            this.cameraY + (y / zoom + (music?.y ?? 0)) * CAMERA_SHAKE_GAIN,
        ];
    }

    private paint(kind: keyof ArenaEffects["texture"], x: number, y: number, w: number, h: number,
        color: string, opacity: number, rotation = 0) {
        const index = this.used[kind]++;
        let sprite = this.pool[kind][index];
        if (!sprite) {
            sprite = new Sprite({ texture: this.texture[kind], anchor: [0.5, 0.5], renderPriority: this.layer[kind], material: this.filter });
            this.pool[kind][index] = sprite;
            this.scene.add(sprite);
        }
        sprite.visible = true;
        sprite.position = [x, y];
        sprite.size = [w, h];
        sprite.color = color;
        sprite.opacity = opacity;
        sprite.rotation = rotation;
    }
}
