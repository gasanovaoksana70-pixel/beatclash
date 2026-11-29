import { randomBytes, randomInt } from "node:crypto";
import { performance } from "node:perf_hooks";
import { mkdtempSync, createReadStream } from "node:fs";
import { writeFile, unlink, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setlist, songSeconds } from "../audio/score.ts";
import { RoomError, RoomServer } from "../dist/lan-engine/network/room-server.js";

const MAX_MP3 = 30 * 1024 * 1024;
const temp = mkdtempSync(join(tmpdir(), "beatclash-"));
let uploading = false;
function discard(room) {
    if (room.audio) void unlink(room.audio.file).catch(() => {});
    room.audio = undefined;
}
const rooms = new Map();
export const findRoom = code => rooms.get(code);
function memberResponse(member) {
    const url = process.env.RENDER_EXTERNAL_URL || process.env.BEATCLASH_PUBLIC_URL;
    return url ? { ...member, socketUrl: url.replace(/^http/, "ws") + "/beatclash-lan/live" } : member;
}
const newToken = () => randomBytes(24).toString("hex");

export function runRooms() {
    return setInterval(() => {
        for (const [code, room] of rooms) {
            if (!room.uploading && room.state.expired()) { discard(room); rooms.delete(code); }
            else room.state.tick();
        }
    }, 1000 / 30);
}

async function readBody(req, limit) {
    if (Number(req.headers["content-length"]) > limit) throw new RoomError(413, "Файл слишком большой.");
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) throw new RoomError(413, "Файл слишком большой.");
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

async function upload(req, room, token) {
    room.state.authorizeTrack(token);
    if (uploading) throw new RoomError(409, "Загружается другой файл. Попробуй через несколько секунд.");
    room.uploading = uploading = true;
    let file;
    try {
        const body = await readBody(req, MAX_MP3 + 8192);
        const type = req.headers["content-type"] ?? "";
        const track = (await new Response(body, { headers: { "content-type": type } }).formData()).get("track");
        if (!track || typeof track === "string" || !/\.mp3$/i.test(track.name) || !track.size || track.size > MAX_MP3) {
            throw new RoomError(400, "Выбери MP3 размером до 30 МБ.");
        }
        const bytes = Buffer.from(await track.arrayBuffer());
        const { parseBuffer } = await import("music-metadata");
        const { format } = await parseBuffer(bytes, "audio/mpeg", { duration: true });
        if (!format.container?.startsWith("MPEG") || !format.duration) throw new RoomError(400, "Не удалось прочитать MP3.");
        file = join(temp, newToken());
        await writeFile(file, bytes);
        if (rooms.get(room.state.code) !== room) throw new RoomError(404, "Комната уже закрыта.");
        const info = room.state.chooseTrack(token, track.name, format.duration);
        discard(room);
        room.audio = { file, size: bytes.length };
        file = undefined;
        return info;
    } finally {
        room.uploading = uploading = false;
        if (file) void unlink(file).catch(() => {});
    }
}

async function dispatch(req, path) {
    if (path === "/health" && req.method === "GET") return { lan: true };
    if (req.method !== "POST") throw new RoomError(405, "Способ запроса не поддерживается.");
    if (path === "/create") {
        if (rooms.size >= 12) throw new RoomError(503, "Слишком много комнат.");
        let code;
        do { code = String(randomInt(100000, 1000000)); } while (rooms.has(code));
        const state = new RoomServer(code, newToken(), () => performance.now());
        rooms.set(code, { state });
        return memberResponse(state.member());
    }

    const [code, action] = path.slice(1).split("/");
    const room = rooms.get(code);
    if (!room) throw new RoomError(404, "Комната не найдена или уже закрыта.");
    const { state } = room;
    if (action === "join") return memberResponse(state.join(newToken()));
    const token = req.headers["x-beatclash-token"];
    const revision = Number(req.headers["x-beatclash-revision"]);
    if (action === "leave") {
        if (state.leave(token)) { discard(room); rooms.delete(code); }
        return {};
    }
    if (action === "track") return upload(req, room, token);
    if (action === "catalog") {
        const song = setlist.find(song => song.id === req.headers["x-beatclash-song"]);
        if (!song || room.uploading) throw new RoomError(409, "Трек недоступен.");
        const info = state.chooseTrack(token, song.name, songSeconds, song.id);
        discard(room);
        return info;
    }
    if (action === "audio") {
        const catalogId = state.authorizeAudio(token, revision);
        if (catalogId) {
            // Older clients download every selected track through this endpoint.
            const file = new URL(`../assets/set/${catalogId}.mp3`, import.meta.url);
            return { file, size: (await stat(file)).size };
        }
        if (!room.audio) throw new RoomError(404, "Этот трек доступен в фонотеке игры.");
        return room.audio;
    }
    if (action === "ready" && room.uploading) throw new RoomError(409, "Дождись загрузки трека.");

    let input;
    if (action === "poll") {
        const body = await readBody(req, 4096);
        if (body.length) {
            try { input = JSON.parse(body.toString()); }
            catch { throw new RoomError(400, "Неверный ввод."); }
            if (!input || typeof input !== "object") throw new RoomError(400, "Неверный ввод.");
        }
        if (rooms.get(code) !== room) throw new RoomError(404, "Комната уже закрыта.");
    }
    return state.command(token, action, revision, input);
}

export async function roomRequest(req, res, path) {
    res.setHeader("cache-control", "no-store");
    try {
        const result = await dispatch(req, path);
        if (result.file) {
            const stream = createReadStream(result.file);
            stream.on("error", () => res.destroy());
            res.on("close", () => stream.destroy());
            res.writeHead(200, { "content-type": "audio/mpeg", "content-length": result.size });
            return stream.pipe(res);
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(result));
    } catch (error) {
        const status = error instanceof RoomError ? error.status : 400;
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: error instanceof RoomError ? error.message : "Не удалось обработать запрос." }));
    }
}
