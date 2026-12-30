import {zoneOutline} from './pegtracker-zone-outlines.js';

const API = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname) ? '' : 'https://octometrics.eqvoice.workers.dev';
const CHARACTER = 'Orkpeger';
const POLL_MS = 30_000;
const STALE_MS = 11 * 60_000;

// Use traced zone outlines on the existing continent map.
export const WORLD_VIEW = [0, 0, 1002, 572];
const CONTINENTS = {
  0: {name: 'Eastern Kingdoms', view: [585, 0, 365, 572]},
  1: {name: 'Kalimdor', view: [160, 0, 380, 572]}
};

export function zoneRegion(zone, area) {
  const continent = CONTINENTS[zone?.map];
  if (!continent) return null;
  const path = zoneOutline(area);
  return path ? {continent: continent.name, view: continent.view, path} : null;
}

export function trackerState(characters, zones, now = Date.now()) {
  const c = Array.isArray(characters)
    ? characters.find(item => item?.name?.toLowerCase() === CHARACTER.toLowerCase())
    : null;
  const checked = Date.parse(c?.checkedAt);
  if (!c || c.stale || !Number.isFinite(checked) || now - checked > STALE_MS || typeof c.online !== 'boolean') {
    return {label: 'UNKNOWN', status: 'unknown', region: null};
  }
  if (!c.online) return {label: 'OFFLINE', status: 'offline', region: null};
  const zone = c.area != null ? zones[c.area] : null;
  const label = zone?.name ?? 'LOCATION UNKNOWN';
  // A confirmed online character is still a detection when the zone is unknown.
  return {label, status: 'online', area: c.area ?? null, region: zoneRegion(zone, c.area)};
}

// The original warning sounds on a login or change of zone, not on every poll.
export function shouldWarn(previous, next) {
  return !!previous && next.status === 'online' &&
    (previous.status !== 'online' || previous.area !== next.area);
}

export function updateWarning(previous, next, soundOn, player) {
  if (next.status !== 'online' || !soundOn) player.stop();
  else if (shouldWarn(previous, next)) player.warn();
}

export function createWarningPlayer(createContext = () => new (globalThis.AudioContext ?? globalThis.webkitAudioContext)()) {
  let audio;
  const tones = new Set();
  function release(entry) {
    if (!tones.delete(entry)) return;
    try { entry.tone.disconnect(); } catch { /* audio context may be closed */ }
    try { entry.gain.disconnect(); } catch { /* audio context may be closed */ }
  }
  function stop() {
    for (const entry of tones) {
      try { entry.tone.stop(); } catch { /* already ended */ }
      release(entry);
    }
  }
  return {
    get running() { return audio?.state === 'running'; },
    async unlock() {
      try {
        audio ??= createContext();
        if (audio.state !== 'running') await audio.resume();
        return audio.state === 'running';
      } catch { return false; }
    },
    warn() {
      if (audio?.state !== 'running') return;
      stop();
      // Restore the original quiet, alternating six-tone warning.
      try {
        const now = audio.currentTime;
        for (let i = 0; i < 6; i++) {
          const tone = audio.createOscillator(), gain = audio.createGain();
          const at = now + i * 0.25;
          const entry = {tone, gain};
          tones.add(entry);
          tone.type = 'square';
          tone.frequency.value = i % 2 ? 660 : 990;
          gain.gain.value = 0.1;
          tone.connect(gain).connect(audio.destination);
          tone.onended = () => release(entry);
          tone.start(at);
          tone.stop(at + 0.2);
        }
      } catch { stop(); /* Audio restrictions must not stop the map from updating. */ }
    },
    stop
  };
}

async function readJson(url) {
  const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(10_000)});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

function start() {
  const heading = document.getElementById('location');
  const label = document.getElementById('location-label');
  const soundButton = document.getElementById('sound');
  const map = document.getElementById('map');
  const highlight = document.getElementById('zone-highlight');
  if (!heading || !label || !soundButton || !map || !highlight) return;

  const player = createWarningPlayer();
  let soundOn = false, unlocking = false, previous = null;
  try { soundOn = localStorage.getItem('pegSound') === 'on'; } catch { /* storage may be disabled */ }
  function soundLabel() {
    const blocked = soundOn && !player.running;
    const text = blocked ? 'Click to enable warning sound' : soundOn ? 'Mute warning sound' : 'Enable warning sound';
    soundButton.textContent = blocked ? '🔈' : soundOn ? '🔊' : '🔇';
    soundButton.title = text;
    soundButton.setAttribute('aria-label', text);
    soundButton.setAttribute('aria-pressed', String(soundOn));
  }
  async function unlock() {
    if (!soundOn || player.running || unlocking) return;
    unlocking = true;
    try {
      const running = await player.unlock();
      // Never play a test alert while offline or after the user muted it.
      if (running && soundOn && previous?.status === 'online') player.warn();
    } finally {
      unlocking = false;
      soundLabel();
    }
  }
  soundButton.addEventListener('click', () => {
    soundOn = !soundOn || !player.running;
    try { localStorage.setItem('pegSound', soundOn ? 'on' : 'off'); } catch { /* storage may be disabled */ }
    if (soundOn) void unlock();
    else player.stop();
    soundLabel();
  });
  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, event => {
      if (event.target !== soundButton) void unlock();
    });
  }
  soundLabel();

  let zones, timer, busy = false;
  function render(state) {
    updateWarning(previous, state, soundOn, player);
    previous = state;
    // Don't reannounce unchanged location every poll.
    if (label.textContent !== state.label) label.textContent = state.label;
    heading.dataset.state = state.status;
    document.title = state.status === 'online' ? state.label + ' | PegTracker' : 'PegTracker';
    const region = state.region;
    const view = region?.view ?? WORLD_VIEW;
    map.setAttribute('viewBox', view.join(' '));
    map.setAttribute('width', String(view[2]));
    map.setAttribute('height', String(view[3]));
    map.style.setProperty('--map-ratio', String(view[2] / view[3]));
    map.setAttribute('aria-label', region ? region.continent + ' map; approximate zone: ' + state.label : 'Azeroth map; no current location highlighted');
    if (!region) {
      highlight.setAttribute('visibility', 'hidden');
      highlight.removeAttribute('d');
      return;
    }
    highlight.setAttribute('d', region.path);
    highlight.setAttribute('visibility', 'visible');
  }

  async function refresh() {
    clearTimeout(timer);
    if (busy) return;
    busy = true;
    try {
      if (!zones) zones = await readJson('/pegtracker-zones.json');
      const state = await readJson(API + '/api/peg/state');
      render(trackerState(state.characters, zones));
    } catch {
      // Never leave a stale red highlight visible after a failed live check.
      render({label: 'UNKNOWN', status: 'unknown', region: null});
    } finally {
      busy = false;
      // Keep watching from a background tab so the warning can still sound.
      timer = setTimeout(refresh, POLL_MS);
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refresh();
  });
  void refresh();
}

if (typeof document !== 'undefined') start();
