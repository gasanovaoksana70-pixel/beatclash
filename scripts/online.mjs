import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createServer } from "node:http";
import { extname, join, relative, sep } from "node:path";
import { createGzip } from "node:zlib";

const API = "/beatclash-lan";
const types = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".json": "application/json",
    ".wasm": "application/wasm", ".png": "image/png", ".webp": "image/webp",
    ".jpg": "image/jpeg", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav",
    ".mp4": "video/mp4",
    ".ttf": "font/ttf", ".woff2": "font/woff2",
};

function addFiles(files, directory, prefix) {
    for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || !types[extname(entry.name)]) continue;
        const path = join(entry.parentPath, entry.name);
        const url = relative(directory, path).split(sep).map(encodeURIComponent).join("/");
        files.set(prefix + url, path);
    }
}

function sendFile(req, res, { file, gzip, cache }) {
    const { size } = statSync(file);
    const headers = {
        "content-type": types[extname(file)],
        "content-length": size,
        "cache-control": cache,
        "accept-ranges": "bytes",
    };
    let start = 0;
    let end = size - 1;
    const range = req.headers.range;
    if (gzip) headers.vary = "Accept-Encoding";
    const acceptsGzip = /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers["accept-encoding"] ?? "");
    if (gzip && !range && acceptsGzip) {
        headers["content-encoding"] = "gzip";
        headers["content-length"] = statSync(gzip).size;
        res.writeHead(200, headers);
        if (req.method === "HEAD") return res.end();
        const stream = createReadStream(gzip);
        stream.on("error", () => res.destroy());
        res.on("close", () => stream.destroy());
        return stream.pipe(res);
    }
    if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (match && (match[1] || match[2])) {
            start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
            if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
        } else start = size;
        if (start > end) {
            res.writeHead(416, { "content-range": "bytes */" + size });
            return res.end();
        }
        headers["content-range"] = "bytes " + start + "-" + end + "/" + size;
        headers["content-length"] = end - start + 1;
    }
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === "HEAD" || size === 0) return res.end();
    const stream = createReadStream(file, { start, end });
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
}

function publicFiles({ project, runtime, bundle }) {
    const files = new Map([["/app.js", bundle]]);
    addFiles(files, runtime, "/play/");
    addFiles(files, join(project, "assets"), "/public/assets/");
    return files;
}

function compressedPath(project, path) {
    return join(project, "dist", "gzip", encodeURIComponent(path) + ".gz");
}

export async function prepareAssets(options) {
    mkdirSync(join(options.project, "dist", "gzip"), { recursive: true });
    for (const [path, file] of publicFiles(options)) {
        if (/\.(?:js|css|html|wasm|json|ttf)$/.test(file)) {
            await pipeline(createReadStream(file), createGzip({ level: 9 }), createWriteStream(compressedPath(options.project, path)));
        }
    }
}

export function onlineServer({ project, runtime, bundle, roomRequest, production = false }) {
    const files = production ? new Map() : publicFiles({ project, runtime, bundle });
    for (const [path, file] of files) {
        const runtimeAsset = path.startsWith("/play/assets/");
        const cache = runtimeAsset ? "public, max-age=86400" : path.startsWith("/public/assets/")
            ? "public, max-age=300" : "no-cache";
        const candidate = compressedPath(project, path);
        const gzip = production && existsSync(candidate) ? candidate : undefined;
        files.set(path, { file, gzip, cache });
    }
    const attempts = new Map();
    const limiter = setInterval(() => {
        const now = Date.now();
        for (const [address, entry] of attempts) {
            if (entry.until <= now) attempts.delete(address);
        }
    }, 30000);
    limiter.unref();

    const server = createServer({ requestTimeout: 120000 }, (req, res) => {
        res.setHeader("x-content-type-options", "nosniff");
        let path;
        try { path = new URL(req.url, "http://localhost").pathname; }
        catch { res.writeHead(400); return res.end(); }

        if (path.startsWith(API + "/")) {
            const action = path.slice(API.length);
            if (req.method === "POST" && (action === "/create" || /^\/\d{6}\/join$/.test(action))) {
                if (req.headers.origin && !["http://", "https://"].some(
                    (scheme) => req.headers.origin === scheme + req.headers.host)) {
                    res.writeHead(403);
                    return res.end();
                }
                const forwarded = req.headers["x-forwarded-for"]?.split(",").at(-1)?.trim();
                const address = req.headers["cf-connecting-ip"] ?? forwarded ?? req.socket.remoteAddress;
                const now = Date.now();
                let entry = attempts.get(address);
                if (!entry || entry.until <= now) {
                    if (!entry && attempts.size >= 4096) return limited(res);
                    entry = { attempts: 0, until: now + 60000 };
                    attempts.set(address, entry);
                }
                if (++entry.attempts > 20) return limited(res);
            }
            return void roomRequest(req, res, action);
        }
        if (req.method !== "GET" && req.method !== "HEAD") {
            res.writeHead(405);
            return res.end();
        }
        if (path === "/") {
            const target = production ? "https://github.com/gasanovaoksana70-pixel/beatclash/releases/latest/download/BeatClash.apk" : "/play/?src=%2Fapp.js";
            res.writeHead(302, { location: target, "cache-control": "no-store" });
            return res.end();
        }
        const file = files.get(path === "/play/" ? "/play/index.html" : path);
        if (!file) {
            res.writeHead(404);
            return res.end();
        }
        try { sendFile(req, res, file); }
        catch { if (!res.headersSent) res.writeHead(404); res.end(); }
    });
    server.on("close", () => clearInterval(limiter));
    return server;
}

function limited(res) {
    res.writeHead(429, { "content-type": "application/json; charset=utf-8", "retry-after": "60", "cache-control": "no-store" });
    res.end(JSON.stringify({ message: "Слишком много попыток. Подожди минуту." }));
}
