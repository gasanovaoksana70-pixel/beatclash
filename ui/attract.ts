const sheets = [
    asset("../assets/ui/dance-clash-frames-0.jpg"),
    asset("../assets/ui/dance-clash-frames-1.jpg"),
];
const frameDuration = 80;
const framesPerSheet = 55;

export function menuIntro(muted: () => boolean) {
    const frame = signal(-1);
    const layers = sheets.map((source, sheet) => UIImage(source).setSourceRect(0, 0, 480, 270).style({
        position: "absolute", width: "100%", height: "100%", objectFit: "contain",
        display: () => frame.value >= 0 && Math.floor(frame.value / framesPerSheet) === sheet ? "flex" : "none",
    }));
    const poster = UIImage(asset("../assets/ui/dance-clash-title.jpg")).style({
        position: "absolute", width: "100%", height: "100%", objectFit: "contain",
        display: () => frame.value < 0 ? "flex" : "none",
    });
    const background = UIBox(...layers, poster);
    let timer: ReturnType<typeof setInterval> | undefined;
    let soundTimer: ReturnType<typeof setTimeout> | undefined;
    let horn: AudioPlayer | undefined;
    function stop() {
        if (timer !== undefined) clearInterval(timer);
        if (soundTimer !== undefined) clearTimeout(soundTimer);
        timer = soundTimer = undefined;
        horn?.stop();
        frame.value = -1;
    }
    function start() {
        stop();
        const began = Date.now();
        function draw() {
            const next = Math.floor((Date.now() - began) / frameDuration);
            if (next >= sheets.length * framesPerSheet) { stop(); return; }
            if (frame.value === next) return;
            const cell = next % framesPerSheet;
            layers[Math.floor(next / framesPerSheet)].setSourceRect(cell % 8 * 480, Math.floor(cell / 8) * 270, 480, 270);
            frame.value = next;
        }
        draw();
        timer = setInterval(draw, 40);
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
