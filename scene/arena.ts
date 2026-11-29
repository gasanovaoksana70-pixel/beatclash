import { mixMultiplier } from "../game/mix";
import type { BattleEngine } from "../game/match";
import type { Dancer, MatchEvent } from "../game/types";
import { ARENA_DECKS, ARENA_EMERGE_TIME, ARENA_GOOSE_WALL_Y, ARENA_HOLE_LIFETIME, ARENA_SIZE, GIFT_SPOTS, arenaClamp } from "../game/world";
import { ArenaEffects } from "./effects";
import type { CameraOffset } from "./music-shake";
import { ACTOR_CELL, AUDIENCE_IMAGES, CROWD_ROWS, FIGHTER_IMAGES, FIGHTER_TAGS, STAGE_IMAGE, STAGE_STRIPS, audienceSize, worldY } from "./layout";

const { width: WIDTH, height: HEIGHT } = ARENA_SIZE;
const FACING_ROW = { down: 0, up: 1, left: 2, right: 3 };
const ITEM_ROW = { punch: 0, cross: 1, hammer: 2, gooseItem: 3, tomato: 4, bottle: 5, goose: 6, dropping: 7 };
const TEAM_COLOR = { player: "#66f1d8", bot: "#ff89b5" };
const GIFT_COLOR = "#ffdb75";

export type ArenaArt = Awaited<ReturnType<typeof loadArenaArt>>;

export async function loadArenaArt() {
    const [stage, player, bot, crowd, items, effects, cracking, opening, tagPlayer, tagBot, zoneIdle, zoneActive, letters] = await Promise.all([
        Texture2D.load(STAGE_IMAGE),
        Texture2D.load(FIGHTER_IMAGES.player),
        Texture2D.load(FIGHTER_IMAGES.bot),
        Promise.all(AUDIENCE_IMAGES.map((image) => Texture2D.load(image))),
        Texture2D.load(asset("../assets/arena/items.png")),
        Texture2D.load(asset("../assets/arena/effects.png")),
        Texture2D.load(asset("../assets/arena/wall-cracking.png")),
        Texture2D.load(asset("../assets/arena/wall-open.png")),
        Texture2D.load(FIGHTER_TAGS.player),
        Texture2D.load(FIGHTER_TAGS.bot),
        Texture2D.load(asset("../assets/arena/zone-idle.png")),
        Texture2D.load(asset("../assets/arena/zone-active.png")),
        Font2D.load(asset("../assets/arena/DejaVuSans-Bold.ttf")),
    ]);
    return { stage, player, bot, crowd, items, effects, cracking, opening, tagPlayer, tagBot, zoneIdle, zoneActive, letters };
}

interface FighterView {
    actor: Sprite;
    ring: Sprite;
    shield: Sprite;
    tool: Sprite;
    label: Sprite;
    mix: Text2D;
}

export class ArenaView {
    private readonly players: FighterView[];
    private readonly zones: Sprite[];
    private readonly lights: Sprite[];
    private readonly audience: Sprite[];
    private readonly breaches: Sprite[] = [];
    private readonly floorLights: Sprite[];
    private readonly deckLights: Sprite[];
    private readonly effects: ArenaEffects;
    private readonly lightMaterial = Material2D.additive({ filter: "linear" });
    private readonly flying: Sprite[] = [];
    private readonly pickups: Sprite[] = [];
    private readonly giftWarnings: Sprite[] = [];
    private readonly warnings: Sprite[] = [];
    private readonly debris: Sprite[] = [];
    private readonly discarded: Sprite[] = [];
    private readonly captions: Text2D[] = [];

