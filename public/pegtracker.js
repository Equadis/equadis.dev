const API = ['localhost', '127.0.0.1'].includes(location.hostname) ? '' : 'https://octometrics.eqvoice.workers.dev';
const CLASSES = {1: 'Warrior', 2: 'Paladin', 3: 'Hunter', 4: 'Rogue', 5: 'Priest', 7: 'Shaman', 8: 'Mage', 9: 'Warlock', 11: 'Druid'};
const form = document.getElementById('filters');
let zones = {}, characters = [], rows = [], loaded = '', loadedAt = 0, selected = null;
// Last zone of each offline character, read from unfiltered history so the date filter cannot hide it.
const lastZones = {}, seen = {};
const soundButton = document.getElementById('sound');
let audio = null, soundOn = localStorage.getItem('pegSound') === 'on';

const el = (tag, text, attrs = {}) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
const svg = (tag, attrs) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
const zoneName = id => id == null ? 'Unknown' : zones[id]?.name ?? `Zone ${id}`;
const when = iso => iso ? new Date(iso).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'}) : '—';
const duration = ms => {
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'under 1 min';
  const d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
  return [d && `${d} d`, h && `${h} h`, m % 60 && `${m % 60} min`].filter(Boolean).join(' ');
};
const faction = name => characters.find(c => c.name === name)?.faction ?? '';
// The date inputs are whole local days.
const range = () => ({
  from: form.elements.from.value ? new Date(form.elements.from.value + 'T00:00:00').getTime() : -Infinity,
  to: form.elements.to.value ? new Date(form.elements.to.value + 'T23:59:59.999').getTime() : Infinity
});
/** An open entry runs only as far as the last time a bot confirmed it. */
const endOf = row => row.to ?? characters.find(c => c.name === row.character)?.checkedAt ?? row.from;
const spent = row => {
  const {from, to} = range();
  return Math.max(0, Math.min(Date.parse(endOf(row)), to) - Math.max(Date.parse(row.from), from));
};

