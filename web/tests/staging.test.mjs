import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  apiDestination, apiTarget, backofficeEnabled, contentSecurityPolicy, demoEnabled, docsRoot, robotsRules, securityHeaders, strictTransportSecurity,
} from '../app/deployment.mjs';
import {
  accountCreatePayload, accountForm, accountUpdatePayload, accountRoles, canManageAccounts, filterAccounts, identityName, identityRole, initialsOf,
  loginMode, loginPayload, passwordPolicyHint, passwordProblem,
} from '../app/backoffice/accounts.mjs';
import { errorMessage } from '../app/backoffice/api.mjs';
import { helpEnabled, helpFile, businessDocFile } from '../app/backoffice/help-file.mjs';
import { helpKeyFor, helpScreens } from '../app/backoffice/help.mjs';
import { groupOf, navigationGroupsFor, sectionTitle } from '../app/backoffice/navigation.mjs';
import { themeBootScript } from '../app/backoffice/theme.mjs';

const cwd = fileURLToPath(new URL('../', import.meta.url));

// S1: one gate for every backoffice file; the demo notebook stays local only.

test('S1 the backoffice opens in the local preview or with AGRO_BACKOFFICE=1, the demo only in the local preview', () => {
  const cases = [
    [{ NODE_ENV: 'development', LOCAL_PREVIEW: '1' }, true, true],
    [{ NODE_ENV: 'production', LOCAL_PREVIEW: '1' }, false, false],
    [{ NODE_ENV: 'development' }, false, false],
    [{}, false, false],
    [{ NODE_ENV: 'production', AGRO_BACKOFFICE: '1' }, true, false],
    [{ NODE_ENV: 'production', AGRO_BACKOFFICE: 'true' }, false, false],
    [{ NODE_ENV: 'production', AGRO_BACKOFFICE: '0' }, false, false],
    [{ NODE_ENV: 'development', LOCAL_PREVIEW: '1', AGRO_BACKOFFICE: '1' }, true, true],
    [{ AGRO_BACKOFFICE: '1' }, true, false],
  ];
  for (const [env, backoffice, demo] of cases) {
    assert.equal(backofficeEnabled(env), backoffice, JSON.stringify(env));
    assert.equal(helpEnabled(env), backoffice, JSON.stringify(env));
    assert.equal(demoEnabled(env), demo, JSON.stringify(env));
  }
});

test('S1 every gated file uses the shared gate, never its own NODE_ENV check', async () => {
  const { readFileSync } = await import('node:fs');
  const files = ['app/page.jsx', 'app/backoffice/page.jsx', 'app/backoffice/work-orders/[id]/print/page.jsx',
    'app/backoffice/business/[doc]/print/page.jsx', 'app/backoffice/help/[key]/route.js', 'app/backoffice/business/[doc]/route.js'];
  for (const file of files) {
    const text = readFileSync(path.join(cwd, file), 'utf8');
    assert.ok(!text.includes('LOCAL_PREVIEW'), file);
    assert.match(text, /(backofficeEnabled|demoEnabled|helpEnabled)\(process\.env\)/, file);
  }
});

test('S1 the API target is AGRO_API_URL when it is a plain http(s) origin, else the loopback port', () => {
  assert.equal(apiTarget({ AGRO_API_URL: 'http://api.railway.internal:8080' }), 'http://api.railway.internal:8080');
  assert.equal(apiTarget({ AGRO_API_URL: 'http://api.railway.internal:8080/', AGRO_API_PORT: '5090' }), 'http://api.railway.internal:8080');
  assert.equal(apiTarget({ AGRO_API_URL: 'https://api.example.test' }), 'https://api.example.test');
  for (const bad of ['ftp://x', 'not a url', 'http://user:secret@x:8080', 'http://x:8080/api', 'http://x?a=1', 'javascript:alert(1)']) {
    assert.equal(apiTarget({ AGRO_API_URL: bad }), null, bad);
  }
  assert.equal(apiTarget({}), 'http://127.0.0.1:5081');
  assert.equal(apiTarget({ AGRO_API_URL: '' }), 'http://127.0.0.1:5081');
  assert.equal(apiTarget({ AGRO_API_PORT: '5090' }), 'http://127.0.0.1:5090');
  assert.equal(apiTarget({ AGRO_API_PORT: '50x' }), 'http://127.0.0.1:5081');
});

