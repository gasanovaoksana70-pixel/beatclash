import { ACTOR_CELL, AUDIENCE_IMAGES, FIGHTER_IMAGES } from "../scene/layout";

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function attractMode(muted: () => boolean) {
    const clock = signal(0);
    let timer: ReturnType<typeof setInterval> | undefined;
    let began = 0, nextFrame = -1, sounded = false;
    let horn: AudioPlayer | undefined;
    const figures: { image: ReturnType<typeof UIImage>; phase: number; row: number }[] = [];
    function figure(source: string, size: number, row: number, phase: number) {
        const image = UIImage(source).setSourceRect(0, row * ACTOR_CELL, ACTOR_CELL, ACTOR_CELL)
            .style({ width: size, height: size, flexShrink: 0 });
        figures.push({ image, phase, row });
        return image;
    }

    function cabinet(label: string, name: string, onPress: () => void, second = false) {
        const dancer = figure(second ? FIGHTER_IMAGES.bot : FIGHTER_IMAGES.player, 58, 5, second ? 2 : 0);
        const color = second ? "#ff92ab" : "#78efdb";
        return UIButton(UIRow(
            UIBox(dancer).style({ width: 62, height: 48, alignItems: "center", justifyContent: "center" }),
            UIText(label).style({ flex: 1, color: "#fff2d2", fontSize: 23, fontWeight: 800 }),
            UIText("›").style({ color, fontSize: 31, fontWeight: 800 }),
        ).style({ width: "100%", alignItems: "center", gap: 9, paddingRight: 14 })).named(name).onClick(onPress).style({
            width: "100%", minHeight: 55, borderRadius: 7, borderWidth: 3, borderColor: color,
            bgGradient: second ? "linear-gradient(105deg, #632d51, #34172f 75%, #602044)" : "linear-gradient(105deg, #24575f, #172f3c 75%, #225567)",
            $pressed: { transform: "translateY(3px) scale(0.98)", bgColor: "#5e465a" },
        });
    }
    const wheel = (left: `${number}%`) => UIImage(asset("../assets/ui/cart-wheel.png")).style({
        position: "absolute", left, top: "72%", width: 27, height: 27,
        transform: () => "rotate(" + (clock.value < 1.15 ? clock.value * 530 : Math.max(0,clock.value - 6.15) * 760 + 610) + "deg)",
    });
    const rig = () => {
        const t = clamp(clock.value / 1.15);
        return -Math.max(device.width, 400) * (1 - t) ** 3;
    };
    const smoke = Array.from({length: 6}, (_, i) => UIBox().style({
        position: "absolute", left: (7 + i * 3) + "%", top: "78%", width: 12 + i * 2, height: 12 + i * 2,
        borderRadius: 20, bgColor: i % 2 ? "#bfb8bb" : "#e6dcd1",
        transform: () => {
            const u = (clock.value * 1.7 + i / 6) % 1;
            return "translateX(" + (-55 * u) + "px) translateY(" + (-25 * u) + "px) scale(" + (0.5 + u) + ")";
        },
        opacity: () => (clock.value < 1.3 || clock.value > 6.15 && clock.value < 7.1) ? .6 * (1 - (clock.value * 1.7 + i / 6) % 1) : 0,
    }));
    function restart() {
        horn?.stop();
        sounded = false;
        began = Date.now();
        clock.value = 0;
        // Start inside the tap to unlock the player on mobile browsers.
        if (!muted()) {
            try {
                horn ??= new AudioPlayer(asset("../assets/set/forklift.mp3"));
                horn.volume = 0;
                horn.play();
                horn.pause();
                horn.time = 0;
            } catch {}
        }
    }
    const title = UIButton(UIBox(
        UIBox(...smoke, wheel("16%"), wheel("74%")).style({
            position: "absolute", top: 0, left: 0, width: "100%", height: "100%",
            display: () => clock.value < 7.15 ? "flex" : "none",
            transform: () => "translateX(" + (rig() + Math.max(device.width, 400) * clamp((clock.value - 6.15) / 0.95) ** 2) + "px)",
        }),
        UIImage(asset("../assets/ui/title-roll.png")).style({ width: "100%", aspectRatio: 6.26, transform: () => "translateX(" + rig() + "px)" }),
    ).style({ width: "100%", aspectRatio: 5.4, justifyContent: "flex-start" })).onClick(restart).named("title-replay").style({
        width: "85%", maxWidth: 530, bgColor: "#00000000", padding: 0,
    });
    const crowd = [
        [16,43,31], [75,43,29], [8,51,40], [82,51,39],
        [0,65,57], [86,66,58], [9,83,81], [76,86,79],
    ].map(([x,y,size], i) => figure(AUDIENCE_IMAGES[i % AUDIENCE_IMAGES.length], size, i % 4, i)
        .style({ position: "absolute", left: x+"%", top: y+"%" }));
    const backdrop = UIBox(
        UIImage(asset("../assets/ui/club-depth.png")).style({ width: "100%", height: "100%" }), ...crowd,
    ).style({ position: "absolute", left: 0, top: 0, width: "100%", height: "100%" });

    function open() {
        if (timer !== undefined) return;
        if (!began) began = Date.now();
        timer = setInterval(() => {
            const t = (Date.now() - began) / 1000;
            if (clock.value < 7.2 || t < 7.2) clock.value = t;
            if (t >= 1.15 && !sounded) {
                sounded = true;
                if (t < 1.5 && !muted()) {
                    try {
                        horn ??= new AudioPlayer(asset("../assets/set/forklift.mp3"));
                        horn.volume = 0.33;
                        horn.time = 0;
                        horn.play();
                    } catch {}
                }
            }
            const frame = Math.floor(t * 4) % 4;
            if (frame !== nextFrame) {
                for (const {image, phase, row} of figures) image.setSourceRect((frame + phase) % 4 * ACTOR_CELL, row * ACTOR_CELL, ACTOR_CELL, ACTOR_CELL);
                nextFrame = frame;
            }
        }, 50);
    }
    function close() {
        if (timer !== undefined) clearInterval(timer);
        timer = undefined;
        horn?.stop();
    }
    return { title, backdrop, cabinet, open, close };
}
