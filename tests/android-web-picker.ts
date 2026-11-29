import { checkPickedMP3 } from "./android-file-check";

UIScreen(UIColumn(UIButton(UIText("Open local MP3")).onClick(() => void checkPickedMP3()).style({
    width: "100%", height: 320, alignItems: "center", justifyContent: "center",
})).style({ width: "100%", height: "100%", justifyContent: "center" })).open();
console.log("BEATCLASH_WEB_READY");
