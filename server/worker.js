// Twenty Sunsets: THE SERVER
//
// This runs on Cloudflare. The game's files in /public are sent to phones as they are.
// Anything that starts with /api/ comes here:
//
//   POST /api/rooms            make a room, and get back its code
//   GET  /api/rooms/CODE/ws    open a live connection to a room
//
// Each room is its own little computer, called a Durable Object. It keeps the room's
// real game, and tells every phone whenever something changes.

import { DurableObject } from 'cloudflare:workers';
import { createRoom, askToJoin, setOnline, request, tick, viewFor } from './room.js';

const WORDS = ['PALM', 'SAND', 'WAVE', 'FISH', 'CRAB', 'REEF', 'TIDE', 'SHELL', 'BEACH', 'MANGO', 'CORAL', 'LAGOON',
  'TURTLE', 'PARROT', 'ISLAND', 'SUNSET', 'MONKEY', 'DOLPHIN', 'COCONUT', 'PELICAN'];
const CODE = /^[A-Z]{4,8}-\d{4}$/;
const ROOM_LIFE = 2 * 60 * 60 * 1000;   // a quiet room is deleted after 2 hours
const BIGGEST_MESSAGE = 500;
const MOST_MESSAGES = 40;               // in 10 seconds, from one phone

// A fair random number from 0 up to 1
const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const pick = list => list[Math.floor(rng() * list.length)];
const reply = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

