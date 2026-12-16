import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { api, sessionGate } from '../app/backoffice/api.mjs';
import { plotOrdersIdle, plotOrdersReducer, plotOrdersStatus } from '../app/backoffice/field-notebook.mjs';
import { entities, fieldWidth, widthClass } from '../app/backoffice/schema.mjs';
import {
  createSessionGate, endsSession, resumePoint, resumeTarget, sessionEndedEvent, sessionExpiredNotice,
} from '../app/backoffice/session.mjs';
import { createThemePreference } from '../app/backoffice/theme-preference.mjs';

// odd/tasks/session-theme-fields.md, T1 (S1-S3): expired sessions, instant theme switch and wider text fields.

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');

// S1: expired sessions

test('S1 only a 401 of a protected call while signed in ends the session', () => {
  assert.equal(sessionEndedEvent, 'bo:session-ended');
  assert.equal(sessionExpiredNotice, 'Tu sesión venció. Ingresa de nuevo.');
  assert.equal(endsSession({ status: 401, path: 'clients', signedIn: true }), true);
  assert.equal(endsSession({ status: 401, path: 'work-orders?q=L1', signedIn: true }), true);
  assert.equal(endsSession({ status: 401, path: 'session/password', signedIn: true }), true);
  assert.equal(endsSession({ status: 401, path: 'clients', signedIn: false }), false, 'no session to end');
  // The login POST, the session probe, the login options and the logout answer for themselves.
  for (const own of ['session', 'session/options', 'session/logout']) assert.equal(endsSession({ status: 401, path: own, signedIn: true }), false, own);
  for (const status of [400, 403, 404, 409, 500]) assert.equal(endsSession({ status, path: 'clients', signedIn: true }), false, String(status));
});

test('S1 the session gate reports one end per session, however many calls fail', () => {
  const gate = createSessionGate();
  assert.equal(gate.report({ status: 401, path: 'clients' }), false, 'not signed in yet');
  gate.start();
  const reports = Array.from({ length: 15 }, () => gate.report({ status: 401, path: 'plots' }));
  assert.deepEqual(reports.filter(Boolean).length, 1);
  assert.equal(gate.signedIn, false);
  gate.start();
  assert.equal(gate.report({ status: 401, path: 'session' }), false);
  assert.equal(gate.report({ status: 401, path: 'clients' }), true, 'a new session can end again');
  gate.start();
  gate.stop();
  assert.equal(gate.report({ status: 401, path: 'clients' }), false, 'after logging out');
});

test('S1 fifteen parallel 401 answers dispatch the session-ended event once; login and probe never do', async () => {
  const events = [];
  const previous = { fetch: globalThis.fetch, window: globalThis.window };
  globalThis.window = { dispatchEvent: event => events.push(event.type) };
  globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) });
  try {
    sessionGate.start();
    const answers = await Promise.allSettled(Array.from({ length: 15 }, (_, n) => api(`clients?page=${n}`)));
    assert.ok(answers.every(answer => answer.status === 'rejected' && answer.reason.status === 401));
    assert.deepEqual(events, [sessionEndedEvent]);
    events.length = 0;
    sessionGate.start();
    await assert.rejects(api('session', { method: 'POST', body: '{}' }, { login: 'accounts' }), /Email o contraseña incorrectos/);
    await assert.rejects(api('session'), error => error.status === 401);
    assert.deepEqual(events, [], 'the login POST and the GET /session probe');
  } finally {
    sessionGate.stop();
    globalThis.fetch = previous.fetch;
    globalThis.window = previous.window;
  }
});

test('S1 signing in again reopens the address and the section that were open', () => {
  const point = resumePoint({ pathname: '/cuaderno', search: '?lote=p7', hash: '' }, 'field-notebook', {});
  assert.deepEqual(point, { href: '/cuaderno?lote=p7', section: 'field-notebook', params: {} });
  assert.deepEqual(resumeTarget(point, 'field-notebook'), { section: 'field-notebook', params: {}, href: '/cuaderno?lote=p7' });
  const clients = resumePoint({ pathname: '/backoffice', search: '' }, 'clients', { clientId: 'c1' });
  assert.deepEqual(resumeTarget(clients, 'work-orders'), { section: 'clients', params: { clientId: 'c1' }, href: '/backoffice' });
  // A first login (nothing to resume) lands on the entry section.
  assert.deepEqual(resumeTarget(null, 'work-orders'), { section: 'work-orders', params: {}, href: null });
  // A section the new identity cannot open falls back to the entry section, at the same address.
  const users = resumePoint({ pathname: '/backoffice', search: '' }, 'users', {});
  assert.deepEqual(resumeTarget(users, 'work-orders', section => section !== 'users'), { section: 'work-orders', params: {}, href: '/backoffice' });
});

