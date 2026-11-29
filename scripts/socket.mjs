import { WebSocketServer, WebSocket } from "ws";

export function enableSockets(server, findRoom) {
    const sockets = new WebSocketServer({ server, path: "/beatclash-lan/live", maxPayload: 512, perMessageDeflate: false });
    sockets.on("connection", ws => {
        let binding;
        let room;
        let count = 0, since = Date.now();
        const timeout = setTimeout(() => ws.terminate(), 5000);
        ws.on("error", () => ws.terminate());
        ws.on("close", () => { clearTimeout(timeout); binding?.close(); });
        ws.on("message", (data, binary) => {
            try {
                if (binary) return ws.close(1003);
                if (Date.now() - since > 1000) { count = 0; since = Date.now(); }
                if (++count > 120) return ws.close(1008);
                const msg = JSON.parse(data.toString());
                if (!binding) {
                    room = findRoom(msg.code);
                    if (!room || typeof msg.token !== "string") return ws.close(1008);
                    binding = room.state.attach(msg.token, message => {
                        if (ws.readyState !== WebSocket.OPEN) return;
                        if (ws.bufferedAmount > 64 * 1024) return ws.terminate();
                        ws.send(JSON.stringify(message));
                    });
                    clearTimeout(timeout);
                    ws.send('{"type":"connected"}');
                } else if (findRoom(room.state.code) !== room) {
                    ws.close(1008);
                } else if (msg.type === "ping") {
                    ws.send(JSON.stringify({ type: "pong", time: Number(msg.time) }));
                } else {
                    binding.input(msg.mask, msg.action);
                }
            } catch { ws.close(1008); }
        });
    });
    return () => { for (const ws of sockets.clients) ws.terminate(); sockets.close(); };
}
