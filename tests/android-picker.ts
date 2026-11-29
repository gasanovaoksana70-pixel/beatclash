// Built as the entry point only in the emulator job. Exercises the same native LeCodes File and player as the game.
import { pickMp3, fileProblem } from "../audio/tracks";
import { analyzePickedTrack } from "../audio/analyze";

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
        console.log("BEATCLASH_PICKER_PASS");
    } catch (e) {
        console.log("BEATCLASH_PICKER_FAIL " + String(e));
    }
}
console.log("BEATCLASH_ANDROID_READY");
// Android document intents can be launched directly from the resumed activity.
void choose();
