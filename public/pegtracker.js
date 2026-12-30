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
  return {label, status: zone?.name ? 'online' : 'unknown', region: zoneRegion(zone, c.area)};
}

async function readJson(url) {
  const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(10_000)});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

function start() {
  const heading = document.getElementById('location');
  const map = document.getElementById('map');
  const highlight = document.getElementById('zone-highlight');
  if (!heading || !map || !highlight) return;

  let zones, timer, busy = false;
  function render(state) {
    // Don't reannounce unchanged location every poll.
    if (heading.textContent !== state.label) heading.textContent = state.label;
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
    if (busy || document.hidden) return;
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
      if (!document.hidden) timer = setTimeout(refresh, POLL_MS);
    }
  }
  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer);
    if (!document.hidden) void refresh();
  });
  void refresh();
}

if (typeof document !== 'undefined') start();