test('S1 only /api/v1 is proxied, with its path and query, to the chosen API', () => {
  const env = { AGRO_API_URL: 'http://api.railway.internal:8080' };
  assert.equal(apiDestination('/api/v1/session', '', env), 'http://api.railway.internal:8080/api/v1/session');
  assert.equal(apiDestination('/api/v1/staff', '?role=ingeniero', env), 'http://api.railway.internal:8080/api/v1/staff?role=ingeniero');
  assert.equal(apiDestination('/api/v1', '', env), 'http://api.railway.internal:8080/api/v1');
  for (const other of ['/api/v2/x', '/api/v10/x', '/api', '/backoffice', '/', '/api/v1x', '/_next/static/a.js']) assert.equal(apiDestination(other, '', env), null, other);
  assert.equal(apiDestination('/api/v1/session', '', {}), 'http://127.0.0.1:5081/api/v1/session');
  assert.equal(apiDestination('/api/v1/session', '', { AGRO_API_URL: 'nope' }), null);
});

test('S1 the CSP allows scripts only by nonce and the theme boot script hash, never unsafe-inline', () => {
  const hash = createHash('sha256').update(themeBootScript()).digest('base64');
  const csp = contentSecurityPolicy({ nonce: 'abc123' });
  const directives = Object.fromEntries(csp.split(';').map(part => part.trim()).filter(Boolean).map(part => {
    const [name, ...values] = part.split(/\s+/);
    return [name, values];
  }));
  assert.deepEqual(directives['script-src'], ["'self'", "'nonce-abc123'", "'strict-dynamic'", `'sha256-${hash}'`]);
  assert.deepEqual(directives['style-src'], ["'self'", "'nonce-abc123'"]);
  assert.deepEqual(directives['default-src'], ["'self'"]);
  assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
  assert.deepEqual(directives['object-src'], ["'none'"]);
  assert.deepEqual(directives['base-uri'], ["'self'"]);
  assert.deepEqual(directives['form-action'], ["'self'"]);
  assert.deepEqual(directives['connect-src'], ["'self'"]);
  assert.ok(!('upgrade-insecure-requests' in directives));
  assert.ok(!csp.includes('unsafe-inline') && !csp.includes('unsafe-eval'));

  const dev = contentSecurityPolicy({ nonce: 'n', development: true });
  assert.match(dev, /script-src [^;]*'unsafe-eval'/);
  assert.match(dev, /style-src 'self' 'unsafe-inline'/);
  assert.ok(!/script-src [^;]*unsafe-inline/.test(dev));
  assert.match(contentSecurityPolicy({ nonce: 'n', https: true }), /upgrade-insecure-requests/);
});

test('S1 static security headers apply everywhere; HSTS only on the staging backoffice', () => {
  const headers = Object.fromEntries(securityHeaders().map(({ key, value }) => [key, value]));
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['Referrer-Policy'], 'same-origin');
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.match(headers['Permissions-Policy'], /camera=\(\)/);
  assert.match(headers['Permissions-Policy'], /geolocation=\(\)/);
  assert.ok(!('Strict-Transport-Security' in headers));
  assert.equal(strictTransportSecurity({ AGRO_BACKOFFICE: '1' }), 'max-age=31536000; includeSubDomains');
  assert.equal(strictTransportSecurity({ NODE_ENV: 'development', LOCAL_PREVIEW: '1' }), null);
  assert.equal(strictTransportSecurity({}), null);
});

test('S1 robots.txt disallows every path', () => {
  assert.deepEqual(robotsRules(), { rules: { userAgent: '*', disallow: '/' } });
});

// S1: help and business documents inside the image.

