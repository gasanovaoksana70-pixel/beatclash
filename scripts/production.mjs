import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { onlineServer } from "./online.mjs";
import { roomRequest, runRooms, findRoom } from "./rooms.mjs";
import { enableSockets } from "./socket.mjs";

const require = createRequire(import.meta.url);
const preview = process.argv.includes("--preview");
const project = fileURLToPath(new URL("../", import.meta.url));
const previewFiles = preview ? {
    project,
    runtime: join(dirname(require.resolve("lecodes-cli/package.json")), "runtime", "web"),
    bundle: join(project, "dist", "preview.js"),
} : {};
const server = onlineServer({ ...previewFiles, roomRequest, production: !preview });
const timer = runRooms();
const closeSockets = enableSockets(server, findRoom);
server.listen(Number(process.env.PORT || 4503), "0.0.0.0", () => console.log("BeatClash rooms ready"));
process.once("SIGTERM", () => { clearInterval(timer); closeSockets(); server.close(); });
