import { pickMp3, fileProblem } from "../audio/tracks";
import { analyzePickedTrack } from "../audio/analyze";

export async function checkPickedMP3() {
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
