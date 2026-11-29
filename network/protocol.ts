import type { BattleEngine } from "../game/match";

export type Seat = "host" | "guest";
export type RoundAction = "mix" | 0 | 1;
export interface RoomState {
    code: string;
    guest: boolean;
    hostReady: boolean;
    guestReady: boolean;
    track: { name: string; duration: number; revision: number; catalogId?: string } | null;
    startsIn: number | null;
    round: RoundSnapshot | null;
    lockstep?: boolean;
    finished?: boolean;
}
export type StepMessage = { type: "step"; frame: number; masks: [number, number]; actions: [RoundAction[], RoundAction[]] };
export type WireMessage = StepMessage | { type: "start"; seed: number } | { type: "stop" };

export function directions(mask: number) {
    return { up: !!(mask & 1), down: !!(mask & 2), left: !!(mask & 4), right: !!(mask & 8) };
}
export type RoundSnapshot = Pick<BattleEngine, "player" | "bot" | "elapsed" | "duration" | "ended" |
    "hazards" | "throws" | "pickups" | "events" | "wallBreak" | "wallHoles" | "goosePasses">;