test('S1 help and business documents come from AGRO_DOCS_DIR when set, else ../docs', () => {
  assert.equal(docsRoot({}, cwd), path.join(cwd, '..', 'docs'));
  assert.equal(docsRoot({ AGRO_DOCS_DIR: '' }, cwd), path.join(cwd, '..', 'docs'));
  const image = path.resolve('/app/docs');
  assert.equal(docsRoot({ AGRO_DOCS_DIR: '/app/docs' }, cwd), image);
  assert.equal(helpFile('personal', cwd, { AGRO_DOCS_DIR: '/app/docs' }), path.join(image, 'help', 'personal.md'));
  assert.equal(businessDocFile('operacion-del-negocio', cwd, { AGRO_DOCS_DIR: '/app/docs' }), path.join(image, 'business', 'operacion-del-negocio.md'));
  assert.equal(helpFile('../x', cwd, { AGRO_DOCS_DIR: '/app/docs' }), null);
  // The previous two-argument call keeps reading ../docs.
  assert.equal(helpFile('personal', cwd), path.join(cwd, '..', 'docs', 'help', 'personal.md'));
});

// S2: login by mode.

test('S2 the login mode comes from session/options; anything but local-admin asks for email and password', () => {
  assert.equal(loginMode({ mode: 'local-admin' }), 'local-admin');
  assert.equal(loginMode({ mode: 'accounts' }), 'accounts');
  for (const other of [null, undefined, {}, { mode: 'other' }, 'local-admin']) assert.equal(loginMode(other), 'accounts', String(other));
  assert.deepEqual(loginPayload('accounts', { email: '  Ana@Example.test ', password: ' secreto ' }), { email: 'Ana@Example.test', password: ' secreto ' });
  assert.deepEqual(loginPayload('local-admin', { email: 'x@y', password: 'p' }), { password: 'p' });
});

