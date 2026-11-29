import { gameButton } from "./theme";

export type MovementMode = "joystick" | "arrows";
export const movementMode = signal<MovementMode>(localStorage.getItem("beatclash-movement") === "arrows" ? "arrows" : "joystick");

export function movementSetting() {
    return gameButton(() => movementMode.value === "joystick" ? "Управление · Джойстик" : "Управление · Стрелки", () => {
        movementMode.value = movementMode.value === "joystick" ? "arrows" : "joystick";
        localStorage.setItem("beatclash-movement", movementMode.value);
    }).named("movement-setting");
}
