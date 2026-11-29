import type { BattleEngine } from "./match";
import { ARENA_CRACK_TIME, ARENA_DROP_TIME, ARENA_EMERGE_DEPTH, ARENA_EMERGE_TIME, ARENA_GOOSE_HEIGHT, ARENA_GOOSE_OPENING, GIFT_FLIGHT, GIFT_LIFETIME, GIFT_SPOTS, WALK, arenaClamp } from "./world";
import type { Dancer, FlightKind, Hazard, Item, Point } from "./types";

export function nextGift(this: BattleEngine): Item {
    if (!this.itemBag.length) {
        this.itemBag = [
            "cross",
            "goose",
            "hammer"
        ];
        for(let i = this.itemBag.length - 1; i > 0; i--){
            const j = Math.floor(this.rand() * (i + 1));
            [this.itemBag[i], this.itemBag[j]] = [
                this.itemBag[j],
                this.itemBag[i]
            ];
        }
    }
    return this.itemBag.pop()!;
}
export function throwGift(this: BattleEngine) {
    // Start in the middle, then choose between the two cells that did not receive the last gift.
    const previous = this.lastGiftSpot;
    const alternative = Math.floor(this.rand() * (GIFT_SPOTS.length - 1));
    const index = previous < 0 ? 1 : alternative < previous ? alternative : alternative + 1;
    this.lastGiftSpot = index;
    const target = GIFT_SPOTS[index];
    const item = this.nextGift();
    const from = this.crowd[Math.floor(this.rand() * this.crowd.length)];
    this.flight(item === "goose" ? "gooseItem" : item, from, target, GIFT_FLIGHT, "crowd", item);
}
export function throwHazard(this: BattleEngine) {
    const actor = this[this.hazardTarget];
    this.hazardTarget = this.hazardTarget === "player" ? "bot" : "player";
    const kind = this.rand() < 0.56 ? "tomato" : "bottle";
    const target = {
        x: arenaClamp(actor.x + (this.rand() - 0.5) * 22, WALK.left, WALK.right),
        y: arenaClamp(actor.y + (this.rand() - 0.5) * 14, WALK.top, WALK.bottom)
    };
    const time = kind === "tomato" ? 1.06 : 0.91;
    this.hazards.push({
        ...target,
        kind,
        radius: kind === "tomato" ? 37 : 29,
        time,
        total: time,
        owner: null,
        botDodges: this.rand() < 0.58
    });
    const from = this.crowd[Math.floor(this.rand() * this.crowd.length)];
    this.flight(kind, from, target, time, "crowd");
}
export function launchGoose(this: BattleEngine, actor: Dancer, rival: Dancer) {
    let hole = this.wallHoles[0];
    if (!hole) {
        hole = {
            side: "back",
            ...ARENA_GOOSE_OPENING,
            age: 0,
            createdAt: this.elapsed,
            phase: "cracking"
        };
        this.wallHoles.push(hole);
    }
    const from = {
        x: hole.x,
        y: hole.y + ARENA_GOOSE_HEIGHT
    };
    const target = {
        x: rival.x,
        y: rival.y
    };
    const dx = target.x - from.x, dy = target.y - (from.y + ARENA_EMERGE_DEPTH);
    const approach = Math.hypot(dx, dy);
    const exitDX = dx / Math.max(1, approach), exitDY = Math.max(.25, dy / Math.max(1, approach));
    const sideDistance = exitDX === 0 ? Infinity : ((exitDX > 0 ? 1030 : -70) - target.x) / exitDX;
    const exitDistance = Math.min(sideDistance, (640 - target.y) / exitDY);
    const exit = {
        x: target.x + exitDX * exitDistance,
        y: target.y + exitDY * exitDistance
    };
    const launchesAt = Math.max(hole.createdAt + ARENA_CRACK_TIME, this.elapsed);
    const dropsAt = launchesAt + ARENA_EMERGE_TIME + Math.max(.43, approach / 440);
    const exitsAt = dropsAt + Math.hypot(exit.x - target.x, exit.y - target.y) / 440;
    const impactsAt = dropsAt + ARENA_DROP_TIME;
    const id = ++this.nextPassId;
    this.goosePasses.push({
        id,
        owner: actor.id,
        from,
        target,
        exit,
        launchesAt,
        dropsAt,
        exitsAt,
        impactsAt
    });
    this.wallBreak = {
        side: "back",
        x: hole.x,
        y: hole.y,
        ttl: 4,
        total: 4
    };
    const time = impactsAt - this.elapsed;
    this.hazards.push({
        kind: "goose",
        ...target,
        radius: 103,
        time,
        total: time,
        owner: actor.id,
        botDodges: this.rand() < 0.55,
        passId: id,
        impactAt: impactsAt
    });
    this.feedback("goose", "Гусь!", actor, "#ffc6ff");
}
export function advanceGeese(this: BattleEngine) {
    for (const hole of this.wallHoles){
        hole.age = this.elapsed - hole.createdAt;
        if (hole.phase === "cracking" && hole.age + 1e-9 >= ARENA_CRACK_TIME) {
            hole.phase = "open";
            this.events.push({ type: "gooseBreach", text: "", x: hole.x, y: hole.y, ttl: 1.05, total: 1.05, color: "#ffdcad" });
        }
    }
    if (!this.wallBreak) this.wallHoles.length = 0;
    this.goosePasses = this.goosePasses.filter((pass)=>{
        const { from, target, exit, launchesAt, dropsAt, exitsAt, impactsAt } = pass;
        if (this.elapsed >= Math.max(exitsAt, impactsAt)) return false;
        if (this.elapsed >= launchesAt && this.elapsed < exitsAt) {
            const total = exitsAt - launchesAt;
            const age = this.elapsed - launchesAt;
            const emerging = Math.min(1, age / ARENA_EMERGE_TIME);
            const approach = arenaClamp((age - ARENA_EMERGE_TIME) / (dropsAt - launchesAt - ARENA_EMERGE_TIME), 0, 1);
            const departure = arenaClamp((this.elapsed - dropsAt) / (exitsAt - dropsAt), 0, 1);
            const dx = target.x - from.x, dy = target.y - from.y - ARENA_EMERGE_DEPTH;
            this.throws.push({
                kind: "goose",
                fromX: from.x,
                fromY: from.y,
                toX: exit.x,
                toY: exit.y,
                x: from.x + dx * approach + (exit.x - target.x) * departure,
                y: from.y + ARENA_EMERGE_DEPTH * emerging + dy * approach + (exit.y - target.y) * departure,
                time: exitsAt - this.elapsed,
                total,
                height: ARENA_GOOSE_HEIGHT,
                source: pass.owner,
                item: null,
                passId: pass.id
            });
        }
        if (this.elapsed >= dropsAt && this.elapsed < impactsAt) {
            const progress = (this.elapsed - dropsAt) / ARENA_DROP_TIME;
            this.throws.push({
                kind: "dropping",
                fromX: target.x,
                fromY: target.y,
                toX: target.x,
                toY: target.y,
                ...target,
                time: impactsAt - this.elapsed,
                total: ARENA_DROP_TIME,
                height: ARENA_GOOSE_HEIGHT * (1 - progress * progress),
                source: pass.owner,
                item: null,
                passId: pass.id
            });
        }
        return true;
    });
}
export function flight(this: BattleEngine, kind: FlightKind, from: Point, to: Point, time: number, source: "crowd", item: Item | null = null) {
    this.throws.push({
        kind,
        x: from.x,
        y: from.y,
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        time,
        total: time,
        height: 20,
        source,
        item
    });
}
export function advanceFlights(this: BattleEngine, dt: number) {
    this.throws = this.throws.filter((f)=>{
        if (f.passId !== undefined) return false;
        f.time -= dt;
        const t = arenaClamp(1 - f.time / f.total, 0, 1);
        f.x = f.fromX + (f.toX - f.fromX) * t;
        f.y = f.fromY + (f.toY - f.fromY) * t;
        f.height = 20 * (1 - t) + Math.sin(t * Math.PI) * 82;
        if (f.time > 0) return true;
        if (f.item) {
            const target = { x: f.toX, y: f.toY };
            this.pickups.push({ kind: f.item, ...target, time: GIFT_LIFETIME });
            this.events.push({ type: "giftLand", text: "", ...target, ttl: 0.42, total: 0.42, color: "#ffd67a" });
        }
        return false;
    });
}
export function inBlast(this: BattleEngine, actor: Dancer, hazard: Hazard, scale = 1) {
    return Math.hypot(actor.x - hazard.x, (actor.y - hazard.y) / 0.62) <= hazard.radius * scale;
}
export function advanceHazards(this: BattleEngine, dt: number) {
    this.hazards = this.hazards.filter((h)=>{
        h.time = h.impactAt === undefined ? h.time - dt : h.impactAt - this.elapsed;
        if (h.time > 0) return true;
        for (const actor of [
            this.player,
            this.bot
        ]){
            if (actor.id === h.owner || actor.air > 0 || !this.inBlast(actor, h) || this.blocked(actor)) continue;
            this.interruptMix(actor, true);
            const damage = Math.min(actor.score, h.kind === "goose" ? 30 : h.kind === "tomato" ? 10 : 14);
            actor.score -= damage;
            this.feedback("hit", damage ? "−" + damage : "Попадание", actor, "#ff889c");
        }
        const duration = h.kind === "goose" ? 0.76 : 0.55;
        this.events.push({
            type: h.kind + "Impact",
            text: "",
            x: h.x,
            y: h.y,
            ttl: duration,
            total: duration,
            color: h.kind === "goose" ? "#e8f4cd" : h.kind === "tomato" ? "#f5585e" : "#79e8d4"
        });
        return false;
    });
}
