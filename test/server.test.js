// This starts the real server on this computer and connects pretend phones to it.
// It takes a few seconds: npm run test:server
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8799, HTTP = `http://127.0.0.1:${PORT}`;
const folder = mkdtempSync(join(tmpdir(), 'sunsets-'));
let server, log = '';
const start = async () => {
  server = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--ip', '127.0.0.1', '--persist-to', folder],
    { detached: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
  for (const out of [server.stdout, server.stderr]) out.on('data', d => { log += d; });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(HTTP + '/')).ok) return; } catch { /* not ready yet */ }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('The server didn’t start:\n' + log);
};
const stop = () => new Promise(done => { server.once('exit', done); process.kill(-server.pid, 'SIGTERM'); });
before(start, { timeout: 70_000 });
after(async () => { await stop(); rmSync(folder, { recursive: true, force: true }); });

// A pretend phone
async function phone(code, hello) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/rooms/${code}/ws`);
  const me = { ws, room: null, key: null, bye: null, no: null, send: x => ws.send(JSON.stringify(x)), play: (action, choice) => me.send({ type: 'play', action, choice }) };
  const watchers = new Set();
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'room') me.room = msg.room;
    if (msg.type === 'welcome') me.key = msg.key;
    if (msg.type === 'bye') me.bye = msg.why;
    if (msg.type === 'no') me.no = msg.why;
    for (const w of watchers) w();
  };
  me.until = (check, what) => new Promise((yes, fail) => {
    const look = () => { if (check(me)) { clearTimeout(t); watchers.delete(look); yes(me); } };
    const t = setTimeout(() => { watchers.delete(look); fail(new Error('waited too long for: ' + what)); }, 9000);
    watchers.add(look); look();
  });
  await new Promise((yes, fail) => { ws.onopen = yes; ws.onerror = () => fail(new Error('could not connect')); });
  if (hello) me.send(hello);
  return me;
}
const makeRoom = async name => (await fetch(HTTP + '/api/rooms', { method: 'POST', body: JSON.stringify({ name }) })).json();

test('the server also sends out the game itself', async () => {
  assert.match(await (await fetch(HTTP + '/')).text(), /Twenty Sunsets/);
  assert.equal((await fetch(HTTP + '/art/wood.png')).status, 200);
  assert.equal((await fetch(HTTP + '/api/nothing')).status, 404);
});
test('the server’s own files are not on the website', async () => {
  for (const f of ['/server/worker.js', '/wrangler.jsonc', '/package.json', '/.git/config']) assert.equal((await fetch(HTTP + f)).status, 404, f);
});
test('other websites can’t use the server', async () => {
  assert.equal((await fetch(HTTP + '/api/rooms', { method: 'POST', body: '{"name":"Ann"}', headers: { Origin: 'https://example.com' } })).status, 403);
});
test('a wrong code, or a silly message, gets a polite goodbye', async () => {
  const lost = await phone('PALM-0000', { type: 'join', name: 'Ann' });
  await lost.until(p => p.bye, 'goodbye');
  assert.match(lost.bye, /no room/);
  const { code } = await makeRoom('Ann');
  const rude = await phone(code);
  rude.ws.send('{{{');
  await rude.until(p => p.bye, 'goodbye');
  const fake = await phone(code, { type: 'back', key: 'guess' });
  await fake.until(p => p.bye, 'goodbye');
});
test('two phones play together, one drops out and comes back, and the server restarts', async () => {
  const { code, key } = await makeRoom('Ann');
  assert.match(code, /^[A-Z]{4,8}-\d{4}$/);
  let ann = await phone(code, { type: 'back', key });
  await ann.until(p => p.room, 'the room');
  const bo = await phone(code.toLowerCase(), { type: 'join', name: 'Bo' });
  await bo.until(p => p.room, 'the room');
  assert.equal(bo.room.letIn, false);
  await ann.until(p => p.room.people.length === 2, 'Bo to knock');
  ann.send({ type: 'letIn', id: ann.room.people[1].id });
  await bo.until(p => p.room.letIn, 'being let in');
  ann.send({ type: 'start' });
  await bo.until(p => p.room.stage === 'turning', 'turning phones');
  ann.send({ type: 'turned' }); bo.send({ type: 'turned' });
  await Promise.all([ann, bo].map(p => p.until(p => p.room.stage === 'playing', 'the game')));

  bo.play('roll');
  await bo.until(p => p.no, 'a no');
  assert.match(bo.no, /not your turn/);
  ann.play('roll');
  await Promise.all([ann, bo].map(p => p.until(p => p.room.game.rolled.length === 1, 'Ann’s roll')));
  assert.deepEqual(bo.room.game.players, ann.room.game.players, 'both phones see the same thing');

  ann.ws.close();
  await bo.until(p => p.room.people[0].online === false, 'Ann to go');
  ann = await phone(code, { type: 'back', key });
  await ann.until(p => p.room, 'the room');
  assert.equal(ann.room.game.rolled.length, 1);

  const before = ann.room.game.players;
  await stop(); await start();   // like Cloudflare restarting
  ann = await phone(code, { type: 'back', key });
  await ann.until(p => p.room, 'the room');
  assert.deepEqual(ann.room.game.players, before, 'the game was remembered');
  ann.play('roll');
  await ann.until(p => p.room.game.step === 'build', 'the second roll');
  ann.send({ type: 'leave' });
  await ann.until(p => p.bye, 'goodbye');
});
test('a phone that sends far too much gets cut off', async () => {
  const { code, key } = await makeRoom('Ann');
  const ann = await phone(code, { type: 'back', key });
  for (let i = 0; i < 60; i++) ann.send({ type: 'ready' });
  await ann.until(p => p.bye, 'goodbye');
  assert.match(ann.bye, /Slow down/);
});
// Keep this one last, because it uses up the limit.
test('one home can’t make rooms without stopping', async () => {
  const answers = [];
  for (let i = 0; i < 25; i++) answers.push(await fetch(HTTP + '/api/rooms', { method: 'POST', body: '{"name":"Ann"}' }));
  const no = answers.find(a => a.status === 429);
  assert.ok(no, 'nobody was told to wait');
  assert.match((await no.json()).error, /Wait a minute/);
  assert.equal((await fetch(HTTP + '/')).status, 200, 'the game itself still opens');
});
