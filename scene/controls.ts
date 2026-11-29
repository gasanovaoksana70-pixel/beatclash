import type { Direction, MatchInput } from "../game/types";
import { DIRECTION_ICONS, ROUND_BUTTON } from "../ui/art";
import { movementMode } from "../ui/preferences";

const KEYBOARD = {
    up: ["ArrowUp", "KeyW"],
    down: ["ArrowDown", "KeyS"],
    left: ["ArrowLeft", "KeyA"],
    right: ["ArrowRight", "KeyD"],
};
const DIRECTIONS: Direction[] = ["up", "left", "right", "down"];
const LOOKUP: Record<Direction, number> = { up: 1, left: 2, right: 4, down: 8 };

export class MatchControls {
    private readonly pointers = new Map<number, Direction>();
    private readonly buttons = new Map<Direction, UIButton>();
    private readonly pressed = signal(0);
    private readonly stick = signal({ x: 0, y: 0 });
    private thumb?: number;

    reset() {
        this.pointers.clear();
        this.pressed.value = 0;
        this.thumb = undefined;
        this.stick.value = { x: 0, y: 0 };
    }

    input(): MatchInput {
        const active = new Set(this.pointers.values());
        for (const direction of DIRECTIONS) {
            if (KEYBOARD[direction].some((code) => Input.key(code))) active.add(direction);
        }
        let mask = 0;
        for (const direction of active) mask |= LOOKUP[direction];
        if (mask !== this.pressed.value) this.pressed.value = mask;
        const x = active.has("left") || active.has("right") ? Number(active.has("right")) - Number(active.has("left")) : this.stick.value.x;
        const y = active.has("up") || active.has("down") ? Number(active.has("down")) - Number(active.has("up")) : this.stick.value.y;
        // Solo uses the analog axes. The room protocol carries eight directions in four bits.
        const threshold = Math.max(.01, Math.hypot(x, y) * .3826834);
        return { x, y, up: y < -threshold, down: y > threshold, left: x < -threshold, right: x > threshold };
    }

    widget() {
        const arrows = UIColumn(
                this.direction("up"),
                UIRow(
                    this.direction("left"),
                    UIBox().style({ width: 43, $portrait: { width: 46 } }),
                    this.direction("right"),
                ),
                this.direction("down"),
            ).style({ alignItems: "center", display: () => movementMode.value === "arrows" ? "flex" : "none" });
        effect(() => { void movementMode.value; this.reset(); });
        return UIWidget(UIBox(arrows, this.joystick())).style({
            bottom: "safe-bottom", left: "safe-left", paddingLeft: 18, paddingBottom: 10,
            $portrait: { paddingLeft: 9 },
        });
    }

    private joystick() {
        const notch = (left: number, top: number, width: number, height: number) =>
            UIBox().style({ position: "absolute", left, top, width, height, bgColor: "#e6cdd9" });
        const gripDot = () => UIBox().style({ width: 3, height: 3, bgColor: "#fff3e1" });
        const face = UIRow(gripDot(), gripDot(), gripDot()).style({
            width: 34, height: 34, borderRadius: 17, gap: 3, alignItems: "center", justifyContent: "center",
            bgColor: () => this.stick.value.x || this.stick.value.y ? "#ab3969" : "#713551",
        });
        const knob = UIBox(face).style({
            position: "absolute", width: 44, height: 44, alignItems: "center", justifyContent: "center",
            backgroundImage: ROUND_BUTTON, backgroundSize: "fill",
            left: () => 37 + this.stick.value.x * 32, top: () => 37 + this.stick.value.y * 32,
        });
        const dial = UIBox(
            notch(57, 13, 4, 7), notch(57, 98, 4, 7),
            notch(13, 57, 7, 4), notch(98, 57, 7, 4), knob,
        ).style({ position: "relative", width: "100%", height: "100%" });
        const base = UIButton(dial).named("joystick").style({
            width: 118, height: 118, padding: 0, borderWidth: 0, borderRadius: 59, bgColor: "transparent",
            backgroundImage: ROUND_BUTTON, backgroundSize: "fill",
            display: () => movementMode.value === "joystick" ? "flex" : "none",
        });
        return base.onTouchStart(event => {
            if (this.thumb !== undefined) return;
            const bounds = base.getBoundingClientRect();
            if (!bounds) return;
            const id = event.pointerId;
            this.thumb = id;
            const cx = (bounds.left + bounds.right) / 2, cy = (bounds.top + bounds.bottom) / 2;
            const radius = Math.max(1, (bounds.right - bounds.left) * .33);
            const move = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
                if (this.thumb !== id) return;
                const dx = (clientX - cx) / radius, dy = (clientY - cy) / radius;
                const length = Math.hypot(dx, dy);
                const scale = length <= .17 ? 0 : Math.min(1, (length - .17) / .83) / length;
                this.stick.value = { x: dx * scale, y: dy * scale };
            };
            const release = () => {
                if (this.thumb !== id) return;
                this.thumb = undefined;
                this.stick.value = { x: 0, y: 0 };
            };
            move(event);
            event.track({ claim: true, onMove: move, onEnd: release, onCancel: release });
        });
    }

    private direction(direction: Direction) {
        const [normal, pressed] = DIRECTION_ICONS[direction];
        const icon = UIImage(normal).style({ width: "100%", height: "100%" });
        effect(() => {
            icon.src = this.pressed.value & LOOKUP[direction] ? pressed : normal;
        });
        const button = UIButton(icon).style({
            width: 43, height: 43, padding: 0, $portrait: { width: 46, height: 46 },
        }).named(direction).onTouchStart((event) => {
            const pointer = event.pointerId;
            this.pointers.set(pointer, direction);
            const release = () => this.pointers.delete(pointer);
            event.track({
                claim: true,
                onEnd: release,
                onCancel: release,
                onMove: ({ clientX, clientY }) => {
                    if (movementMode.value !== "arrows") return;
                    const next = DIRECTIONS.find((candidate) => {
                        const bounds = this.buttons.get(candidate)?.getBoundingClientRect();
                        return bounds && bounds.left <= clientX && clientX < bounds.right &&
                            bounds.top <= clientY && clientY < bounds.bottom;
                    });
                    if (next) this.pointers.set(pointer, next);
                    else this.pointers.delete(pointer);
                },
            });
        });
        this.buttons.set(direction, button);
        return button;
    }
}