test('S2 login failures read in Spanish for each mode', () => {
  assert.equal(errorMessage(401, { error: 'Invalid credentials' }, { login: 'accounts' }), 'Email o contraseña incorrectos.');
  assert.equal(errorMessage(401, null, { login: true }), 'Contraseña incorrecta. Inténtalo de nuevo.');
  assert.equal(errorMessage(401, null, { login: 'local-admin' }), 'Contraseña incorrecta. Inténtalo de nuevo.');
  assert.equal(errorMessage(429, null, { login: 'accounts' }), 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.');
  assert.equal(errorMessage(429, null), 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.');
  assert.equal(errorMessage(401, null), 'La sesión terminó. Ingresa de nuevo.');
});

// S2: password change.

test('S2 the new password is checked before sending: policy, repeat and different from the current one', () => {
  const ok = { currentPassword: 'Temporal-1234x', newPassword: 'NuevaClave2026', repeatPassword: 'NuevaClave2026' };
  assert.equal(passwordProblem(ok), null);
  assert.equal(passwordProblem({ ...ok, newPassword: 'Corta1', repeatPassword: 'Corta1' }), passwordPolicyHint);
  assert.equal(passwordProblem({ ...ok, newPassword: 'sinmayusculas2026', repeatPassword: 'sinmayusculas2026' }), passwordPolicyHint);
  assert.equal(passwordProblem({ ...ok, newPassword: 'SINMINUSCULAS2026', repeatPassword: 'SINMINUSCULAS2026' }), passwordPolicyHint);
  assert.equal(passwordProblem({ ...ok, newPassword: 'SinNumerosNunca', repeatPassword: 'SinNumerosNunca' }), passwordPolicyHint);
  assert.equal(passwordProblem({ ...ok, newPassword: 'ÁrbolÑandú2026', repeatPassword: 'ÁrbolÑandú2026' }), null);
  assert.equal(passwordProblem({ ...ok, repeatPassword: 'NuevaClave2027' }), 'Las contraseñas nuevas no coinciden.');
  assert.equal(passwordProblem({ ...ok, currentPassword: 'NuevaClave2026' }), 'La nueva contraseña debe ser distinta de la actual.');
  assert.equal(passwordPolicyHint, 'Al menos 12 caracteres, con mayúsculas, minúsculas y un número.');
});

test('S2 the password API messages read in Spanish', () => {
  const cases = {
    'Current password is incorrect': 'La contraseña actual no es correcta.',
    'Password must have at least 12 characters, with upper and lower case letters and a digit':
      'La contraseña debe tener al menos 12 caracteres, con mayúsculas, minúsculas y un número.',
    'New password must be different': 'La nueva contraseña debe ser distinta de la actual.',
  };
  for (const [english, spanish] of Object.entries(cases)) assert.equal(errorMessage(400, { error: english }, { path: 'session/password' }), spanish, english);
  assert.equal(errorMessage(403, { error: 'Password change required' }), 'Cambia tu contraseña temporal para continuar.');
  assert.equal(errorMessage(403, { error: 'Administrator role required' }), 'Solo un administrador puede gestionar usuarios.');
  assert.equal(errorMessage(403, null), 'No se pudo validar la solicitud. Actualiza la sesión.');
});

// S2: identity in the shell.

test('S2 the user menu names the person by display name (else email) and role', () => {
  assert.equal(identityName({ email: 'ana@example.test', displayName: 'Ana Pérez' }), 'Ana Pérez');
  assert.equal(identityName({ email: 'ana@example.test', displayName: '  ' }), 'ana@example.test');
  assert.equal(identityName({ email: 'ana@example.test' }), 'ana@example.test');
  assert.equal(identityRole({ accountType: 'account', role: 'administrador' }), 'Administrador');
  assert.equal(identityRole({ accountType: 'account', role: 'ingeniero' }), 'Ingeniero');
  assert.equal(identityRole({ accountType: 'local-admin', role: 'administrador' }), 'Administrador local temporal');
  assert.equal(identityRole({ email: 'x@y' }), 'Administrador local temporal');
  assert.equal(initialsOf('Ana Pérez'), 'AP');
  assert.equal(initialsOf('ana.perez@example.test'), 'AP');
  assert.equal(initialsOf('admin@example.test'), 'AD');
});

// S2: Administración › Usuarios.

test('S2 Usuarios shows only to an administrator account, inside Administración, with its own help', () => {
  const admin = { accountType: 'account', role: 'administrador' };
  assert.equal(canManageAccounts(admin), true);
  for (const other of [{ accountType: 'account', role: 'ingeniero' }, { accountType: 'local-admin', role: 'administrador' }, null]) {
    assert.equal(canManageAccounts(other), false, JSON.stringify(other));
    const administration = navigationGroupsFor(other).find(group => group.key === 'administration');
    assert.deepEqual(administration.items.map(item => item.key), ['staff']);
  }
  const administration = navigationGroupsFor(admin).find(group => group.key === 'administration');
  assert.deepEqual(administration.items.map(item => item.key), ['staff', 'users']);
  assert.equal(groupOf('users'), 'administration');
  assert.equal(sectionTitle('users'), 'Usuarios');
  assert.equal(helpKeyFor('users'), 'usuarios');
  assert.equal(helpScreens.usuarios, 'Usuarios');
  assert.ok(existsSync(path.join(cwd, '..', 'docs', 'help', 'usuarios.md')));
});

test('S2 account payloads trim the text, send a null staff member when none and carry the revision on edit', () => {
  assert.deepEqual(accountRoles, [{ value: 'administrador', label: 'Administrador' }, { value: 'ingeniero', label: 'Ingeniero' }]);
  assert.deepEqual(accountForm(null), { email: '', displayName: '', role: 'ingeniero', staffId: '', active: true });
  const row = { id: 'a1', email: 'ana@example.test', displayName: 'Ana', role: 'administrador', staffId: 's1', active: false, revision: 3 };
  assert.deepEqual(accountForm(row), { email: 'ana@example.test', displayName: 'Ana', role: 'administrador', staffId: 's1', active: false });
  assert.deepEqual(accountForm({ ...row, staffId: null }).staffId, '');
  assert.deepEqual(accountCreatePayload({ email: ' ana@example.test ', displayName: ' Ana Pérez ', role: 'ingeniero', staffId: '' }),
    { email: 'ana@example.test', displayName: 'Ana Pérez', role: 'ingeniero', staffId: null });
  assert.deepEqual(accountCreatePayload({ email: 'a@b', displayName: 'A', role: 'administrador', staffId: 's1' }),
    { email: 'a@b', displayName: 'A', role: 'administrador', staffId: 's1' });
  assert.deepEqual(accountUpdatePayload({ email: 'ignored@x', displayName: ' Ana ', role: 'ingeniero', staffId: '', active: false }, 3),
    { displayName: 'Ana', role: 'ingeniero', staffId: null, active: false, revision: 3 });
});

test('S2 the user list filters by name or email, role and active', () => {
  const rows = [
    { id: '1', email: 'ana@example.test', displayName: 'Ana Pérez', role: 'administrador', active: true },
    { id: '2', email: 'bruno@example.test', displayName: 'Bruno Díaz', role: 'ingeniero', active: true },
    { id: '3', email: 'carla@example.test', displayName: 'Carla', role: 'ingeniero', active: false },
  ];
  const ids = list => list.map(row => row.id);
  assert.deepEqual(ids(filterAccounts(rows, {})), ['1', '2', '3']);
  assert.deepEqual(ids(filterAccounts(rows, { term: 'perez' })), ['1']);
  assert.deepEqual(ids(filterAccounts(rows, { term: 'BRUNO@' })), ['2']);
  assert.deepEqual(ids(filterAccounts(rows, { role: 'ingeniero' })), ['2', '3']);
  assert.deepEqual(ids(filterAccounts(rows, { active: 'false' })), ['3']);
  assert.deepEqual(ids(filterAccounts(rows, { role: 'ingeniero', active: 'true', term: 'díaz' })), ['2']);
});

test('S2 the accounts API messages read in Spanish', () => {
  assert.equal(errorMessage(409, { error: 'Duplicate email' }, { path: 'accounts' }), 'Ya existe una cuenta con ese email.');
  assert.equal(errorMessage(409, { error: 'At least one active administrator is required' }, { path: 'accounts/a1' }),
    'Debe quedar al menos un administrador activo.');
  assert.equal(errorMessage(400, { error: 'Role must be one of: administrador, ingeniero' }, { path: 'accounts' }), 'Elige el rol: Administrador o Ingeniero.');
  assert.equal(errorMessage(400, { error: 'Role must be one of: administrador, ingeniero' }, { path: 'accounts/a1' }), 'Elige el rol: Administrador o Ingeniero.');
  assert.equal(errorMessage(400, { error: 'Email is required' }), 'El email es obligatorio.');
  assert.equal(errorMessage(400, { error: 'Display name is required' }), 'El nombre es obligatorio.');
  // The plot crop role keeps its own message.
  assert.equal(errorMessage(400, { error: 'Role must be one of: renta, servicio' }), 'Elige renta o servicio.');
});

test('the API proxy forwards only the edge-reported client address', async () => {
  const { forwardedFor } = await import('../app/deployment.mjs');
  const headers = (entries) => new Headers(entries);
  assert.equal(forwardedFor(headers({ 'x-real-ip': ' 203.0.113.9 ', 'x-forwarded-for': '1.2.3.4' })), '203.0.113.9');
  assert.equal(forwardedFor(headers({ 'x-forwarded-for': '1.2.3.4' })), null);
  assert.equal(forwardedFor(headers({ 'x-real-ip': 'not an ip, 1.2.3.4' })), null);
  assert.equal(forwardedFor(headers({ 'x-real-ip': '2001:db8::1' })), '2001:db8::1');
});

test('account messages from the API read in Spanish', async () => {
  const { errorMessage } = await import('../app/backoffice/api.mjs');
  const bad = message => errorMessage(400, { error: message });
  assert.equal(bad('Role must be administrador or ingeniero'), 'Elige el rol: Administrador o Ingeniero.');
  // soil-section-provider-email S4: the same text as the email field's own message.
  assert.equal(bad('Invalid email'), 'Escribe un email válido, por ejemplo nombre@empresa.com.ar.');
  assert.equal(bad('Display name must have at most 200 characters'), 'El nombre admite hasta 200 caracteres.');
  assert.equal(bad('Email and password are required'), 'Indica tu email y tu contraseña.');
  assert.equal(errorMessage(503, {}), 'La API no responde. Inténtalo de nuevo en unos minutos.');
});
