import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_VIEW, zoneRegion, trackerState, shouldWarn, updateWarning, createWarningPlayer} from '../public/pegtracker.js';
import {outlinedAreas, zoneOutline} from '../public/pegtracker-zone-outlines.js';
import {readFileSync} from 'node:fs';

const now = Date.parse('2026-12-29T22:50:00Z');
const checkedAt = new Date(now).toISOString();
const ork = (overrides = {}) => ({name: 'Orkpeger', online: true, area: 14, checkedAt, stale: false, ...overrides});
const elf = {name: 'Elfpegger', online: true, area: 12, checkedAt, stale: false};
const zones = {14: {name: 'Durotar', map: 1, box: [1962,-1808,5288,3525]}, 12: {name: 'Elwynn Forest', map: 0, box: [-1535,7940,3471,2315]}, 999: {name: 'Dungeon'}};

test('only Orkpeger controls the location and continent', () => {
  const state = trackerState([elf, ork()], zones, now);
  assert.equal(state.label, 'Durotar');
  assert.equal(state.region.continent, 'Kalimdor');
  assert.equal(trackerState([elf, ork({area: 12})], zones, now).region.continent, 'Eastern Kingdoms');
});

test('offline removes the highlight, even if another character is online', () => {
  assert.deepEqual(trackerState([elf, ork({online: false})], zones, now), {label: 'OFFLINE', status: 'offline', region: null});
});

test('no data and stale data never claim a live location', () => {
  const expected = {label: 'UNKNOWN', status: 'unknown', region: null};
  for (const characters of [[elf], [ork({online: null})], [ork({stale: true})], [ork({checkedAt: new Date(now - 12 * 60_000).toISOString()})]]) {
    assert.deepEqual(trackerState(characters, zones, now), expected);
  }
});

test('an unmapped but named instance remains a location without a guess', () => {
  const state = trackerState([ork({area: 999})], zones, now);
  assert.equal(state.label, 'Dungeon');
  assert.equal(state.region, null);
});

test('a confirmed online Orkpeger still triggers warnings if the location is unknown', () => {
  const state = trackerState([ork({area: 123456})], zones, now);
  assert.equal(state.label, 'LOCATION UNKNOWN');
  assert.equal(state.status, 'online');
  assert.equal(state.region, null);
});

test('warning triggers on login or movement, never on every poll or another character', () => {
  const online = trackerState([ork()], zones, now);
  const offline = trackerState([elf, ork({online: false})], zones, now);
  const moved = trackerState([ork({area: 12})], zones, now);
  const stale = trackerState([elf, ork({stale: true})], zones, now);
  assert.equal(shouldWarn(null, online), false);
  assert.equal(shouldWarn(offline, online), true);
  assert.equal(shouldWarn(online, online), false);
  assert.equal(shouldWarn(online, moved), true);
  assert.equal(shouldWarn(online, offline), false);
  assert.equal(shouldWarn(online, stale), false);
  assert.equal(shouldWarn(offline, trackerState([elf], zones, now)), false);
  const calls = [];
  const player = {warn: () => calls.push('warn'), stop: () => calls.push('stop')};
  updateWarning(offline, online, true, player);
  updateWarning(online, online, true, player);
  updateWarning(online, moved, true, player);
  updateWarning(moved, offline, true, player);
  updateWarning(online, stale, true, player);
  updateWarning(offline, online, false, player);
  assert.deepEqual(calls, ['warn', 'warn', 'stop', 'stop', 'stop']);
});

