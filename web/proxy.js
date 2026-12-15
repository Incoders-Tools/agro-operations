import { NextResponse } from 'next/server';
import { apiDestination, backofficeEnabled, contentSecurityPolicy, forwardedFor, strictTransportSecurity } from './app/deployment.mjs';

const json = (status, error) => new NextResponse(JSON.stringify({ error }), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

// railway-staging S1: read at request time, so the same image serves any environment.
// - /api/v1 goes to the API (deployment.mjs apiDestination) only where the backoffice is enabled; nothing else is
//   proxied. The API owns every auth and data check.
// - Every page gets a fresh nonce in its Content-Security-Policy; Next.js reads it from the request header and puts it on
//   its own scripts. HSTS is added on the staging deployment.
export function proxy(request) {
  const env = process.env;
  const { pathname, search } = request.nextUrl;
  if (pathname === '/api/v1' || pathname.startsWith('/api/v1/')) {
    if (!backofficeEnabled(env)) return json(404, 'Not found');
    const destination = apiDestination(pathname, search, env);
    if (!destination) return json(502, 'API address is not configured');
    // The API trusts X-Forwarded-For for login rate limits, so it carries only the edge-reported client address.
    const apiHeaders = new Headers(request.headers);
    const client = forwardedFor(request.headers);
    if (client) apiHeaders.set('x-forwarded-for', client); else apiHeaders.delete('x-forwarded-for');
    return NextResponse.rewrite(new URL(destination), { request: { headers: apiHeaders } });
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = contentSecurityPolicy({ nonce, development: env.NODE_ENV === 'development', https: env.AGRO_BACKOFFICE === '1' });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  const hsts = strictTransportSecurity(env);
  if (hsts) response.headers.set('Strict-Transport-Security', hsts);
  return response;
}

// Static build files and the icon carry no inline script; they keep only the next.config.mjs headers.
export const config = {
  matcher: ['/((?!_next/static|_next/image|icon.svg).*)'],
};
