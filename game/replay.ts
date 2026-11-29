import type { BattleEngine } from "./match";
import { directions } from "../network/protocol";
import type { StepMessage } from "../network/protocol";

export function seededRandom(seed: number) {
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

export function applyInputStep(match: BattleEngine, previous: number, step: StepMessage) {
    if (step.frame <= previous) return previous;
    const dancers = [match.player, match.bot];
    step.actions.forEach((actions, seat) => {
        for (const action of actions) {
            if (action === "mix") match.mixAction(dancers[seat]);
            else match.useSlot(action, dancers[seat]);
        }
    });
    const host = directions(step.masks[0]), guest = directions(step.masks[1]);
    for (let frame = previous; frame < step.frame; frame++) match.update(1 / 60, host, guest);
    return step.frame;
}
