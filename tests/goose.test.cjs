const test = require("node:test");
const assert = require("node:assert/strict");
const { BattleEngine } = require("../dist/lan-engine/game/match.js");
const { ARENA_GOOSE_WALL_Y, ARENA_HOLE_LIFETIME, WALK } = require("../dist/lan-engine/game/world.js");

function cast(match, caster) {
    caster.slots[0] = "goose";
    assert.equal(match.useSlot(0, caster), true);
    return match.goosePasses.at(-1);
}

test("the goose, breach and drop share the target's X at cast time", () => {
    for (const [x, y] of [[WALK.left, WALK.top], [413.75, 336], [WALK.right, WALK.bottom]]) {
        const match = new BattleEngine(() => 0.7);
        match.start();
        Object.assign(match.bot, { x, y });
        const pass = cast(match, match.player);
        assert.equal(match.wallHoles[0].x, x);
        assert.deepEqual(pass.target, { x, y });
        assert.equal(pass.from.x, x);
        assert.equal(pass.exit.x, x);
        match.bot.x = 600;
        let previousY = ARENA_GOOSE_WALL_Y;
        const seen = new Set();
        while (match.elapsed < Math.max(pass.exitsAt, pass.impactsAt) + 0.1) {
            match.update(1 / 60, {}, {});
            for (const flight of match.throws.filter(f => f.passId === pass.id)) {
                assert.equal(flight.x, x);
                seen.add(flight.kind);
                if (flight.kind === "goose") {
                    const screenY = flight.y - flight.height;
                    assert.ok(screenY >= previousY);
                    previousY = screenY;
                }
            }
            for (const e of match.events.filter(e => e.type === "gooseBreach" || e.type === "gooseImpact")) {
                assert.equal(e.x, x);
                seen.add(e.type);
            }
        }
        assert.deepEqual(seen, new Set(["goose", "dropping", "gooseBreach", "gooseImpact"]));
    }
});

test("opposite casts open and heal two independent sections of wall", () => {
    const match = new BattleEngine();
    match.start();
    cast(match, match.player);
    match.update(0.2, {}, {});
    cast(match, match.bot);
    assert.deepEqual(match.wallHoles.map(h => h.x), [match.bot.x, match.player.x]);
    match.update(.5, {}, {});
    assert.equal(match.events.filter(e => e.type === "gooseBreach").length, 2);
    match.update(ARENA_HOLE_LIFETIME + .05 - match.elapsed, {}, {});
    assert.deepEqual(match.wallHoles.map(h => h.x), [match.player.x]);
    match.update(.2, {}, {});
    assert.equal(match.wallHoles.length, 0);
});

test("a second cast on the same X flies through the existing opening", () => {
    const match = new BattleEngine();
    match.start();
    const first = cast(match, match.player);
    match.update(1, {}, {});
    const second = cast(match, match.player);
    assert.equal(match.wallHoles.length, 1);
    assert.notEqual(first.id, second.id);
    assert.equal(second.launchesAt, match.elapsed);
    match.update(ARENA_HOLE_LIFETIME - .9, {}, {});
    assert.equal(match.wallHoles.length, 1);
    match.update(1, {}, {});
    assert.equal(match.wallHoles.length, 0);
});
