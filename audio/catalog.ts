import { setlist, rhythmFor, songSeconds } from "./score";
import type { Track } from "./tracks";

const sources = [
    asset("../assets/set/ignition.mp3"),
    asset("../assets/set/nightbus.mp3"),
    asset("../assets/set/laser.mp3"),
    asset("../assets/set/freight.mp3"),
    asset("../assets/set/glass.mp3"),
    asset("../assets/set/underpass.mp3"),
    asset("../assets/set/comet.mp3"),
    asset("../assets/set/chrome.mp3"),
    asset("../assets/set/switch.mp3"),
    asset("../assets/set/sunup.mp3"),
];
export const catalog = setlist.map((song, index) => ({
    id: song.id, name: song.name, bpm: song.bpm, source: sources[index],
}));
export function catalogTrack(id: string): Track | undefined {
    const index = catalog.findIndex(song => song.id === id);
    if (index < 0) return;
    return { name: catalog[index].name, source: sources[index], duration: songSeconds, rhythm: rhythmFor(setlist[index]) };
}
