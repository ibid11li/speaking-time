// Speaking Time server: serves the website, pairs random people, and passes call
// setup messages between them. The voice itself goes directly between the
// two browsers (WebRTC), not through this server.

const path = require("path");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");
const TOPICS = require("./topics");

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const REPORTS_TO_BAN = 3;            // reports from different people
const BAN_MS = 24 * 60 * 60 * 1000;  // 24 hours
const SKIP_MEMORY_MS = 3 * 60 * 1000; // don't re-pair after a skip for 3 min

// ---------- tiny JSON storage ----------
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
function load(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), "utf8")); }
  catch { return fallback; }
}
function save(name, value) {
  try { fs.writeFileSync(path.join(DATA_DIR, name), JSON.stringify(value, null, 2)); }
  catch (e) { console.error("save failed", name, e.message); }
}
const reports = load("reports.json", []);   // [{from, against, reason, at, name}]
const ratings = load("ratings.json", {});   // clientId -> {sum, count}
const bans = load("bans.json", {});         // clientId -> until (ms)

function isBanned(clientId) {
  const until = bans[clientId];
  if (!until) return false;
  if (Date.now() > until) { delete bans[clientId]; save("bans.json", bans); return false; }
  return true;
}
function ratingOf(clientId) {
  const r = ratings[clientId];
  if (!r || r.count < 3) return null; // only show after 3 ratings
  return Math.round((r.sum / r.count) * 10) / 10;
}

// ---------- web server ----------
const app = express();
app.use(express.static(path.join(__dirname, "public")));

const iceServers = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
if (process.env.TURN_URL) {
  iceServers.push({
    urls: process.env.TURN_URL.split(","),
    username: process.env.TURN_USERNAME || "",
    credential: process.env.TURN_PASSWORD || ""
  });
}
app.get("/api/config", (req, res) => res.json({ iceServers }));

const server = http.createServer(app);
const io = new Server(server);

// ---------- matchmaking ----------
let waiting = [];               // sockets waiting for a partner
const partnerOf = new Map();    // socket.id -> partner socket
const recentSkips = new Map();  // "a|b" -> time
// Keeping calls alive: the voice goes directly between the two browsers, so a short
// drop of the connection to this server (bad network, or the server restarting
// during an update) should not end the call. We wait a little for the person to come back.
const GRACE_MS = 20_000;
const lost = new Map();     // "room|clientId" -> {timer, partner, data}  (person dropped, server still up)
const orphans = new Map();  // room -> {socket, timer}  (people coming back after a server restart)

const hid = id => crypto.createHash("sha256").update("st:" + id).digest("hex").slice(0, 16);
const pairKey = (a, b) => [a, b].sort().join("|");
function randomTopic(except) {
  let t;
  do { t = TOPICS[Math.floor(Math.random() * TOPICS.length)]; } while (TOPICS.length > 1 && t === except);
  return t;
}
// Send the "online now" number to everyone at most once every 3 seconds.
// (Sending it on every join/leave meant N people x N messages, which gets slow fast.)
let countTimer = null;
function broadcastCount() {
  if (countTimer) return;
  countTimer = setTimeout(() => {
    countTimer = null;
    io.emit("online", { online: io.engine.clientsCount, waiting: waiting.length });
  }, 3000);
}
function removeFromQueue(socket) {
  waiting = waiting.filter(s => s.id !== socket.id);
}
function canPair(a, b) {
  if (a.id === b.id) return false;
  if (a.data.clientId === b.data.clientId) return false;
  // "same gender only": both people must fit each other's choice
  if (a.data.pref === "same" && (!b.data.gender || b.data.gender !== a.data.gender)) return false;
  if (b.data.pref === "same" && (!a.data.gender || a.data.gender !== b.data.gender)) return false;
  if ((a.data.blocked || []).includes(b.data.hid)) return false;
  if ((b.data.blocked || []).includes(a.data.hid)) return false;
  const t = recentSkips.get(pairKey(a.data.clientId, b.data.clientId));
  if (t && Date.now() - t < SKIP_MEMORY_MS) return false;
  return true;
}
function tryMatch(socket) {
  const other = waiting.find(s => s.connected && canPair(socket, s));
  if (!other) {
    if (!waiting.some(s => s.id === socket.id)) waiting.push(socket);
    socket.emit("waiting");
    broadcastCount();
    return;
  }
  removeFromQueue(other);
  removeFromQueue(socket);
  partnerOf.set(socket.id, other);
  partnerOf.set(other.id, socket);
  const room = crypto.randomUUID();
  if (stats.day) stats.calls++;
  socket.data.room = other.data.room = room;
  const topic = randomTopic();
  socket.data.lastTopic = other.data.lastTopic = topic;
  other.emit("matched", {
    partner: { name: socket.data.name, rating: ratingOf(socket.data.clientId) },
    polite: false, topic, room
  });
  socket.emit("matched", {
    partner: { name: other.data.name, rating: ratingOf(other.data.clientId) },
    polite: true, topic, room
  });
  socket.data.lastPartner = other.data.clientId;
  other.data.lastPartner = socket.data.clientId;
  broadcastCount();
}
function endCall(socket, reason) {
  const partner = partnerOf.get(socket.id);
  partnerOf.delete(socket.id);
  socket.data.room = null;
  if (partner) {
    partnerOf.delete(partner.id);
    partner.data.room = null;
    partner.emit("partner-left", { reason });
  }
  return partner;
}
function link(a, b, room) {
  partnerOf.set(a.id, b); partnerOf.set(b.id, a);
  a.data.room = b.data.room = room;
  a.data.lastPartner = b.data.clientId;
  b.data.lastPartner = a.data.clientId;
}

