const duration = 8.8;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const horizontal = (x: number) => 100 * x / 768 + "%";
const vertical = (y: number) => 100 * y / 432 + "%";

function titlePose(t: number) {
    const cart = -768 * (1 - clamp(t / 1.15)) ** 3;
    const wheels = cart + 768 * clamp((t - 6.15) / 0.95) ** 2;
    const step = 5 * clamp((t - 1.12) / 2.65);
    const index = Math.min(4, Math.floor(step));
    const lift = Math.sin(Math.PI * (step - index));
    let x = mix(878, 632, (index + ease(step - index)) / 5);
    let foot = mix(171, 206, step / 5) - lift * 12;
    let width = mix(168, 227, step / 5);
    let angle = (index % 2 ? 7 : -7) * lift;
    if (t >= 3.77) {
        const u = clamp((t - 3.97) / 0.92);
        x = mix(632, 384, ease(u));
        foot = mix(206, 196, u) - 91 * 4 * u * (1 - u);
        width = mix(227, 328, ease(u));
        angle = -10 * Math.sin(2 * Math.PI * u);
    }
    const impact = Math.PI * clamp((t - 4.89) / 0.30);
    return { cart, wheels, x, foot, width, angle, squash: 1 - 0.12 * Math.sin(impact) };
}

export function menuIntro(muted: () => boolean) {
    const time = signal(duration);
    const pose = () => titlePose(time.value);
    const wheel = (offset: number) => UIImage(asset("../assets/ui/cart-wheel.png")).style({
        position: "absolute", width: horizontal(37), height: vertical(37),
        left: () => horizontal(384 + pose().wheels + offset - 18.5), top: vertical(258),
        transform: () => "rotate(" + Math.round(time.value * 490) + "deg)",
    });
    const axle = UIBox().style({
        position: "absolute", left: () => horizontal(384 + pose().wheels - 118), top: vertical(265),
        width: horizontal(236), height: vertical(5), bgColor: "#48354b",
    });
    const clash = UIImage(asset("../assets/ui/title-clash.png")).style({
        position: "absolute", left: () => horizontal(208 + pose().cart),
        top: () => vertical(265 - 73 * pose().squash), width: horizontal(352),
        height: () => vertical(73 * pose().squash), objectFit: "fill",
    });
    const dance = UIImage(asset("../assets/ui/title-dance.png")).style({
        position: "absolute", left: () => horizontal(pose().x - pose().width / 2),
        top: () => vertical(pose().foot - pose().width * 285 / 1389 * pose().squash),
        width: () => horizontal(pose().width), height: () => vertical(pose().width * 285 / 1389 * pose().squash),
        transform: () => "rotate(" + pose().angle.toFixed(2) + "deg)", objectFit: "fill",
    });
    const fit = () => Math.min((device.width || 768) / 768, (device.height || 432) / 432);
    const scale = signal(fit());
    device.addEventListener("resize", () => { scale.value = fit(); });
    const stage = UIBox(axle, wheel(-118), wheel(116), clash, dance).style({
        width: () => Math.round(768 * scale.value), height: () => Math.round(432 * scale.value), overflow: "hidden",
    });
    const background = UIBox(stage).style({ justifyContent: "center", alignItems: "center" });
    let timer: ReturnType<typeof setInterval> | undefined;
    let soundTimer: ReturnType<typeof setTimeout> | undefined;
    let horn: AudioPlayer | undefined;
    function stop() {
        if (timer !== undefined) clearInterval(timer);
        if (soundTimer !== undefined) clearTimeout(soundTimer);
        timer = soundTimer = undefined;
        horn?.stop();
        time.value = duration;
    }
    function start() {
        stop();
        const began = Date.now();
        time.value = 0;
        timer = setInterval(() => {
            const elapsed = (Date.now() - began) / 1000;
            if (elapsed >= duration) stop();
            else time.value = elapsed;
        }, 1000 / 60);
        soundTimer = setTimeout(() => {
            if (muted()) return;
            horn ??= new AudioPlayer(asset("../assets/set/forklift.mp3"));
            horn.volume = 0.33;
            horn.time = 0;
            horn.play();
        }, 1150);
    }
    return { background, start, stop };
}
