// Twenty Sunsets: THE PHONE LINE TO THE SERVER
//
// This file only sends and receives messages. The server decides everything.
// If the connection drops, it keeps trying to come back to the same game.

globalThis.TwentySunsetsOnline = (() => {
'use strict';
const PLACE = 'twenty-sunsets-room';        // where this phone remembers its room, so a refresh doesn't lose the game
const REMEMBER = 2 * 60 * 60 * 1000;        // the server forgets quiet rooms after 2 hours too
const NO_SERVER = 'Can’t reach the game server. Check your internet and try again.';

let ws = null, room = null, tries = 0, retry = 0, beat = 0, lastHeard = 0;
let on = { room() {}, bye() {}, no() {}, lost() {} };   // index.html fills these in

const save = () => { try { localStorage.setItem(PLACE, JSON.stringify({ ...room, when: Date.now() })); } catch { /* private tab */ } };
const forget = () => { room = null; try { localStorage.removeItem(PLACE); } catch { /* private tab */ } };
const saved = () => {
  try {
    const s = JSON.parse(localStorage.getItem(PLACE));
    return s && s.key && Date.now() - s.when < REMEMBER ? { code: s.code, key: s.key } : null;
  } catch { return null; }
};

function hangUp() {
  clearTimeout(retry); clearInterval(beat);
  const old = ws;
  ws = null;
  if (old) { old.onopen = old.onmessage = old.onclose = null; try { old.close(); } catch { /* already closed */ } }
}

function connect(hello) {
  hangUp();
  const line = ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/rooms/' + encodeURIComponent(room.code) + '/ws');
  lastHeard = Date.now();
  line.onopen = () => {
    tries = 0;
    line.send(JSON.stringify(hello));
    // Say "ping" now and then. If nothing comes back, the connection is dead.
    beat = setInterval(() => {
      if (Date.now() - lastHeard > 25_000) return dropped();
      if (line.readyState === 1) line.send('ping');
    }, 10_000);
  };
  line.onmessage = e => {
    lastHeard = Date.now();
    if (e.data === 'pong') return;
    const msg = JSON.parse(e.data);
    if (msg.type === 'welcome') { room.key = msg.key; save(); }
    if (msg.type === 'room') { save(); on.room(msg.room); }
    if (msg.type === 'no') on.no(msg.why);
    if (msg.type === 'bye') { hangUp(); forget(); on.bye(msg.why); }
  };
  line.onclose = dropped;
}

function dropped() {
  hangUp();
  if (!room) return;
  if (!room.key) { forget(); return on.bye(NO_SERVER); }   // we never got in
  on.lost();
  retry = setTimeout(comeBack, Math.min(8000, 500 * 2 ** tries++));
}
function comeBack() { if (room?.key) connect({ type: 'back', key: room.key }); }

// Phones put web pages to sleep. When the game is on screen again, reconnect right away.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && room?.key && (!ws || ws.readyState !== 1 || Date.now() - lastHeard > 15_000)) { tries = 0; comeBack(); }
});

return {
  listen(handlers) { on = handlers; },
  async make(name) {
    let answer;
    try { answer = await (await fetch('/api/rooms', { method: 'POST', body: JSON.stringify({ name }) })).json(); }
    catch { return NO_SERVER; }
    if (!answer.key) return answer.error || NO_SERVER;
    room = { code: answer.code, key: answer.key };
    save(); comeBack();
    return '';
  },
  join(code, name) { room = { code, key: null }; connect({ type: 'join', name }); },
  // After a refresh, go back to the room this phone was in.
  rejoin() { room = saved(); if (room) comeBack(); return !!room; },
  send(msg) { if (ws?.readyState === 1) { ws.send(JSON.stringify(msg)); return true; } return false; },
  leave() { this.send({ type: 'leave' }); const old = ws; ws = null; clearTimeout(retry); clearInterval(beat); forget(); if (old) { old.onmessage = old.onclose = null; setTimeout(() => old.close(), 300); } },
};
})();