    constructor(private readonly scene: Scene2D, private readonly art: ArenaArt, match: BattleEngine) {
        STAGE_STRIPS.forEach(({ sourceY, sourceHeight, y, height }) => {
            scene.add(new Sprite({
                texture: art.stage, anchor: [0, 0], size: [WIDTH, height], position: [0, worldY(y)], renderPriority: 0,
            }).setFramePx(0, sourceY, WIDTH, sourceHeight));
        });
        this.lights = [430, 550].map((x) => {
            const sprite = this.effect(1, 230, 92, "#83d7ff", 1, this.lightMaterial);
            sprite.position = [x, worldY(47)];
            return sprite;
        });
        this.floorLights = Array.from({ length: 12 }, (_, index) => {
            const light = this.effect(1, 148, 69, index % 2 ? "#6879ff" : "#56e6d1", 1, this.lightMaterial);
            light.position = [138 + index % 6 * 137, worldY(index < 6 ? 322 : 436)];
            return light;
        });
        GIFT_SPOTS.forEach(({ x, y }) => {
            const cell = Path2D.roundRect([65, 33], 7, {
                position: [x, worldY(y)], renderPriority: 2,
                stroke: { width: 1.5, units: "px", color: "#ffdb75b0", outline: { width: 1, color: "#36253599" } },
                fill: "#75533837",
            });
            scene.add(cell);
        });
        this.deckLights = ARENA_DECKS.map(({ x, y }) => {
            const sprite = this.effect(1, 180, 86, "#ffffff", 2, this.lightMaterial);
            sprite.position = [x, worldY(y)];
            return sprite;
        });
        this.zones = ARENA_DECKS.map(({ x, y }) => {
            const zone = new Sprite({
                texture: art.zoneIdle, anchor: [0.5, 0.5], size: [168, 66],
                position: [x, worldY(y)], renderPriority: 2,
            });
            scene.add(zone);
            return zone;
        });
        this.audience = match.crowd.map((_, index) => {
            const size = audienceSize(index);
            const sprite = new Sprite({ texture: art.crowd[index % art.crowd.length], anchor: [0.5, 1], size: [size, size], renderPriority: 5 });
            scene.add(sprite);
            return sprite;
        });
        this.players = [
            this.createFighter(art.player, art.tagPlayer, "#5df3d6"),
            this.createFighter(art.bot, art.tagBot, "#ff7ab5"),
        ];
        this.effects = new ArenaEffects(scene);
        this.fit();
        this.draw(match);
    }

    fit() {
        const width = device.width || WIDTH;
        const height = device.height || HEIGHT;
        const header = height >= width ? 58 : 43;
        const zoom = Math.min(width / WIDTH, Math.max(140, height - header) / HEIGHT);
        this.effects.fit(zoom, header, Math.min(width, height));
    }

    showFighterTags(visible: boolean) {
        for (const fighter of this.players) fighter.label.visible = visible;
    }

    resetCamera() {
        this.effects.resetCamera();
    }

