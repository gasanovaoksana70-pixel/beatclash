// Built as the entry point only in the emulator job. Exercises the same native LeCodes File and player as the game.
import { pickMp3, fileProblem } from "../audio/tracks";
import { analyzePickedTrack } from "../audio/analyze";

const status = signal("Choose fixture");
async function choose() {
    console.log("BEATCLASH_OPENING_PICKER");
    try {
        const file = await pickMp3();
        if (!file) throw new Error("Picker returned no file");
        const problem = fileProblem(file);
        if (problem) throw new Error(problem);
        const player = new AudioPlayer(file);
        player.play();
        let advanced = false;
        for (let i = 0; i < 50; i++) {
            if (player.time > 0) { advanced = true; break; }
            await new Promise<void>(r => setTimeout(r, 100));
        }
        const rhythm = await analyzePickedTrack(file, () => true);
        if (!advanced || !rhythm) throw new Error("Playback or beat analysis failed");
        player.stop();
        status.value = "BEATCLASH_PICKER_PASS";
    } catch (e) {
        status.value = "BEATCLASH_PICKER_FAIL " + String(e);
    }
    console.log(status.value);
}
console.log("BEATCLASH_ANDROID_READY");
UIScreen(UIColumn(UIButton(UIText(() => status.value)).onClick(() => void choose()).style({
    width: "100%", height: "80%", alignItems: "center", justifyContent: "center",
})).style({ width: "100%", height: "100%", justifyContent: "center" })).open();
// The native document intent can be launched without a web gesture.
setTimeout(() => void choose(), 1800);
