import {defineConfig} from 'astro/config';

// Fully static. Cloudflare Workers Static Assets serves ./dist; OctoBot is copied into dist/octobot at build time.
export default defineConfig({
  site: 'https://equadis.dev',
  output: 'static',
  trailingSlash: 'always',
  build: {format: 'directory'}
});
