import { gameButton } from "./theme";

export const TITLE_POSTER = asset("../assets/ui/dance-clash-title.jpg");

export function playIntro(muted: () => boolean, done: () => void) {
    const movie = new VideoPlayer(asset("../assets/ui/dance-clash-intro.mp4"));
    const tapToPlay = signal(false);
    let webCheck: ReturnType<typeof setTimeout> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let showing = true;
    let remaining = 9800;
    let started = 0;
    const finish = () => { if (showing) done(); };
    function play() {
        if (!showing || tapToPlay.value || timer !== undefined) return;
        started = Date.now();
        movie.volume = muted() ? 0 : 1;
        movie.play();
        if (device.platform === "web") {
            webCheck = setTimeout(() => {
                if (movie.time > 0) return;
                pause();
                remaining = 9800;
                tapToPlay.value = true;
            }, 1500);
        }
        // Some desktop players do not emit completed. The clip lasts 8.8 seconds.
        timer = setTimeout(finish, remaining);
    }
    function pause() {
        if (webCheck !== undefined) clearTimeout(webCheck);
        if (timer === undefined) return;
        clearTimeout(timer);
        timer = undefined;
        remaining = Math.max(0, remaining - (Date.now() - started));
        movie.pause();
    }
    movie.addEventListener("completed", finish);
    app.addEventListener("pause", pause);
    app.addEventListener("resume", play);
    UIScreen(UIBox(
        UIVideo(movie).style({ width: "100%", height: "100%", objectFit: "contain" }),
        UIBox(
            UIImage(TITLE_POSTER).style({ position: "absolute", width: "100%", height: "100%", objectFit: "contain" }),
            gameButton("Смотреть заставку", () => { tapToPlay.value = false; play(); }).named("play-intro"),
        ).style({ position: "absolute", width: "100%", height: "100%", bgColor: "#100c18",
            alignItems: "center", justifyContent: "flex-end", paddingBottom: 62,
            display: () => tapToPlay.value ? "flex" : "none" }),
        UIBox(gameButton("Пропустить", finish).named("skip-intro")).style({
            position: "absolute", right: "safe-right", bottom: "safe-bottom", padding: 10,
        }),
    ).style({ flex: 1 })).style({ bgColor: "#100c18" }).named("beatclash-intro")
        .onBack(finish).onOpen(play).onClose(() => {
            showing = false;
            pause();
            movie.removeEventListener("completed", finish);
            movie.stop();
            app.removeEventListener("pause", pause);
            app.removeEventListener("resume", play);
        }).open();
}