test('S1 the backoffice root listens for the session end and words it for the login', () => {
  const workspace = read('app/backoffice/workspace.jsx');
  assert.match(workspace, /addEventListener\(sessionEndedEvent/);
  assert.match(workspace, /sessionExpiredNotice/);
  assert.match(workspace, /resumeTarget\(/);
  assert.match(workspace, /id="bo-session-ended"/);
});

// S1: the notebook's order loader always ends

const candidates = Array.from({ length: 3 }, (_, n) => ({ id: `o${n}` }));

test('S1 the order loader ends when the candidate search fails', () => {
  let state = plotOrdersReducer(plotOrdersIdle, { type: 'start' });
  assert.equal(state.busy, true);
  assert.equal(plotOrdersStatus(state).loading, true);
  state = plotOrdersReducer(state, { type: 'failed', error: 'La API no responde.' });
  assert.equal(state.busy, false);
  assert.deepEqual(plotOrdersStatus(state), { loading: false, settled: true, noData: true, unchecked: 0 });
});

test('S1 the order loader ends with no candidates, and counts failed detail reads as checked', () => {
  const none = plotOrdersReducer(plotOrdersReducer(plotOrdersIdle, { type: 'start' }), { type: 'candidates', candidates: [] });
  assert.deepEqual(plotOrdersStatus(none), { loading: false, settled: true, noData: false, unchecked: 0 });
  let state = plotOrdersReducer(plotOrdersReducer(plotOrdersIdle, { type: 'start' }), { type: 'candidates', candidates });
  assert.equal(plotOrdersStatus(state).loading, true, 'details still to read');
  state = plotOrdersReducer(state, { type: 'batch', details: [{ id: 'o0' }, null, null] });
  assert.equal(state.checked, 3);
  assert.equal(state.failed, 2);
  assert.deepEqual(state.details, [{ id: 'o0' }]);
  assert.deepEqual(plotOrdersStatus(state), { loading: false, settled: true, noData: false, unchecked: 0 });
  // Every detail failing leaves no data rather than an empty history.
  const failed = plotOrdersReducer(plotOrdersReducer(plotOrdersReducer(plotOrdersIdle, { type: 'start' }), { type: 'candidates', candidates }),
    { type: 'batch', details: [null, null, null] });
  assert.equal(plotOrdersStatus(failed).noData, true);
});

test('S1 a failing "Ver más" batch ends busy and still counts as checked', () => {
  let state = plotOrdersReducer(plotOrdersReducer(plotOrdersIdle, { type: 'start' }), { type: 'candidates', candidates });
  state = plotOrdersReducer(state, { type: 'batch', details: [{ id: 'o0' }] });
  state = plotOrdersReducer(state, { type: 'more' });
  assert.equal(state.busy, true);
  state = plotOrdersReducer(state, { type: 'failed', error: 'Sin red.', batch: 2 });
  assert.equal(state.busy, false);
  assert.equal(state.checked, 3);
  assert.equal(plotOrdersStatus(state).settled, true);
  assert.equal(plotOrdersStatus(plotOrdersIdle).loading, false, 'idle until the catalogs arrive');
});

// S2: instant theme switch

function harness({ stored = { theme: 'light', revision: 1 }, local = null } = {}) {
  const applied = [];
  const cached = [];
  const saves = [];
  const timers = new Map();
  let next = 0;
  const answers = [];
  const store = createThemePreference({
    apply: theme => applied.push(theme),
    schedule: fn => { timers.set(++next, fn); return next; },
    cancel: id => timers.delete(id),
    delay: 300,
  });
  const loads = [];
  const connection = {
    local,
    cache: theme => cached.push(theme),
    load: () => { loads.push(stored); return Promise.resolve(stored); },
    save: body => {
      saves.push(body);
      const answer = answers.shift() ?? (value => Promise.resolve({ theme: value.theme, revision: value.revision + 1 }));
      return answer(body);
    },
  };
  const runTimers = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); };
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  return { store, connection, applied, cached, saves, timers, answers, loads, runTimers, settle };
}