async function json(path) {
  const response = await fetch(API + path, {cache: 'no-store'});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function cards() {
  document.getElementById('cards').replaceChildren(...characters.map(c => {
    const known = c.online !== null && !c.stale;
    const label = !known ? (c.online === null ? 'No data yet' : 'Unknown (tracker not reporting)') : c.online ? 'Online' : 'Offline';
    const card = el('article', null, {class: 'card'});
    const title = el('h2');
    title.append(el('span', null, {class: `dot ${known ? (c.online ? 'online' : 'offline') : ''}`, 'aria-hidden': 'true'}), el('span', c.name, {class: c.faction}));
    const list = el('dl');
    const add = (k, v) => list.append(el('dt', k), el('dd', v));
    add('Status', label);
    if (c.online !== null) {
      const lastZone = c.online ? c.area : lastZones[c.name]?.area;
      add(c.online && known ? 'Location' : 'Last location', zoneName(lastZone));
      add(c.online ? 'In this zone since' : 'Offline since', when(c.since));
      add('Last seen', c.lastSeenAt ? when(c.lastSeenAt) : 'Not seen online yet');
      if (c.level) add('Character', `Level ${c.level} ${CLASSES[c.classId] ?? ''}`);
    }
    card.append(title, list);
    return card;
  }));
}

function historyTable() {
  const oldestFirst = [...rows].reverse(), previous = {}, events = new Map();
  for (const row of oldestFirst) {
    const before = previous[row.character];
    const place = zoneName(row.area);
    let what = row.online ? `In ${place}` : 'Offline';
    if (before && !row.afterGap && before.online !== row.online) what = row.online ? `Logged in: ${place}` : 'Logged out';
    else if (before && !row.afterGap && row.online) what = `Moved to ${place}`;
    if (row.afterGap) what += ' (after a tracking gap)';
    events.set(row, what);
    previous[row.character] = row;
  }
  document.getElementById('history').replaceChildren(...rows.map(row => {
    const tr = el('tr');
    tr.append(el('td', when(row.from)), el('td', row.to ? when(row.to) : 'Now'), el('td', row.character, {class: faction(row.character)}),
      el('td', events.get(row)), el('td', duration(Date.parse(endOf(row)) - Date.parse(row.from))));
    return tr;
  }));
  if (!rows.length) {
    const empty = el('tr');
    empty.append(el('td', 'No history for these filters yet.', {colspan: '5'}));
    document.getElementById('history').append(empty);
  }
}

function totals() {
  const sums = new Map();
  for (const row of rows) {
    if (!row.online) continue;
    const key = `${row.character}|${row.area}`;
    sums.set(key, (sums.get(key) ?? 0) + spent(row));
  }
  document.getElementById('totals').replaceChildren(...[...sums].sort((a, b) => b[1] - a[1]).map(([key, ms]) => {
    const [name, area] = key.split('|');
    const tr = el('tr');
    tr.append(el('td', name, {class: faction(name)}), el('td', zoneName(area)), el('td', duration(ms)));
    return tr;
  }));
}

function zoneDetail() {
  if (selected == null) return;
  const parts = characters.map(c => [c.name, rows.filter(r => r.online && r.area === selected && r.character === c.name).reduce((n, r) => n + spent(r), 0)])
    .filter(([, ms]) => ms > 0).map(([name, ms]) => `${name} ${duration(ms)}`);
  document.getElementById('zone').textContent = `${zoneName(selected)}: ${parts.join(', ') || 'no time recorded in these dates'}`;
}

function maps() {
  const visited = new Set(rows.filter(r => r.online).map(r => r.area));
  const centre = id => {
    const z = zones[id];
    return z?.box ? {map: z.map, x: z.box[0] + z.box[2] / 2, y: z.box[1] + z.box[3] / 2} : null;
  };
  for (const map of [0, 1]) {
    const node = document.getElementById('map' + map);
    // Largest first, so a city drawn inside a zone stays clickable.
    const boxes = Object.entries(zones).filter(([, z]) => z.map === map).sort((a, b) => b[1].box[2] * b[1].box[3] - a[1].box[2] * a[1].box[3]);
    const xs = boxes.flatMap(([, z]) => [z.box[0], z.box[0] + z.box[2]]), ys = boxes.flatMap(([, z]) => [z.box[1], z.box[1] + z.box[3]]);
    node.setAttribute('viewBox', `${Math.min(...xs)} ${Math.min(...ys)} ${Math.max(...xs) - Math.min(...xs)} ${Math.max(...ys) - Math.min(...ys)}`);
    node.replaceChildren(...boxes.map(([id, z]) => {
      const rect = svg('rect', {x: z.box[0], y: z.box[1], width: z.box[2], height: z.box[3], class: visited.has(Number(id)) ? 'visited' : ''});
      const title = svg('title', {});
      title.textContent = z.name;
      rect.append(title);
      rect.addEventListener('click', () => { selected = Number(id); zoneDetail(); });
      return rect;
    }));
    for (const c of characters) {
      const path = rows.filter(r => r.character === c.name && r.online).map(r => centre(r.area)).reverse().filter(p => p?.map === map);
      if (path.length > 1) node.append(svg('polyline', {points: path.map(p => `${p.x},${p.y}`).join(' '), class: c.faction}));
      const here = path.at(-1);
      // Only mark the newest position, and only on the continent it is on.
      const newest = rows.find(r => r.character === c.name && r.online);
      if (here && newest && centre(newest.area)?.map === map) node.append(svg('circle', {cx: here.x, cy: here.y, r: 220, class: c.faction}));
    }
    for (const id of visited) {
      const p = centre(id);
      if (p?.map !== map) continue;
      const label = svg('text', {x: p.x, y: p.y - 320});
      label.textContent = zones[id].name;
      node.append(label);
    }
  }
}

function soundLabel() {
  const blocked = soundOn && audio?.state !== 'running';
  soundButton.textContent = blocked ? 'Click anywhere to enable the warning sound' : soundOn ? 'Warning sound on (click to mute)' : 'Turn warning sound on';
  soundButton.setAttribute('aria-pressed', String(soundOn));
}

/** Browsers only let a page make noise after the visitor has clicked or typed on it. */
async function unlock() {
  audio ??= new AudioContext();
  audio.onstatechange = soundLabel;
  if (audio.state !== 'running') await audio.resume();
  soundLabel();
}

function warn() {
  if (!soundOn || audio?.state !== 'running') return;
  for (let i = 0; i < 6; i++) {
    const tone = audio.createOscillator(), gain = audio.createGain(), at = audio.currentTime + i * 0.25;
    tone.type = 'square';
    tone.frequency.value = i % 2 ? 660 : 990;
    gain.gain.value = 0.1;
    tone.connect(gain).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.2);
  }
}

