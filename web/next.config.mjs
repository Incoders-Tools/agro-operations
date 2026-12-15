import { fileURLToPath } from 'node:url';
import { securityHeaders } from './app/deployment.mjs';

// The web app is its own root (its own lockfile), so the standalone output keeps server.js at its top (web/Dockerfile).
const root = fileURLToPath(new URL('.', import.meta.url));

// /api/v1 is proxied in proxy.js, not with rewrites here: this file is read at build time, so a rewrite would freeze the
// API address into the image, while proxy.js reads AGRO_API_URL when the container runs. The API owns every auth and
// data check.
export default {
  output: 'standalone',
  outputFileTracingRoot: root,
  turbopack: { root },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders() }];
  },
};