test('S2 choosing a theme applies and caches it at once; saving waits and sends only the latest choice', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  assert.equal(h.store.get().status, 'ready');
  h.applied.length = 0;
  h.cached.length = 0;
  h.store.choose('dark');
  assert.deepEqual(h.applied, ['dark'], 'applied in the same call');
  assert.deepEqual(h.cached, ['dark']);
  assert.equal(h.store.get().theme, 'dark');
  assert.equal(h.saves.length, 0, 'nothing sent yet');
  h.store.choose('light');
  h.store.choose('dark');
  assert.equal(h.timers.size, 1, 'one pending save');
  h.runTimers();
  await h.settle();
  assert.deepEqual(h.saves, [{ theme: 'dark', revision: 1 }]);
  assert.equal(h.store.get().revision, 2);
  assert.equal(h.store.get().saving, false);
  assert.equal(h.store.get().notice, 'Tema oscuro guardado.');
});

test('S2 a choice made while a save is in flight is sent after it, with the new revision', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  let release;
  h.answers.push(body => new Promise(resolve => { release = () => resolve({ theme: body.theme, revision: 2 }); }));
  h.store.choose('dark');
  h.runTimers();
  h.store.choose('light');
  h.runTimers();
  assert.equal(h.saves.length, 1, 'the second waits for the first');
  release();
  await h.settle();
  await h.settle();
  assert.deepEqual(h.saves, [{ theme: 'dark', revision: 1 }, { theme: 'light', revision: 2 }]);
  assert.equal(h.store.get().theme, 'light');
  assert.equal(h.store.get().revision, 3);
});

test('S2 a stale revision reloads it and saves the choice again; the screen keeps the choice', async () => {
  const h = harness({ stored: { theme: 'light', revision: 4 } });
  h.store.connect(h.connection);
  await h.settle();
  h.store.get();
  h.answers.push(() => Promise.reject(Object.assign(new Error('stale'), { status: 409 })));
  h.store.choose('dark');
  h.connection.load = () => Promise.resolve({ theme: 'light', revision: 7 });
  h.applied.length = 0;
  h.runTimers();
  await h.settle();
  await h.settle();
  assert.deepEqual(h.saves.map(save => save.revision), [4, 7]);
  assert.deepEqual(h.applied, [], 'never reverted');
  assert.equal(h.store.get().theme, 'dark');
  assert.equal(h.store.get().error, '');
});

test('S2 a failed save keeps the theme on screen and leaves a quiet error', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  h.answers.push(() => Promise.reject(Object.assign(new Error('La API no responde.'), { status: 500 })));
  h.store.choose('dark');
  h.applied.length = 0;
  h.runTimers();
  await h.settle();
  assert.deepEqual(h.applied, []);
  assert.equal(h.store.get().theme, 'dark');
  assert.equal(h.store.get().saving, false);
  assert.equal(h.store.get().error, 'No se pudo guardar el tema. La API no responde.');
});

test('S2 the stored theme applies after connecting unless the user already chose one', async () => {
  const h = harness({ stored: { theme: 'dark', revision: 2 }, local: 'light' });
  h.store.connect(h.connection);
  assert.equal(h.store.get().theme, 'light', 'the cached theme first');
  await h.settle();
  assert.equal(h.store.get().theme, 'dark');
  assert.deepEqual(h.cached, ['dark']);
  const early = harness({ stored: { theme: 'dark', revision: 2 }, local: 'light' });
  early.store.connect(early.connection);
  early.store.choose('light');
  await early.settle();
  assert.equal(early.store.get().theme, 'light');
  assert.equal(early.store.get().revision, 2);
});

test('S2 disconnecting drops the pending save', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  h.store.choose('dark');
  h.store.disconnect();
  assert.equal(h.timers.size, 0);
  assert.equal(h.saves.length, 0);
});