    draw(match: BattleEngine, music?: CameraOffset, cameraActive = true) {
        const pulse = 0.5 + 0.5 * Math.sin(match.elapsed * 2.1);
        this.drawLights(match);
        this.zones.forEach((zone, index) => {
            const deck = ARENA_DECKS[index];
            const active = [match.player, match.bot].some((actor) => actor.inZone && Math.abs(actor.x - deck.x) <= 78);
            const texture = active ? this.art.zoneActive : this.art.zoneIdle;
            if (zone.texture !== texture) zone.texture = texture;
            const frame = Math.floor(match.elapsed * 64 / 14) % 8;
            zone.setFramePx(frame * 168, 0, 168, 66);
        });
        this.drawFighter(this.players[0], match.player, match);
        this.drawFighter(this.players[1], match.bot, match);
        this.players[0].actor.z = match.player.y / HEIGHT;
        this.players[1].actor.z = match.bot.y / HEIGHT;
        match.crowd.forEach((person, index) => {
            const sprite = this.audience[index];
            const throwing = match.throws.some((flight) => flight.source === "crowd" && flight.fromX === person.x && flight.total - flight.time < 0.4);
            const frame = Math.floor(match.elapsed * 4 + index) % 4;
            const row = throwing ? 5 : CROWD_ROWS[index % CROWD_ROWS.length];
            sprite.setFramePx(frame * ACTOR_CELL, row * ACTOR_CELL, ACTOR_CELL, ACTOR_CELL);
            sprite.position = [person.x, worldY(person.y - pulse * (2 + index % 3))];
            sprite.z = person.y / HEIGHT;
        });

        this.renderPool(this.breaches, match.wallHoles, () => {
            const sprite = new Sprite({ texture: this.art.cracking, anchor: [0.5, 0.5], renderPriority: 2 });
            this.scene.add(sprite);
            return sprite;
        }, (sprite, hole) => {
            sprite.position = [hole.x, worldY(hole.y)];
            const texture = hole.phase === "open" ? this.art.opening : this.art.cracking;
            if (sprite.texture !== texture) sprite.texture = texture;
            const expiresAt = hole.expiresAt ?? hole.createdAt + ARENA_HOLE_LIFETIME;
            const closure = arenaClamp((expiresAt - match.elapsed) / 1.6, 0, 1);
            const fade = closure * closure * (3 - 2 * closure);
            sprite.opacity = hole.phase === "open" ? fade : 0.55 + Math.min(0.45, hole.age);
            sprite.size = [156 * (0.82 + 0.18 * fade), 132 * (0.82 + 0.18 * fade)];
        });

        this.renderPool(this.flying, match.throws, () => this.item(6), (sprite, flight) => {
            const y = flight.y - flight.height;
            if (flight.kind === "goose") {
                const age = flight.total - flight.time;
                const emerged = arenaClamp(age / ARENA_EMERGE_TIME, 0, 1);
                const depth = arenaClamp((y - ARENA_GOOSE_WALL_Y) / (HEIGHT - ARENA_GOOSE_WALL_Y), 0, 1);
                const size = 50 + 28 * emerged + 52 * depth;
                this.placeItem(sprite, "goose", flight.x, y, size, Math.floor(age * 12));
                sprite.rotation = 0;
            } else {
                this.placeItem(sprite, flight.kind, flight.x, y, 42, Math.floor(match.elapsed * 10));
                sprite.rotation = (1 - flight.time / flight.total) * 90;
            }
        });
        this.renderPool(this.pickups, match.pickups, () => this.item(3), (sprite, pickup) => {
            const kind = pickup.kind === "goose" ? "gooseItem" : pickup.kind;
            this.placeItem(sprite, kind, pickup.x, pickup.y - 13 - Math.sin(match.elapsed * 6) * 4, 35, Math.floor(match.elapsed * 8));
            sprite.opacity = pickup.time < 2 ? 0.45 + pulse * 0.55 : 1;
        });
        this.renderPool(this.giftWarnings, match.throws.filter((flight) => flight.item), () => this.effect(0, 1, 1, GIFT_COLOR, 3), (sprite, flight) => {
            const progress = 1 - flight.time / flight.total;
            sprite.position = [flight.toX, worldY(flight.toY)];
            sprite.size = [103 - 49 * progress, 56 - 27 * progress];
            sprite.opacity = 0.6 + 0.38 * progress;
        });
        this.renderPool(this.warnings, match.hazards, () => this.effect(0, 1, 1, "#f47d9d", 3), (sprite, hazard) => {
            sprite.position = [hazard.x, worldY(hazard.y)];
            sprite.size = [hazard.radius * 2, hazard.radius * 1.24];
            sprite.color = hazard.kind === "goose" ? "#e8f4cd" : "#ff6d94";
            sprite.opacity = (0.24 + (1 - hazard.time / hazard.total) * 0.66) * (0.64 + 0.36 * pulse);
        });
        this.drawFragments(match);
        this.renderPool(this.discarded, match.events.filter(e => e.type === "discard" && !!e.item), () => this.item(5), (sprite, e) => {
            const t = Math.max(0, Math.min(1, (e.total - e.ttl - 0.22) / 1.15));
            sprite.visible = t > 0;
            const destX = e.x < WIDTH / 2 ? WIDTH * 0.85 : WIDTH * 0.15;
            const x = e.x + (destX - e.x) * t;
            const y = e.y - 42 + (HEIGHT - 32 - e.y + 42) * t - Math.sin(Math.PI * t) * 160;
            this.placeItem(sprite, e.item === "goose" ? "gooseItem" : e.item!, x, y, 42 - 24 * t, 0);
            sprite.rotation = t * (destX > e.x ? 540 : -540);
            sprite.opacity = Math.min(1, (1 - t) * 7);
        });
        this.effects.draw(match, music, cameraActive);
        this.renderPool(this.captions, match.events.filter(({ text }) => text.length > 0), () => this.caption(20, 7), (label, event) => {
            this.drawEvent(label, event);
        });
    }

