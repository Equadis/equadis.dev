// Build-output regression tests. Run `npm run build` first (CI does).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const read = p => readFileSync(join(dist, p), 'utf8');

test('every project route exists', () => {
  for (const r of ['', 'octobot/', 'equpdater/', 'eqvoice/', 'eqazeroth/']) assert.ok(existsSync(join(dist, r, 'index.html')), r);
});

test('homepage: title, four tiles in order, theme script in head, Bubbles default', () => {
  const html = read('index.html');
  assert.match(html, /<h1[^>]*><span class="name">Equadis<span class="hi">\.dev<\/span><\/span><\/h1>/);      // ".dev" in the brand yellow
  assert.match(html, /\.name \.hi\{color:var\(--eq-brand\)\}/);
  assert.match(html, /\.tile[^{]*\{[^}]*border-radius:var\(--eq-r-panel\)/);                                // the launcher's rounded panels
  const plain = h => h.replace(/<span class="name">([^<]*)<span class="hi">([^<]*)<\/span><\/span>/g, '$1$2');
  const tiles = [...plain(html).matchAll(/<a[^>]*class="[^"]*tile[^"]*"[^>]*href="([^"]+)"[^>]*>(?:<img[^>]*>)?([^<]+)</g)].map(m => [m[1], m[2]]);
  assert.match(html, /Eq<span class="hi">Updater<\/span>/);                                                     // and "Updater"
  assert.deepEqual(tiles, [['/octobot/', 'OctoBot'], ['/equpdater/', 'EqUpdater'], ['/eqvoice/', 'EqVoice'], ['/eqazeroth/', 'EqAzeroth: Reimagined']]);
  assert.match(html, /<html[^>]*data-theme="bubbles"/);
  assert.ok(html.indexOf('/theme.js') < html.indexOf('<body'), 'theme script runs in <head>, before first paint');
  assert.match(html, /prefers-reduced-motion/);
});

test('the launcher ocean and its still frame ship beside themes.css, under the 25 MiB asset limit', () => {
  for (const dir of ['theme', 'octobot/theme']) {
    const size = statSync(join(dist, dir, 'ocean.webp')).size;
    assert.ok(size > 1e6 && size < 25 * 1024 * 1024, String(size));
    assert.ok(existsSync(join(dist, dir, 'ocean-still.jpg')), dir);
  }
});

test('shared theme tokens: three themes, Bubbles values come from EqUpdater', () => {
  const css = read('themes.css');
  for (const t of ['bubbles', 'dark', 'light']) assert.match(css, new RegExp(`data-theme="${t}"`));
  for (const v of ['#06132d', '#eec626', '#f6db6a', '#f6f3ea', '#3f6ea8']) assert.ok(css.includes(v), v);
});

test('OctoBot is copied under /octobot/ with the shared theme wired on every page', () => {
  for (const p of ['octobot/index.html', 'octobot/population/index.html', 'octobot/sim/index.html', 'octobot/outfitter/index.html', 'octobot/world-chat/index.html']) {
    const html = read(p);
    assert.match(html, /themes\.css/, p);
    assert.match(html, /theme\.js/, p);
  }
  assert.equal(read('octobot/themes.css'), read('themes.css'), 'one token file for both sites');
  assert.ok(!existsSync(join(dist, 'octobot/RAID-SESSIONS.md')), 'repo notes are not published');
});

test('the OctoBot copy has no root-absolute asset paths (it must work under /octobot/)', () => {
  for (const p of ['octobot/index.html', 'octobot/outfitter/index.html', 'octobot/sim/index.html', 'octobot/auction-house/index.html']) {
    const bad = [...read(p).matchAll(/\b(?:src|href)="(\/[^/"][^"]*)"/g)].map(m => m[1]);
    assert.deepEqual(bad, [], p);
  }
});

test('the unlisted pet page shows every form with its picture', () => {
  const html = read('pet/index.html');
  assert.match(html, /noindex/);
  const images = [...html.matchAll(/<img[^>]*src="(\/pet\/\d+\.png)"/g)].map(m => m[1]);
  assert.ok(images.length > 80, String(images.length));
  for (const src of images) assert.ok(existsSync(join(dist, src)), src);
  assert.ok(!read('index.html').includes('href="/pet'), 'not linked from the homepage');
});

test('the model picker ships its list and every picture, unlisted', () => {
  const html = read('pet/models/index.html');
  assert.match(html, /noindex/);
  const models = JSON.parse(read('pet/models/models.json'));
  assert.ok(models.length > 2000);
  for (const m of models) assert.ok(read(`pet/models/${m.id}.webp`).length > 0, `missing ${m.id}`);
});