test('S2 the theme toggle never waits for the save and the root does not hold the theme state', () => {
  const account = read('app/backoffice/account.jsx');
  assert.ok(!/disabled=\{preference\.saving\}/.test(account), 'the toggle and the menu item stay enabled');
  assert.match(account, /useSyncExternalStore/);
  const workspace = read('app/backoffice/workspace.jsx');
  assert.ok(!/useThemePreference\(/.test(workspace), 'Backoffice does not re-render on a theme change');
  for (const file of ['style.css', 'brand.css', 'orders.css', 'business.css', 'field-notebook.css', 'help.css']) {
    assert.ok(!/transition:\s*all/.test(read(`app/backoffice/${file}`)), file);
  }
});

// S3: field widths

const formEntities = ['contractors', 'inputs', 'clients', 'commercial-firms', 'fields', 'plots', 'providers', 'provider-contacts', 'staff',
  'labor-types', 'crops', 'campaigns', 'stages', 'plot-crops'];
const widthOf = (entity, key) => fieldWidth(entities[entity].fields.find(field => field.key === key));

test('S3 every form field has a width: narrow, wide or full', () => {
  for (const entity of formEntities) {
    for (const field of entities[entity].fields) assert.ok(['narrow', 'wide', 'full'].includes(fieldWidth(field)), `${entity}.${field.key}`);
  }
  assert.equal(widthClass('wide'), 'bo-width-wide');
});

test('S3 names, email and website are wide; address, producers, notes and descriptions take the row', () => {
  for (const [entity, key] of [['clients', 'name'], ['contractors', 'name'], ['inputs', 'commercialName'], ['inputs', 'activeIngredient'],
    ['staff', 'fullName'], ['provider-contacts', 'name'], ['crops', 'name'], ['campaigns', 'name'], ['stages', 'name'],
    ['labor-types', 'name'], ['commercial-firms', 'name'], ['fields', 'name'], ['plots', 'name'],
    ['clients', 'email'], ['contractors', 'email'], ['staff', 'email'], ['contractors', 'website']]) {
    assert.equal(widthOf(entity, key), 'wide', `${entity}.${key}`);
  }
  // soil-section-provider-email S3: the provider's name takes the row, so its form has no holes; round-density S4a puts
  // its Email and Sitio web on one row, one column each.
  assert.equal(widthOf('providers', 'name'), 'full');
  for (const key of ['email', 'website']) assert.equal(widthOf('providers', key), 'narrow', `providers.${key}`);
  for (const [entity, key] of [['clients', 'address'], ['clients', 'producers'], ['contractors', 'notes'], ['providers', 'notes'],
    ['staff', 'notes'], ['labor-types', 'description']]) {
    assert.equal(widthOf(entity, key), 'full', `${entity}.${key}`);
  }
});

// soil-section-provider-email S3: fixed selects with a long option (provider kind, tenure, categories, plot crop position)
// became wide; the short ones stay narrow.
test('S3 CUIT, phone, numbers, units and fixed selects stay narrow', () => {
  for (const [entity, key] of [['clients', 'taxId'], ['clients', 'phone'], ['contractors', 'phone'], ['inputs', 'unit'], ['inputs', 'doseMin'],
    ['inputs', 'mixOrder'], ['plots', 'areaHectares'], ['plots', 'code'], ['stages', 'sortOrder'],
    ['provider-contacts', 'role'], ['staff', 'role'], ['plot-crops', 'role']]) {
    assert.equal(widthOf(entity, key), 'narrow', `${entity}.${key}`);
  }
  // round-density S11: "Próximo Nº de orden (opcional)" and "Costo de referencia (opcional)" need two columns to read
  // on one line.
  assert.equal(widthOf('commercial-firms', 'nextWorkOrderNumber'), 'wide');
  assert.equal(widthOf('inputs', 'referenceCost'), 'wide');
});

test('S3 the CRUD form grid gives wide fields two columns and full fields the row', () => {
  const style = read('app/backoffice/style.css');
  assert.match(style, /\.bo-width-wide\)?\{grid-column:span 2\}/);
  assert.match(style, /\.bo-width-full\)?\{grid-column:1\/-1\}/);
  const field = read('app/backoffice/field.jsx');
  assert.match(field, /widthClass\(/);
  const users = read('app/backoffice/users.jsx');
  assert.match(users, /width="wide"/);
});
