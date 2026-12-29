import {test} from 'node:test';
import assert from 'node:assert/strict';
import {zoneRegion, trackerState} from '../public/pegtracker.js';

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

test('invalid and off-map coordinates cannot create a misleading region', () => {
  assert.equal(zoneRegion({map: 1, box: [-16500,-16500,800,600]}), null);
  assert.equal(zoneRegion({map: 0, box: [1,2,0,4]}), null);
  assert.equal(zoneRegion({map: 2, box: [1,2,3,4]}), null);
});
