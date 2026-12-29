const API = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname) ? '' : 'https://octometrics.eqvoice.workers.dev';
const CHARACTER = 'Orkpeger';
const POLL_MS = 30_000;
const STALE_MS = 11 * 60_000;

// Read the same world-coordinate boxes as the previous tracker. These transforms
// are calibrated to the two continents in the supplied overview map. The red
// region represents a reported zone, not an exact character coordinate or polygon.
export const WORLD_VIEW = [0, 25, 1731, 1105];
const CONTINENTS = {
  0: {name: 'Eastern Kingdoms', view: [1060, 25, 620, 1015], origin: [1340, 347], scale: [.043, .0405]},
  1: {name: 'Kalimdor', view: [65, 25, 610, 1040], origin: [289, 578], scale: [.0412, .0433]}
};

export function zoneRegion(zone) {
  const continent = CONTINENTS[zone?.map];
  if (!continent || !Array.isArray(zone.box) || zone.box.length !== 4 || !zone.box.every(Number.isFinite)) return null;
  const [x, y, width, height] = zone.box;
  if (width <= 0 || height <= 0) return null;
  const [sx, sy] = continent.scale;
  const cx = continent.origin[0] + (x + width / 2) * sx;
  const cy = continent.origin[1] + (y + height / 2) * sy;
  const [vx, vy, vw, vh] = continent.view;
  // Never claim a location on the cropped map if the zone is outside it.
  if (cx < vx || cx > vx + vw || cy < vy || cy > vy + vh) return null;
  return {
    continent: continent.name, view: continent.view, cx, cy,
    rx: Math.max(8, Math.min(width * sx * .36, 84)),
    ry: Math.max(8, Math.min(height * sy * .36, 72)),
  };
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
  return {label, status: zone?.name ? 'online' : 'unknown', region: zoneRegion(zone)};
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
      return;
    }
    for (const key of ['cx', 'cy', 'rx', 'ry']) highlight.setAttribute(key, String(region[key]));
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
