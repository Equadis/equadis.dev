// Build-time sync from the OctoBot repository (the single source of truth). Nothing is copied into git.
//   node scripts/sync-octobot.mjs themes  -> public/themes.css, public/theme.js, public/theme/ (before the Astro build)
//   node scripts/sync-octobot.mjs site    -> dist/octobot/** (after the Astro build)
// OCTOBOT_DIR points at a checkout of Equadis/OctoBot (default ./octobot-src, then ../OctoBot-equadis).
import {cpSync, existsSync, mkdirSync, rmSync, readdirSync, statSync} from 'node:fs';
import {resolve, join, extname} from 'node:path';

const root = resolve(import.meta.dirname, '..');
const candidates = [process.env.OCTOBOT_DIR, join(root, 'octobot-src'), join(root, '..', 'OctoBot-equadis')].filter(Boolean);
const source = candidates.map(p => resolve(p)).find(p => existsSync(join(p, 'docs', 'index.html')));
if (!source) {
  console.error('OctoBot checkout not found. Set OCTOBOT_DIR to a clone of Equadis/OctoBot. Tried:\n  ' + candidates.join('\n  '));
  process.exit(1);
}
const docs = join(source, 'docs');
const mode = process.argv[2];

if (mode === 'themes') {
  mkdirSync(join(root, 'public'), {recursive: true});
  for (const f of ['themes.css', 'theme.js', 'theme']) cpSync(join(docs, f), join(root, 'public', f), {recursive: true});
  console.log(`themes synced from ${docs}`);
} else if (mode === 'site') {
  const out = join(root, 'dist', 'octobot');
  rmSync(out, {recursive: true, force: true});
  // Markdown notes are repository documentation, not part of the site.
  cpSync(docs, out, {recursive: true, filter: p => !(statSync(p).isFile() && extname(p) === '.md')});
  const count = (d) => readdirSync(d, {withFileTypes: true}).reduce((n, e) => n + (e.isDirectory() ? count(join(d, e.name)) : 1), 0);
  console.log(`OctoBot site copied to dist/octobot (${count(out)} files) from ${docs}`);
} else {
  console.error('usage: sync-octobot.mjs themes|site');
  process.exit(2);
}