const pickGender = g => (g === "m" || g === "f" ? g : null);
const pickPref = (p, g) => (p === "same" && g ? "same" : "any");

// simple daily numbers (who used the site today), shown at /stats?key=STATS_KEY
let stats = { day: "", joins: 0, people: new Set(), sameGender: new Set(), men: new Set(), women: new Set(), calls: 0 };
function countJoin(d) {
  const day = new Date().toISOString().slice(0, 10);
  if (stats.day !== day) stats = { day, joins: 0, people: new Set(), sameGender: new Set(), men: new Set(), women: new Set(), calls: 0 };
  stats.joins++;
  stats.people.add(d.clientId);
  if (d.pref === "same") stats.sameGender.add(d.clientId);
  if (d.gender === "m") stats.men.add(d.clientId);
  if (d.gender === "f") stats.women.add(d.clientId);
}
app.get("/stats", (req, res) => {
  if (!process.env.STATS_KEY || req.query.key !== process.env.STATS_KEY) return res.status(404).send("Not found");
  res.json({
    day: stats.day + " (UTC)", onlineNow: io.engine.clientsCount, waitingNow: waiting.length,
    peopleToday: stats.people.size, men: stats.men.size, women: stats.women.size,
    sameGenderOnly: stats.sameGender.size, searchesToday: stats.joins, callsToday: stats.calls
  });
});

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);

