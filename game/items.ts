import type { BattleEngine } from "./match";
import { ARENA_ITEM_NAMES, GIFT_POINTS, PICKUP_RADIUS, WALK, arenaClamp, arenaDistance, arenaFree } from "./world";
import type { Dancer } from "./types";

export function perform(this: BattleEngine, actor: Dancer, rival: Dancer, slot: number) {
    if (!arenaFree(actor) || actor.cooldown > 0) return false;
    const item = actor.slots[slot];
    const distance = arenaDistance(actor, rival);
    if (item === "hammer" && distance > 76) {
        actor.cooldown = actor.cooldownTotal = 0.28;
        this.feedback("miss", "Подойди ближе", actor, "#f4c789");
        return false;
    }
    actor.attackType = item ?? "punch";
    actor.attack = item === "hammer" ? 0.45 : 0.24;
    actor.cooldown = actor.cooldownTotal = item ? 0.65 : 1.08;
    if (item) {
        actor.slots[slot] = null;
        this.events.push({ type: "discard", text: "", x: actor.x, y: actor.y, actorId: actor.id,
            item, ttl: 1.4, total: 1.4, color: "#ffdf84" });
    }
    if (item === "cross") {
        actor.shield = 10;
        this.feedback("shield", "Щит · 10 с", actor, "#ffe28a");
    } else if (item === "goose") {
        this.launchGoose(actor, rival);
    } else {
        if (distance > (item === "hammer" ? 76 : 58) || rival.air > 0) return true;
        const dx = rival.x - actor.x;
        const dy = rival.y - actor.y;
        actor.facing = Math.abs(dx) > Math.abs(dy) ? dx >= 0 ? "right" : "left" : dy >= 0 ? "down" : "up";
        if (this.blocked(rival)) return true;
        this.interruptMix(rival, true);
        rival.moving = false;
        if (item === "hammer") {
            rival.air = 5;
            this.feedback("air", "В полёт!", rival, "#ffc6ff");
        } else {
            rival.stun = 1;
            const length = Math.hypot(dx, dy) || 1;
            rival.x = arenaClamp(rival.x + dx / length * 25, WALK.left, WALK.right);
            rival.y = arenaClamp(rival.y + dy / length * 18, WALK.top, WALK.bottom);
            this.feedback("stun", "Оглушение", rival, "#ffbf67");
        }
    }
    return true;
}
export function blocked(this: BattleEngine, actor: Dancer) {
    if (actor.shield <= 0) return false;
    this.feedback("block", "Блок!", actor, "#fee68b");
    return true;
}

export function collectItems(this: BattleEngine, dt: number) {
    this.pickups = this.pickups.filter((item)=>{
        item.time -= dt;
        if (item.time <= 0) return false;
        let winner: Dancer | null = null;
        let min = PICKUP_RADIUS;
        for (const actor of [
            this.player,
            this.bot
        ]){
            if (!arenaFree(actor) || !actor.slots.includes(null)) continue;
            const d = arenaDistance(actor, item);
            if (d < min) {
                winner = actor;
                min = d;
            }
        }
        if (!winner) return true;
        winner.slots[winner.slots.indexOf(null)] = item.kind;
        winner.score += GIFT_POINTS;
        this.feedback("pickup", ARENA_ITEM_NAMES[item.kind] + " +" + GIFT_POINTS, winner, "#ffd67a");
        return false;
    });
}