// Who is knocking? Phones on the same Wi-Fi usually count as one home. Newer internet addresses
// (the ones with colons) come in huge bunches, so the first half stands for the whole home.
function homeOf(ip) {
  if (!ip?.includes(':')) return ip || 'unknown';
  const [front, back] = ip.split('::'), parts = front ? front.split(':') : [];
  if (back !== undefined) while (parts.length < 4) parts.push('0');
  return parts.slice(0, 4).map(p => parseInt(p, 16).toString(16)).join(':');
}
const allowed = async (limit, req) => (await limit.limit({ key: homeOf(req.headers.get('CF-Connecting-IP')) })).success;

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);

    // Only our own web page may talk to the server.
    const origin = req.headers.get('Origin');
    if (origin && origin !== url.origin) return reply({ error: 'Not allowed' }, 403);

    if (path === '/api/rooms' && req.method === 'POST') {
      let name;
      try { name = JSON.parse((await req.text()).slice(0, BIGGEST_MESSAGE)).name; } catch { return reply({ error: 'Pick a name first!' }, 400); }
      if (!await allowed(env.MAKE_LIMIT, req)) return reply({ error: 'That’s a lot of rooms! Wait a minute, then try again.' }, 429);
      for (let tries = 0; tries < 5; tries++) {
        const code = pick(WORDS) + '-' + (1000 + Math.floor(rng() * 9000));
        const made = await env.ROOMS.getByName(code).create(code, name);
        if (made.error) return reply(made, 400);
        if (made.key) return reply({ code, key: made.key });
      }
      return reply({ error: 'Couldn’t make a room. Try again!' }, 503);
    }

    const room = path.match(/^\/api\/rooms\/([^/]+)\/ws$/);
    if (room && req.headers.get('Upgrade') === 'websocket') {
      const code = room[1].toUpperCase();
      if (!CODE.test(code)) return reply({ error: 'That code doesn’t look right.' }, 400);
      if (!await allowed(env.JOIN_LIMIT, req)) return reply({ error: 'Too many tries. Wait a minute, then try again.' }, 429);
      return env.ROOMS.getByName(code).fetch(req);
    }
    return reply({ error: 'Not found' }, 404);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.counts = new Map();   // how many messages each phone has sent lately
    // Answer "ping" with "pong" without waking the room up
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.room = await ctx.storage.get('room') || null; });
  }

  // Make the room, unless this code is already being used.
  async create(code, name) {
    if (this.room) return {};
    const key = crypto.randomUUID(), made = createRoom(code, name, key);
    if (made.error) return { error: made.error };
    this.room = made.room;
    await this.save();
    return { key };
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: 0 });   // 0 means we don't know who this is yet
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, text) {
    if (this.tooMany(ws) || typeof text !== 'string' || text.length > BIGGEST_MESSAGE) return this.hangUp(ws, 'Too much at once. Slow down!');
    let msg;
    try { msg = JSON.parse(text); } catch { return this.hangUp(ws, 'That message didn’t make sense.'); }
    if (!this.room) return this.hangUp(ws, 'There’s no room with that code.');

    const { id } = ws.deserializeAttachment(), now = Date.now();
    if (!id) return this.hello(ws, msg, now);
    tick(this.room, now, rng);   // in case time ran out just before this arrived
    const why = request(this.room, id, msg, now, rng);
    if (why) this.send(ws, { type: 'no', why });
    await this.save();
    this.tellEveryone();
  }

  // The first message says who you are: someone new, or someone coming back with their secret key.
  async hello(ws, msg, now) {
    let person;
    if (msg?.type === 'back') {
      person = typeof msg.key === 'string' && this.room.people.find(p => p.key === msg.key && !p.left);
      if (!person) return this.hangUp(ws, 'You’re not in this room anymore.');
      for (const old of this.socketsOf(person.id)) this.hangUp(old, 'You opened the game somewhere else.');
    } else if (msg?.type === 'join') {
      const asked = askToJoin(this.room, msg.name, crypto.randomUUID());
      if (asked.error) return this.hangUp(ws, asked.error);
      person = asked.person;
    } else return this.hangUp(ws, 'Say hello first.');
    ws.serializeAttachment({ id: person.id });
    setOnline(this.room, person.id, true, now);
    this.send(ws, { type: 'welcome', key: person.key });
    await this.save();
    this.tellEveryone();
  }

  async webSocketClose(ws) { await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) {
    this.counts.delete(ws);
    const { id } = ws.deserializeAttachment() || {};
    ws.serializeAttachment({ id: 0 });
    if (!id || !this.room || this.socketsOf(id).length) return;
    setOnline(this.room, id, false, Date.now());
    await this.save();
    this.tellEveryone();
  }

  // The alarm clock: time ran out on something, or the room has been quiet for a long time.
  async alarm() {
    if (!this.room) return;
    const now = Date.now();
    if (now >= this.room.expires) { this.room.closed = true; return this.save(); }
    if (tick(this.room, now, rng)) this.tellEveryone();
    await this.save(false);
  }

  // Remember the room, so nothing is lost if Cloudflare restarts it.
  async save(busy = true) {
    const room = this.room;
    if (room.closed) {
      this.room = null;
      for (const ws of this.ctx.getWebSockets()) this.hangUp(ws, 'This room is closed.');
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();   // names and all
      return;
    }
    if (busy) room.expires = Date.now() + ROOM_LIFE;
    await this.ctx.storage.put('room', room);
    await this.ctx.storage.setAlarm(Math.min(room.expires, room.clock?.at ?? Infinity));
  }

  tellEveryone() {
    if (!this.room) return;
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const { id } = ws.deserializeAttachment() || {};
      if (!id) continue;
      const room = viewFor(this.room, id, now);
      if (room) this.send(ws, { type: 'room', room });
      else this.hangUp(ws, 'You’re not in this room anymore.');
    }
  }
  socketsOf(id) { return this.ctx.getWebSockets().filter(ws => ws.readyState === 1 && ws.deserializeAttachment()?.id === id); }
  send(ws, data) { try { ws.send(JSON.stringify(data)); } catch { /* this phone just left */ } }
  hangUp(ws, why) {
    this.send(ws, { type: 'bye', why });
    ws.serializeAttachment({ id: 0 });
    try { ws.close(1000, 'bye'); } catch { /* already closed */ }
  }
  tooMany(ws) {
    const now = Date.now(), c = this.counts.get(ws);
    if (!c || now - c.since > 10_000) { this.counts.set(ws, { since: now, n: 1 }); return false; }
    return ++c.n > MOST_MESSAGES;
  }
}
