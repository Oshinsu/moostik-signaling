// Moostik Combat — serveur de SIGNALING (handshake WebRTC) + matchmaking léger.
// Relaye les messages entre 2 pairs d'une même "room", assigne les rôles host/guest,
// gère un quick-match (file d'attente) et un code de salon (room code). 100% stateless,
// aucune logique de jeu : le jeu tourne en P2P (WebRTC DataChannel) entre les 2 navigateurs.
//
// Déploiement Railway : `npm start`, écoute sur process.env.PORT (TLS/wss géré par Railway).
// HTTP "/" et "/health" répondent 200 (healthcheck Railway). Le WS partage le même port (upgrade).

const http = require("http");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;
const MAX_ROOM = 2;            // 1v1
const HEARTBEAT_MS = 25000;    // ping périodique (garde la connexion + détecte les morts)

// --- HTTP : healthcheck Railway + page d'info ---
const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, queue: queue.length }));
  } else {
    res.writeHead(404); res.end();
  }
});

const wss = new WebSocketServer({ server });

const rooms = new Map();  // roomCode -> [ws, ws]
const queue = [];         // sockets en attente de quick-match

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function roomCode() {
  // code lisible à partager (ex: "K3F9"), sans caractères ambigus
  const a = "ABCDEFGHJKLMNPRSTUVWXYZ23456789";
  let c = "";
  for (let i = 0; i < 4; i++) c += a[Math.floor(Math.random() * a.length)];
  return rooms.has(c) ? roomCode() : c;
}

function pair(code) {
  const peers = rooms.get(code) || [];
  peers.forEach((p, i) => {
    p.room = code;
    // host = 1er arrivé : il crée l'offre WebRTC. Le 2e répond.
    send(p, { t: "matched", code, host: i === 0, peers: peers.length });
  });
}

function leaveRoom(ws) {
  const code = ws.room;
  if (!code || !rooms.has(code)) return;
  const peers = rooms.get(code).filter((p) => p !== ws);
  // prévenir le pair restant que l'autre a quitté
  peers.forEach((p) => send(p, { t: "peer_left" }));
  if (peers.length === 0) rooms.delete(code);
  else rooms.set(code, peers);
  ws.room = null;
}

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.room = null;
  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (raw) => {
    let d;
    try { d = JSON.parse(raw.toString()); } catch { return; }

    if (d.t === "create") {
      // créer un salon privé et renvoyer le code à partager
      const code = roomCode();
      rooms.set(code, [ws]);
      ws.room = code;
      send(ws, { t: "created", code });

    } else if (d.t === "join") {
      // rejoindre un salon par code
      const code = String(d.code || "").toUpperCase();
      const peers = rooms.get(code);
      if (!peers) { send(ws, { t: "error", reason: "room_not_found" }); return; }
      if (peers.length >= MAX_ROOM) { send(ws, { t: "error", reason: "room_full" }); return; }
      peers.push(ws);
      rooms.set(code, peers);
      pair(code);

    } else if (d.t === "queue") {
      // quick-match : apparier avec le prochain en attente
      const other = queue.shift();
      if (other && other.readyState === 1) {
        const code = roomCode();
        rooms.set(code, [other, ws]);
        pair(code);
      } else {
        queue.push(ws);
        send(ws, { t: "queued" });
      }

    } else if (d.t === "signal") {
      // relai du handshake WebRTC (offer/answer/ice) vers l'AUTRE pair du salon
      const peers = rooms.get(ws.room) || [];
      peers.forEach((p) => { if (p !== ws) send(p, { t: "signal", data: d.data }); });

    } else if (d.t === "leave") {
      leaveRoom(ws);
    }
  });

  ws.on("close", () => {
    const i = queue.indexOf(ws);
    if (i >= 0) queue.splice(i, 1);
    leaveRoom(ws);
  });
});

// heartbeat : ferme les connexions mortes, garde les vivantes éveillées
const beat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  });
}, HEARTBEAT_MS);
wss.on("close", () => clearInterval(beat));

server.listen(PORT, () => console.log("Moostik signaling on :" + PORT));