io.on("connection", socket => {
  broadcastCount();
  let msgCount = 0;
  const msgTimer = setInterval(() => { msgCount = 0; }, 10_000);
  const tooMany = () => ++msgCount > 400;

  socket.on("join", ({ name, clientId, blocked, gender, pref } = {}) => {
    if (tooMany()) return;
    socket.data.name = clean(name, 20) || "Guest";
    socket.data.gender = pickGender(gender);
    socket.data.pref = pickPref(pref, socket.data.gender);
    socket.data.clientId = clean(clientId, 64) || socket.id;
    socket.data.hid = hid(socket.data.clientId);
    socket.data.blocked = Array.isArray(blocked) ? blocked.slice(0, 200).map(b => clean(b, 64)) : [];
    if (isBanned(socket.data.clientId)) return socket.emit("banned");
    if (partnerOf.has(socket.id)) return;
    countJoin(socket.data);
    tryMatch(socket);
  });

  // a person in a call reconnected to the server (their call kept going in the browser)
  socket.on("resume", ({ room, clientId, name, blocked, gender, pref } = {}) => {
    if (tooMany()) return;
    room = clean(room, 64); clientId = clean(clientId, 64);
    if (!room || !clientId || partnerOf.has(socket.id)) return;
    socket.data.name = clean(name, 20) || "Guest";
    socket.data.gender = pickGender(gender);
    socket.data.pref = pickPref(pref, socket.data.gender);
    socket.data.clientId = clientId;
    socket.data.hid = hid(clientId);
    socket.data.blocked = Array.isArray(blocked) ? blocked.slice(0, 200).map(b => clean(b, 64)) : [];

    // case 1: the server stayed up and the partner is still here
    const key = room + "|" + clientId;
    const l = lost.get(key);
    if (l) {
      clearTimeout(l.timer); lost.delete(key);
      if (l.partner.connected && partnerOf.get(l.partner.id) === l.old) {
        link(socket, l.partner, room);
        socket.emit("resumed");
        return;
      }
    }
    // case 2: the server restarted (or both dropped): wait for the other person to come back too
    const o = orphans.get(room);
    if (o && o.socket.connected && o.socket.data.clientId !== clientId && !partnerOf.has(o.socket.id)) {
      clearTimeout(o.timer); orphans.delete(room);
      link(socket, o.socket, room);
      socket.emit("resumed"); o.socket.emit("resumed");
      broadcastCount();
      return;
    }
    socket.data.room = room;
    const timer = setTimeout(() => {
      if (orphans.get(room)?.socket === socket) orphans.delete(room);
      if (!partnerOf.has(socket.id) && socket.connected) {
        socket.data.room = null;
        socket.emit("partner-left", { reason: "disconnect" });
      }
    }, GRACE_MS);
    orphans.set(room, { socket, timer });
  });

  socket.on("cancel", () => { removeFromQueue(socket); broadcastCount(); });

  socket.on("signal", data => {
    if (tooMany()) return;
    const p = partnerOf.get(socket.id);
    if (p) p.emit("signal", data);
  });

  socket.on("new-topic", () => {
    if (tooMany()) return;
    const p = partnerOf.get(socket.id);
    if (!p) return;
    const topic = randomTopic(socket.data.lastTopic);
    socket.data.lastTopic = p.data.lastTopic = topic;
    socket.emit("topic", { topic, by: "you" });
    p.emit("topic", { topic, by: "partner" });
  });

  // camera: each person turns their own camera on or off; we tell the partner
  socket.on("video-state", ({ on } = {}) => {
    if (tooMany()) return;
    const p = partnerOf.get(socket.id);
    if (p) p.emit("video-state", { on: !!on });
  });

  socket.on("leave", ({ reason } = {}) => {
    const p = endCall(socket, reason === "skip" ? "skip" : "end");
    if (p && reason === "skip") recentSkips.set(pairKey(socket.data.clientId, p.data.clientId), Date.now());
    broadcastCount();
  });

  socket.on("rate", ({ stars } = {}) => {
    const target = socket.data.lastPartner;
    const s = Number(stars);
    if (!target || !(s >= 1 && s <= 5)) return;
    const r = ratings[target] || { sum: 0, count: 0 };
    r.sum += Math.round(s); r.count += 1;
    ratings[target] = r;
    socket.data.lastPartner = null; // one rating per call
    save("ratings.json", ratings);
  });

  socket.on("report", ({ reason } = {}) => {
    const p = partnerOf.get(socket.id);
    const against = p ? p.data.clientId : socket.data.lastPartner;
    if (!against) return;
    reports.push({
      from: socket.data.clientId, against, name: p ? p.data.name : "",
      reason: clean(reason, 200), at: new Date().toISOString()
    });
    save("reports.json", reports);
    const since = Date.now() - BAN_MS;
    const reporters = new Set(reports
      .filter(r => r.against === against && Date.parse(r.at) > since)
      .map(r => r.from));
    if (reporters.size >= REPORTS_TO_BAN) {
      bans[against] = Date.now() + BAN_MS;
      save("bans.json", bans);
    }
    const blockedId = hid(against);
    socket.data.blocked = [...(socket.data.blocked || []), blockedId];
    socket.emit("blocked-id", { id: blockedId });
    if (p) endCall(socket, "end");
    broadcastCount();
  });

  socket.on("disconnect", () => {
    clearInterval(msgTimer);
    removeFromQueue(socket);
    const p = partnerOf.get(socket.id);
    const room = socket.data.room;
    if (p && room) {
      // don't end the call yet: give this person a few seconds to reconnect
      partnerOf.delete(socket.id);
      const key = room + "|" + socket.data.clientId;
      const timer = setTimeout(() => {
        lost.delete(key);
        if (partnerOf.get(p.id) === socket) {
          partnerOf.delete(p.id);
          p.data.room = null;
          p.emit("partner-left", { reason: "disconnect" });
        }
      }, GRACE_MS);
      lost.set(key, { timer, partner: p, old: socket });
    } else {
      endCall(socket, "disconnect");
    }
    const o = orphans.get(room);
    if (o && o.socket === socket) { clearTimeout(o.timer); orphans.delete(room); }
    broadcastCount();
  });
});

// clean old skip records
setInterval(() => {
  const now = Date.now();
  for (const [k, t] of recentSkips) if (now - t > SKIP_MEMORY_MS) recentSkips.delete(k);
}, 60_000);

server.listen(PORT, () => {
  console.log(`Speaking Time is running: http://localhost:${PORT}`);
});