test('original warning tones play only after unlock and all queued tones can be cancelled', async () => {
  const tones = [], gains = [];
  const audio = {
    state: 'suspended', currentTime: 4, destination: {},
    async resume() { this.state = 'running'; },
    createOscillator() {
      const tone = {frequency: {}, stops: [], connect: gain => gain, disconnect() { this.disconnected = true; }, start(at) { this.started = at; }, stop(at) { this.stops.push(at); }};
      tones.push(tone);
      return tone;
    },
    createGain() {
      const gain = {gain: {}, connect() {}, disconnect() { this.disconnected = true; }};
      gains.push(gain);
      return gain;
    }
  };
  const player = createWarningPlayer(() => audio);
  player.warn();
  assert.equal(tones.length, 0);
  assert.equal(await player.unlock(), true);
  player.warn();
  assert.equal(tones.length, 6);
  assert.deepEqual(tones.map(t => t.frequency.value), [990, 660, 990, 660, 990, 660]);
  assert.ok(tones.every(t => t.type === 'square'));
  assert.ok(gains.every(g => g.gain.value === 0.1));
  for (let i = 0; i < tones.length; i++) {
    assert.equal(tones[i].started, 4 + i * 0.25);
    assert.equal(tones[i].stops[0], 4 + i * 0.25 + 0.2);
  }
  player.stop();
  assert.ok(tones.every(t => t.stops.length === 2 && t.disconnected));
  assert.ok(gains.every(g => g.disconnected));
  assert.equal(await createWarningPlayer(() => { throw Error('unsupported'); }).unlock(), false);
});

test('the minimal banner retains the map, flashing border, two online-only warning signs and a sound control', () => {
  const page = readFileSync(new URL('../src/pages/pegtracker.astro', import.meta.url), 'utf8');
  assert.equal((page.match(/class="warning" aria-hidden="true"/g) ?? []).length, 2);
  assert.match(page, /h1\[data-state="online"\] \.warning \{ visibility: visible; animation: warning-blink/);
  assert.match(page, /\.warning \{ visibility: hidden;/);
  assert.match(page, /animation: location-alert/);
  assert.match(page, /id="sound"[^>]*aria-pressed="false"/);
  assert.match(page, /\/assets\/pegtracker-client-map\.webp/);
  assert.match(page, /<path id="zone-highlight"/);
  const js = readFileSync(new URL('../public/pegtracker.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /if \(busy \|\| document\.hidden\)/);
  assert.match(js, /timer = setTimeout\(refresh, POLL_MS\)/);
});

test('missing outlines or unsupported continents cannot create a misleading region', () => {
  assert.equal(zoneRegion({map: 1}, 876), null);
  assert.equal(zoneRegion({map: 1}, 5024), null);
  assert.equal(zoneRegion({map: 2}, 14), null);
  assert.equal(zoneRegion(null, 14), null);
});

test('painted zone outlines are closed polygons rather than point markers', () => {
  assert.deepEqual(WORLD_VIEW, [0, 0, 1002, 572]);
  const durotar = zoneRegion(zones[14], 14);
  const elwynn = zoneRegion(zones[12], 12);
  for (const region of [durotar, elwynn]) {
    assert.match(region.path, /^M\d+,\d+ L/);
    assert.match(region.path, / Z$/);
    assert.ok((region.path.match(/ L/g) ?? []).length >= 8);
  }
  assert.match(elwynn.path, /M683,381/);
  assert.notEqual(durotar.path, elwynn.path);
  assert.equal(zoneOutline(1519), elwynn.path);
  const page = readFileSync(new URL('../src/pages/pegtracker.astro', import.meta.url), 'utf8');
  assert.match(page, /<path id="zone-highlight"/);
  assert.doesNotMatch(page, /<ellipse id="zone-highlight"/);
});

test('all traced zones resolve within the corresponding continent crop', () => {
  const allZones = JSON.parse(readFileSync(new URL('../public/pegtracker-zones.json', import.meta.url)));
  assert.ok(outlinedAreas.length >= 60);
  for (const area of outlinedAreas) {
    assert.ok(allZones[area], 'Missing area ' + area);
    const region = zoneRegion(allZones[area], area);
    assert.ok(region, allZones[area].name);
    const [x,y,w,h] = region.view;
    for (const [,a,b] of region.path.matchAll(/(\d+),(\d+)/g)) {
      assert.ok(+a >= x && +a <= x+w && +b >= y && +b <= y+h, 'Outside view: ' + area);
    }
  }
});
