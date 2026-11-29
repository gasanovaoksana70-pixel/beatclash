export type Point = { x: number; y: number };
export type DancerId = "player" | "bot";
export type Direction = "up" | "down" | "left" | "right";
export type Item = "cross" | "goose" | "hammer";
export type FlightKind = Item | "gooseItem" | "dropping" | "tomato" | "bottle";

export interface Dancer extends Point {
    id: DancerId;
    facing: Direction;
    score: number;
    slots: [Item | null, Item | null];
    moving: boolean;
    inZone: boolean;
    stun: number;
    air: number;
    shield: number;
    attack: number;
    attackType: Item | "punch";
    cooldown: number;
    cooldownTotal: number;
    mix: MixRun | null;
}

export interface MixRun {
    opensAt: number;
    duration: number;
    target: number;
    streak: number;
}

export interface MatchInput {
    x?: number;
    y?: number;
    up?: boolean;
    down?: boolean;
    left?: boolean;
    right?: boolean;
}

export interface Pickup extends Point {
    kind: Item;
    time: number;
}

export interface Hazard extends Point {
    kind: "goose" | "tomato" | "bottle";
    radius: number;
    time: number;
    total: number;
    owner: DancerId | null;
    botDodges: boolean;
    impactAt?: number;
    passId?: number;
}

export interface Flight extends Point {
    kind: FlightKind;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    time: number;
    total: number;
    height: number;
    source: DancerId | "crowd";
    item: Item | null;
    passId?: number;
}

export interface MatchEvent extends Point {
    type: string;
    text: string;
    ttl: number;
    total: number;
    color: string;
    actorId?: DancerId;
    tier?: number;
    item?: Item;
}

export interface WallHole extends Point {
    side: "back";
    age: number;
    createdAt: number;
    expiresAt?: number;
    phase: "cracking" | "open";
}

export interface WallBreak extends Point {
    side: "back";
    ttl: number;
    total: number;
}

export interface GoosePass {
    id: number;
    owner: DancerId;
    from: Point;
    target: Point;
    exit: Point;
    launchesAt: number;
    dropsAt: number;
    exitsAt: number;
    impactsAt: number;
}