    private drawFragments(match: BattleEngine) {
        const bursts = match.events.filter(e => e.type === "gooseBreach");
        const count = bursts.length * 18;
        for (let index = 0; index < count; index++) {
            const i = index % 18;
            const burst = bursts[Math.floor(index / 18)];
            let sprite = this.debris[index];
            if (!sprite) {
                sprite = new Sprite({ texture: this.art.stage, anchor: [0.5, 0.5], renderPriority: 6 });
                this.debris.push(sprite);
                this.scene.add(sprite);
            }
            const t = 1 - burst.ttl / burst.total;
            const dx = i % 6 - 2.5, dy = Math.floor(i / 6) - 1;
            const w = 11 + i % 4 * 4, h = 9 + i % 3 * 3;
            sprite.setFramePx(Math.round(burst.x + dx * 15), Math.round(burst.y + dy * 17), w, h);
            sprite.visible = true;
            sprite.position = [burst.x + dx * (13 + 96 * t), worldY(burst.y + dy * (14 + 54 * t) - (65 + i % 5 * 19) * t + 175 * t * t)];
            sprite.rotation = (i % 2 ? 1 : -1) * (120 + i * 9) * t;
            sprite.size = [w * (1.35 - t * 0.4), h * (1.35 - t * 0.4)];
            sprite.opacity = Math.min(1, (1 - t) * 4);
        }
        for (let i = count; i < this.debris.length; i++) this.debris[i].visible = false;
    }

    private drawLights(match: BattleEngine) {
        this.lights.forEach((light, index) => {
            light.opacity = 0.24 + 0.19 * Math.sin(match.elapsed * (1.55 + index * 0.39) + index * 1.7);
        });
        this.floorLights.forEach((light, index) => {
            const wave = 0.5 + 0.5 * Math.sin(match.elapsed * 2.3 - index % 6 * 0.93 + Math.floor(index / 6) * 1.55);
            light.opacity = 0.04 + 0.22 * wave ** 2;
        });
        const dancers = [match.player, match.bot];
        this.deckLights.forEach((light, index) => {
            const deck = ARENA_DECKS[index];
            const mixer = dancers.find((actor) => actor.mix && Math.abs(actor.x - deck.x) <= 78);
            light.visible = Boolean(mixer?.mix);
            if (!mixer?.mix) return;
            const tier = mixMultiplier(mixer.mix.streak);
            light.color = TEAM_COLOR[mixer.id];
            light.opacity = 0.12 + tier * 0.065;
        });

    }

    private createFighter(texture: Texture2D, tag: Texture2D, color: string): FighterView {
        const actor = new Sprite({ texture, anchor: [0.5, 1], size: [ACTOR_CELL, ACTOR_CELL], renderPriority: 4 });
        const ring = this.effect(0, 58, 17, color, 3);
        const shield = this.effect(0, 82, 106, "#ffe188", 5);
        const tool = this.item(5);
        const label = new Sprite({ texture: tag, anchor: [0.5, 0.5], size: [102, 27], renderPriority: 6 });
        this.scene.add(actor, label);
        const mix = this.caption(19, 6);
        mix.color = color;
        return { actor, ring, shield, tool, label, mix };
    }

