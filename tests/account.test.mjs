// equadis.dev/account: the page's markup (password fields, confirm password, eye buttons, the three themes) and its pure helpers.
// Build-output regression tests. Run `npm run build` first (CI does).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const read = p => readFileSync(join(dist, p), 'utf8');

await import(new URL('../public/account-lib.js', import.meta.url).href);
const L = globalThis.EqAccountLib;

test('the account page exists at /account/ and uses the shared site theme (Bubbles default, Dark, Light)', () => {
  assert.ok(existsSync(join(dist, 'account', 'index.html')));
  const html = read('account/index.html');
  assert.match(html, /<html[^>]*data-theme="bubbles"/);
  assert.match(html, /href="\/themes\.css"/);
  assert.ok(html.indexOf('/theme.js') < html.indexOf('<body'), 'the theme loads before first paint');
  const css = read('themes.css');
  for (const t of ['bubbles', 'dark', 'light']) assert.match(css, new RegExp(`data-theme="${t}"`));
  // Astro inlines a small stylesheet and links a larger one: look at both
  const styles = html + [...html.matchAll(/href="\/(_astro\/[^"]+\.css)"/g)].map(m => read(m[1])).join('');
  assert.match(styles, /var\(--eq-panel\)/, 'styled from the shared tokens, not a theme system of its own');
  assert.ok(!/#0f1419|#1a2028/i.test(styles), 'none of the old account page colours');
});

test('registration asks for the password twice: Password and Confirm password', () => {
  const html = read('account/index.html');
  const form = html.slice(html.indexOf('id="f-new"'), html.indexOf('id="f-forgot"'));
  assert.match(form, /<label for="n-pw">Password<\/label>/);
  assert.match(form, /<label for="n-pw2">Confirm password<\/label>/);
  assert.equal((form.match(/type="password"/g) || []).length, 2);
});

test('every password field has an eye button, and is hidden by default', () => {
  const html = read('account/index.html');
  const inputs = [...html.matchAll(/<input[^>]*type="password"[^>]*>/g)];
  assert.ok(inputs.length >= 8, 'sign in (1), register (2), email (1), change password (3), delete (1)');
  const wraps = [...html.matchAll(/<div class="pw">(.*?)<\/div>/gs)].map(m => m[1]);
  assert.equal(wraps.length, inputs.length, 'one wrapper (and eye) per password field');
  for (const w of wraps) {
    assert.match(w, /type="password"/);
    assert.match(w, /class="eye"[^>]*aria-label="Show password"/);
    assert.ok(!/type="text"/.test(w), 'hidden until the eye is clicked');
  }
  const change = html.slice(html.indexOf('id="p-cur"') - 100, html.indexOf('id="p-save"'));
  for (const id of ['p-cur', 'p-new', 'p-new2']) assert.ok(change.includes(`id="${id}"`), id);
  assert.match(html, /<label for="p-new2">Confirm new password<\/label>/);
});

test('the page talks to the account service and sends nothing while the passwords differ', () => {
  const js = readFileSync(join(pub, 'account.js'), 'utf8');
  assert.match(js, /accounts\.equadis\.dev/);
  assert.match(js, /credentials: 'include'/);
  assert.match(js, /'x-requested-with': 'octobot'/);
  assert.ok(js.indexOf("passwordProblem($('#n-pw').value, $('#n-pw2').value)") < js.indexOf("'/v1/auth/register'"), 'checked before registering');
  assert.ok(js.indexOf("passwordProblem($('#p-new').value, $('#p-new2').value)") < js.indexOf("'/v1/account/password'"), 'checked before changing');
});

test('password rules', () => {
  assert.equal(L.passwordProblem('longenough1', 'longenough1'), '');
  assert.equal(L.passwordProblem('longenough1', 'longenough2'), 'The passwords do not match.');
  assert.match(L.passwordProblem('short', 'short'), /at least 8/);
  assert.match(L.passwordProblem('x'.repeat(129), 'x'.repeat(129)), /at most 128/);
  assert.match(L.passwordProblem('', ''), /at least 8/);
});

test('the eye toggles between hidden and visible and labels itself', () => {
  assert.deepEqual(L.eyeState(false), ['password', 'Show password', 'false']);
  assert.deepEqual(L.eyeState(true), ['text', 'Hide password', 'true']);
});

test('picture addresses come from the account service and nothing else is accepted', () => {
  const api = 'https://accounts.equadis.dev';
  assert.equal(L.avatarSrc('preset:nzoth', api), api + '/avatars/nzoth.png');
  assert.equal(L.avatarSrc('u:AbCdEf123456.3', api), api + '/v1/avatar/AbCdEf123456/3');
  for (const bad of ['', 'preset:../../x', 'u:a.b', 'https://evil.test/x.png', null, undefined]) assert.equal(L.avatarSrc(bad, api), '', String(bad));
});

test('the page lists the 25 pictures the service offers', () => {
  const html = read('account/index.html');
  assert.equal([...html.matchAll(/data-p="/g)].length, 25);
});
