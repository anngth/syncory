import { defineConfig, type PluginOption } from 'vite';
import vinext from 'vinext';
import { cloudflare } from '@cloudflare/vite-plugin';
import { nitro } from 'nitro/vite';

/**
 * One config, two deployment targets (pick with DEPLOY_TARGET):
 *   node        (default) self-hosted Node server via Nitro:
 *               `npm run build` -> `npm start` (node .output/server/index.mjs)
 *   cloudflare  Cloudflare Workers: `npm run build:cloudflare` / `npm run deploy:cloudflare`
 *               (Worker settings live in cloudflare.config.ts)
 *
 * Why Nitro for Node: vinext treats any project with cloudflare.config.ts as a Workers app
 * unless a Nitro plugin is present, so Nitro is what lets both targets share one codebase.
 * NITRO_PRESET can also target other hosts (vercel, netlify, ...).
 *
 * Keep the static `cloudflare` import and call: `vinext-cloudflare deploy` checks this file's
 * source for them before deploying.
 *
 * NEXT_PUBLIC_* variables are inlined at build time, so build once per environment.
 */
const target = process.env.DEPLOY_TARGET ?? 'node';
if (target !== 'node' && target !== 'cloudflare') {
  throw new Error(`DEPLOY_TARGET must be "node" or "cloudflare", got "${target}"`);
}

const platformPlugin: PluginOption =
  target === 'cloudflare'
    ? cloudflare({ viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] } })
    : // Explicit preset: never auto-detect a hosting platform from CI variables by accident.
      nitro({ preset: process.env.NITRO_PRESET ?? 'node_server' });

export default defineConfig({
  plugins: [
    vinext({
      nextConfig: {
        // Done as a config redirect: under vinext + Nitro a redirect() thrown by the page
        // component reached the browser as an empty 200 instead of a 307.
        redirects: async () => [{ source: '/', destination: '/auth/login', permanent: false }],
      },
    }),
    platformPlugin,
  ],
});
