import { LanRoom } from "./network/client";
import { loadArenaArt } from "./scene/arena";
import { MatchSession } from "./scene/session";
import { createHome } from "./ui/home";
import { createMenu } from "./ui/menu";

theme({ fontFamily: font("./assets/ui/PixelifySans.ttf") });

const ready = signal(false);
const loadMessage = signal("");
const muted = signal(localStorage.getItem("beatclash-muted") === "1");
let session: MatchSession | undefined;

function setMuted(value: boolean) {
    muted.value = value;
    localStorage.setItem("beatclash-muted", value ? "1" : "0");
}

const room = new LanRoom(
    (track, connection) => {
        home.closeRoom();
        session?.start(track, undefined, connection);
    },
    () => {
        session?.networkDisconnected();
        home.restoreRoom();
    },
);
const home = createHome(room, () => solo.open(), () => ready.value, () => muted.value, () => setMuted(!muted.value));
const solo = createMenu((track, player) => {
    solo.close();
    session?.start(track, player);
}, () => ready.value, () => loadMessage.value,
    () => home.open(), () => muted.value);
if (/[?&]beatclash=lan(?:&|#|$)/.test(app.launchUrl ?? "")) home.openOnline();
else home.open();

loadArenaArt().then((art) => {
    session = new MatchSession(art, muted, setMuted, (activeRoom) => {
        if (activeRoom) home.restoreRoom();
        else solo.open();
    });
    ready.value = true;
    console.log("BeatClash: arena ready");
}).catch((error) => {
    loadMessage.value = "Не удалось загрузить арену. Открой BeatClash заново.";
    console.error("BeatClash: ошибка загрузки арены", error);
});
