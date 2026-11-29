import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { onlineServer, prepareAssets } from "./online.mjs";

const project = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const runtime = join(dirname(require.resolve("lecodes-cli/package.json")), "runtime", "web");
const options = { project, runtime, bundle: join(project, "dist", "online-app.js") };
if (process.argv.includes("--prepare")) {
    await prepareAssets(options);
} else {
    const { roomRequest, runRooms } = await import("./rooms.mjs");
    const server = onlineServer({ ...options, roomRequest, production: true });
    const timer = runRooms();
    server.listen(Number(process.env.PORT || 4503), "0.0.0.0", () => console.log("BeatClash ready"));
    process.once("SIGTERM", () => { clearInterval(timer); server.close(); });
}