/** Sounds when a character comes online or changes zone. The first reading only sets the baseline. */
function watch() {
  let alert = false;
  for (const c of characters) {
    if (c.stale) continue;
    const before = seen[c.name];
    if (before && c.online && (!before.online || before.area !== c.area)) alert = true;
    seen[c.name] = {online: c.online, area: c.area};
  }
  if (!alert) return;
  warn();
  const panel = document.getElementById('now');
  panel.classList.remove('alert');
  void panel.offsetWidth;
  panel.classList.add('alert');
}

async function findLastZones() {
  await Promise.all(characters.filter(c => c.online === false && lastZones[c.name]?.since !== c.since).map(async c => {
    const data = await json('/api/peg/history?character=' + encodeURIComponent(c.name));
    lastZones[c.name] = {since: c.since, area: data.history.find(r => r.online)?.area};
  }));
}

/** The banner shows whoever is online; with nobody online, whoever was seen most recently. */
function banner() {
  const online = characters.filter(c => c.online && !c.stale);
  const latest = [...characters].filter(c => c.lastSeenAt).sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt))[0];
  const shown = online.length ? online : latest ? [latest] : [];
  const place = c => zoneName(c.online ? c.area : lastZones[c.name]?.area);
  document.getElementById('where').replaceChildren(...shown.flatMap(c => [
    el('p', place(c), {class: online.length ? 'place live' : 'place'}),
    el('p', `${c.name}: ${online.length ? 'online now' : c.stale ? `tracker not reporting, last seen ${when(c.lastSeenAt)}` : `offline, last seen ${when(c.lastSeenAt)}`}`, {class: 'who'})
  ]));
  if (!shown.length) document.getElementById('where').replaceChildren(el('p', 'Not seen yet', {class: 'place'}));
  document.title = online.length ? `${online.map(place).join(', ')} | PegTracker` : 'PegTracker';
}

function render() {
  banner();
  cards(); historyTable(); totals(); maps(); zoneDetail();
}

async function refresh(force = false) {
  const status = document.getElementById('status');
  try {
    const state = await json('/api/peg/state');
    characters = state.characters;
    watch();
    await findLastZones();
    const params = new URLSearchParams();
    const {from, to} = range();
    if (form.elements.character.value) params.set('character', form.elements.character.value);
    if (Number.isFinite(from)) params.set('from', new Date(from).toISOString());
    if (Number.isFinite(to)) params.set('to', new Date(to).toISOString());
    // History is only fetched again when something moved, or every five minutes.
    const key = params + characters.map(c => `${c.online}${c.area}${c.since}`).join();
    if (force || key !== loaded || Date.now() - loadedAt > 300000) {
      const data = await json('/api/peg/history?' + params);
      rows = data.history;
      document.getElementById('truncated').hidden = !data.truncated;
      loaded = key;
      loadedAt = Date.now();
    }
    render();
    status.textContent = `Updated ${new Date().toLocaleTimeString()}. Zone changes appear within about a minute.`;
  } catch {
    status.textContent = 'Could not reach the tracker. Retrying shortly; anything shown may be out of date.';
  }
}

form.addEventListener('change', () => refresh(true));
form.addEventListener('reset', () => setTimeout(() => refresh(true)));
soundButton.addEventListener('click', async () => {
  // A click on a remembered but still blocked setting enables it; otherwise it toggles.
  soundOn = soundButton.textContent.startsWith('Click') || !soundOn;
  localStorage.setItem('pegSound', soundOn ? 'on' : 'off');
  if (soundOn) { await unlock(); warn(); }
  soundLabel();
});
for (const type of ['pointerdown', 'keydown']) {
  document.addEventListener(type, event => { if (soundOn && event.target !== soundButton) unlock(); });
}
soundLabel();
zones = await (await fetch('/pegtracker-zones.json')).json();
await refresh(true);
// Keeps polling in a background tab, so the warning can still sound.
setInterval(() => refresh(), 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
