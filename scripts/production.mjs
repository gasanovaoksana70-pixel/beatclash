import { onlineServer } from "./online.mjs";
import { roomRequest, runRooms, findRoom } from "./rooms.mjs";
import { enableSockets } from "./socket.mjs";

const server = onlineServer({ roomRequest, production: true });
const timer = runRooms();
const closeSockets = enableSockets(server, findRoom);
server.listen(Number(process.env.PORT || 4503), "0.0.0.0", () => console.log("BeatClash rooms ready"));
process.once("SIGTERM", () => { clearInterval(timer); closeSockets(); server.close(); });