    private drawFighter(view: FighterView, actor: Dancer, match: BattleEngine) {
        const time = match.elapsed;
        const lift = actor.air > 0 ? Math.sin((5 - actor.air) * Math.PI / 5) * 101 : 0;
        const frame = Math.floor((time * (actor.moving ? 10 : actor.mix ? 7 : 4)) + Number(actor.id === "bot")) % 4;
        const row = actor.attack > 0 || (!actor.moving && actor.facing === "down" && Math.floor(time) % 2 === 1)
            ? 5 : FACING_ROW[actor.facing];
        const y = actor.y - lift;
        view.actor.setFramePx(frame * ACTOR_CELL, row * ACTOR_CELL, ACTOR_CELL, ACTOR_CELL);
        view.actor.position = [actor.x, worldY(y)];
        view.actor.rotation = lift === 0 ? 0 : Math.sin(time * 4) * 16;
        view.actor.opacity = actor.stun > 0 ? 0.62 + 0.32 * Math.sin(time * 35) : 1;
        view.ring.position = [actor.x, worldY(actor.y)];
        view.shield.position = [actor.x, worldY(y - 43)];
        view.shield.visible = actor.shield > 0;
        view.label.position = [actor.x, worldY(Math.max(22, y - 98))];
        const mixLabel = actor.mix ? "МИКС ×" + mixMultiplier(actor.mix.streak) : "";
        view.mix.visible = Boolean(mixLabel);
        if (view.mix.visible) {
            if (view.mix.text !== mixLabel) view.mix.text = mixLabel;
            const milestone = match.events.find((event) => event.actorId === actor.id && event.type === "mixTier");
            const age = milestone ? milestone.total - milestone.ttl : 1;
            view.mix.scale = 1 + 0.4 * Math.max(0, 1 - age / 0.34) ** 2;
            view.mix.position = [actor.x, worldY(Math.max(13, y - 121))];
        }
        view.tool.visible = actor.attack > 0 && (actor.attackType === "hammer" || actor.attackType === "punch");
        if (view.tool.visible && (actor.attackType === "hammer" || actor.attackType === "punch")) {
            this.placeItem(view.tool, actor.attackType, actor.x + (actor.facing === "left" ? -31 : 31), y - 43, 39, frame);
        }
    }

    private drawEvent(label: Text2D, event: MatchEvent) {
        if (label.text !== event.text) label.text = event.text;
        const damage = event.type === "hit" && event.text.startsWith("−");
        if (damage) {
            const age = event.total - event.ttl;
            const t = age / event.total;
            label.color = age < 0.10 ? "#fff4d9" : "#ff525e";
            label.scale = Math.max(1, 0.55 / this.scene.camera.zoom) * (1.9 + 1.05 * Math.exp(-age * 10));
            label.position = [event.x + (event.actorId === "bot" ? 1 : -1) * 20 * t,
                worldY(Math.max(22, event.y - 108 - 38 * (1 - (1 - t) ** 2)))];
            label.opacity = Math.min(1, (1 - t) * 5);
            return;
        }
        label.opacity = 1;
        label.color = event.color;
        const height = event.type.startsWith("mix") ? 147 : 65;
        const age = event.total - event.ttl;
        const emphasis = event.type === "air" || event.type === "mixHit" || event.type === "pickup" ? 0.65 : 0.26;
        label.scale = Math.max(1, 0.65 / this.scene.camera.zoom) * (1 + emphasis * Math.max(0, 1 - age / 0.26) ** 2);
        label.position = [event.x, worldY(Math.max(20, event.y - height - (1 - event.ttl / event.total) * 31))];
    }

    private caption(fontSize: number, renderPriority: number) {
        const label = new Text2D({ font: this.art.letters, text: "", fontSize, align: "center", renderPriority, outline: { width: 0.13, color: "#180f22" } });
        this.scene.add(label);
        return label;
    }

    private item(renderPriority: number) {
        const sprite = new Sprite({ texture: this.art.items, anchor: [0.5, 0.5], renderPriority });
        this.scene.add(sprite);
        return sprite;
    }

    private placeItem(sprite: Sprite, kind: keyof typeof ITEM_ROW, x: number, y: number, size: number, frame: number) {
        sprite.setFramePx((frame % 8) * 64, ITEM_ROW[kind] * 64, 64, 64);
        sprite.position = [x, worldY(y)];
        sprite.size = [size, size];
    }

    private effect(frame: number, width: number, height: number, color: string, renderPriority: number, material?: Material2D) {
        const sprite = new Sprite({ texture: this.art.effects, size: [width, height], color, anchor: [0.5, 0.5], renderPriority, material });
        sprite.setFramePx(frame * 256, 0, 256, 256);
        this.scene.add(sprite);
        return sprite;
    }

    private renderPool<T extends Node2D, V>(pool: T[], values: readonly V[], create: () => T, update: (node: T, value: V) => void) {
        values.forEach((value, index) => {
            const node = pool[index] ?? (pool[index] = create());
            node.visible = true;
            update(node, value);
        });
        for (let index = values.length; index < pool.length; index++) pool[index].visible = false;
    }
}
