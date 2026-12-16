// Where and how the web app runs (railway-staging S1): which pages answer, where /api/v1 goes, the security headers and
// where the help documents live. Pure functions of the environment, read at request time by proxy.js and the gated
// pages and routes, so one image serves every environment.

import { createHash } from 'node:crypto';
import path from 'node:path';
import { themeBootScript } from './backoffice/theme.mjs';

const localPreview = env => env.NODE_ENV === 'development' && env.LOCAL_PREVIEW === '1';

/** The backoffice (page, print views, help and business routes, API proxy): the local preview or a staging deployment. */
export const backofficeEnabled = env => localPreview(env) || env.AGRO_BACKOFFICE === '1';

/** The synthetic demo notebook at / stays in the local preview only. */
export const demoEnabled = env => localPreview(env);

/**
 * Where / sends the visitor (S8): nowhere in the local preview (the demo notebook answers), /backoffice (the login)
 * wherever the demo is off and the backoffice is on; null otherwise, so / stays not found.
 */
export const rootDestination = env => !demoEnabled(env) && backofficeEnabled(env) ? '/backoffice' : null;

/**
 * The API origin /api/v1 is proxied to: AGRO_API_URL when set (only a plain http(s) origin, without credentials, path
 * or query; null otherwise, so a mistyped value never sends requests elsewhere), else the loopback API on
 * AGRO_API_PORT (5081 by default), which the local launcher picks.
 */
export function apiTarget(env) {
  if (env.AGRO_API_URL) {
    let url;
    try { url = new URL(env.AGRO_API_URL); } catch { return null; }
    const plain = ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
    return plain ? url.origin : null;
  }
  const port = /^\d{2,5}$/.test(env.AGRO_API_PORT ?? '') ? env.AGRO_API_PORT : '5081';
  return `http://127.0.0.1:${port}`;
}

/** The API URL for a request path and query; null for anything outside /api/v1 (never proxied) or without a target. */
export function apiDestination(pathname, search, env) {
  if (pathname !== '/api/v1' && !pathname.startsWith('/api/v1/')) return null;
  const target = apiTarget(env);
  return target ? `${target}${pathname}${search ?? ''}` : null;
}

// The inline theme boot script of the backoffice page (theme.mjs) is allowed by its hash; it never changes per request.
const bootScriptHash = createHash('sha256').update(themeBootScript()).digest('base64');

/**
 * The Content-Security-Policy of a page. Next.js reads the nonce from this header and puts it on its own scripts and
 * styles; nothing else inline runs. Development adds what the dev server needs ('unsafe-eval', inline styles);
 * `https` upgrades any http subresource.
 */
export function contentSecurityPolicy({ nonce, development = false, https = false }) {
  const directives = [
    ["default-src", "'self'"],
    ["script-src", "'self'", `'nonce-${nonce}'`, "'strict-dynamic'", `'sha256-${bootScriptHash}'`, ...(development ? ["'unsafe-eval'"] : [])],
    ["style-src", "'self'", development ? "'unsafe-inline'" : `'nonce-${nonce}'`],
    ["img-src", "'self'", 'data:', 'blob:'],
    ["font-src", "'self'"],
    ["connect-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
    ...(https ? [['upgrade-insecure-requests']] : []),
  ];
  return directives.map(parts => parts.join(' ')).join('; ');
}

/** Headers for every response, whatever the environment (next.config.mjs). */
export const securityHeaders = () => [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
];

/** HSTS only for the staging deployment, which Railway serves over HTTPS; never on the loopback preview. */
export const strictTransportSecurity = env => env.AGRO_BACKOFFICE === '1' ? 'max-age=31536000; includeSubDomains' : null;

/** robots.txt: nothing here is for search engines. */
export const robotsRules = () => ({ rules: { userAgent: '*', disallow: '/' } });

/** The docs folder (help/, business/): AGRO_DOCS_DIR in the image, else ../docs from the web app's working directory. */
export const docsRoot = (env, cwd) => env.AGRO_DOCS_DIR ? path.resolve(env.AGRO_DOCS_DIR) : path.join(cwd, '..', 'docs');

/**
 * The client address to send to the API as X-Forwarded-For: only Railway's edge-reported X-Real-IP, never a header the
 * browser could set itself (the API rate-limits logins per address). null when there is no valid edge address.
 */
export function forwardedFor(headers) {
  const value = (headers.get('x-real-ip') ?? '').trim();
  return /^[0-9a-fA-F:.]{2,45}$/.test(value) ? value : null;
}

