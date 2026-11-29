import { ARENA_SIZE, FLOOR_START } from "../game/world";

export const STAGE_IMAGE = asset("../assets/arena/stage.png");
export const ACTOR_CELL = 128;
export const FIGHTER_IMAGES = {
    player: asset("../assets/arena/glasses.png"),
    bot: asset("../assets/arena/jacket.png"),
};
export const FIGHTER_TAGS = {
    player: asset("../assets/arena/tag-player.png"),
    bot: asset("../assets/arena/tag-bot.png"),
};
export const AUDIENCE_IMAGES = [
    asset("../assets/arena/turquoise.png"), asset("../assets/arena/burgundy.png"),
    asset("../assets/arena/white.png"),
];
export const CROWD_ROWS = [1, 1, 3, 1, 2];
export const audienceSize = (index: number) => (49 + index % 4 * 3) / 82 * ACTOR_CELL;
export const worldY = (y: number) => ARENA_SIZE.height - y;

// Reassemble the original stage art with a shorter stage and a deeper dance floor.
export const STAGE_STRIPS = [
    { sourceY: 0, sourceHeight: 188, y: 0, height: 165 },
    { sourceY: 188, sourceHeight: 162, y: 165, height: 70 },
    { sourceY: 350, sourceHeight: 49, y: 235, height: FLOOR_START - 235 },
    { sourceY: 399, sourceHeight: 69, y: FLOOR_START, height: 69 },
    { sourceY: 399, sourceHeight: 69, y: FLOOR_START + 69, height: 69 },
    { sourceY: 399, sourceHeight: 69, y: FLOOR_START + 138, height: 69 },
    { sourceY: 399, sourceHeight: 23, y: FLOOR_START + 207, height: 23 },
    { sourceY: 468, sourceHeight: 12, y: ARENA_SIZE.height - 12, height: 12 },
];
