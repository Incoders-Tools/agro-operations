// odd/tasks/round-density-notes-dashboard.md, T3: the per-user create panel (S14) and list or cards view (S16) stored in
// a local cache and saved to /me/preferences/layout in the background, the revision handoff to the theme store, the
// sortable OT list (S17) and the menu moves (S18, S20).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createLayoutPreference, emptyLayout, layoutStorageKey, panelColumnsClass, readLayout, sectionLayout, viewOptions, withChoice,
} from '../app/backoffice/layout-preference.mjs';
import { groupOf, navigationGroups, navigationPinned, sectionTitle } from '../app/backoffice/navigation.mjs';
import { createThemePreference } from '../app/backoffice/theme-preference.mjs';
import {
  defaultOrderSort, firstSortDirection, nextOrderSort, orderQuery, orderSortColumns, orderSortOptions, readOrderSortOption, sortState,
} from '../app/backoffice/work-orders.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');
const style = read('app/backoffice/style.css');

// The layout store with fake timers, cache and API.
function harness({ local = null, server = { theme: 'light', revision: 0, layout: {} }, delay = 500, retryDelay = 5000 } = {}) {
  const timers = new Map();
  let next = 0;
  const store = createLayoutPreference({
    schedule: (fn, ms) => { timers.set(++next, { fn, ms }); return next; },
    cancel: id => timers.delete(id),
    delay, retryDelay,
  });
  const cached = [];
  const saves = [];
  const saved = [];
  const answers = [];
  const connection = {
    local,
    cache: layout => cached.push(layout),
    load: () => Promise.resolve(server),
    save: body => {
      saves.push(body);
      const answer = answers.shift() ?? (() => Promise.resolve({ theme: 'light', revision: 1, layout: {} }));
      return answer(body);
    },
    onSaved: value => saved.push(value),
  };
  const runTimers = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(timer => timer.fn()); };
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  return { store, connection, timers, cached, saves, saved, answers, runTimers, settle };
}

// S14, S16: the stored layout

test('S14 S16 a stored layout keeps only valid sections and choices; text or objects are read alike', () => {
  assert.deepEqual(readLayout(null), { panels: {}, views: {} });
  assert.deepEqual(readLayout('not json'), { panels: {}, views: {} });
  assert.deepEqual(readLayout('[1]'), { panels: {}, views: {} });
  const raw = { panels: { contractors: 'hidden', staff: 'shown', 'Bad Key': 'hidden', crops: 'maybe' }, views: { 'work-orders': 'cards', clients: 'grid' }, extra: 1 };
  // round-polish S9: the earlier "shown" reads as pinned.
  const expected = { panels: { contractors: 'hidden', staff: 'pinned' }, views: { 'work-orders': 'cards' } };
  assert.deepEqual(readLayout(raw), expected);
  assert.deepEqual(readLayout(JSON.stringify(raw)), expected);
  assert.deepEqual(readLayout({ panels: [], views: 'x' }), { panels: {}, views: {} });
  assert.deepEqual(readLayout({ panels: { [`a${'b'.repeat(64)}`]: 'hidden' } }), { panels: {}, views: {} }, 'a section has at most 64 characters');
});

test('S14 S16 each identity has its own cache key; a section defaults to the panel pinned and the list view', () => {
  assert.equal(layoutStorageKey(' Ana@Example.com '), 'terra-ia.backoffice.layout:ana@example.com');
  assert.equal(layoutStorageKey(''), null);
  assert.equal(layoutStorageKey(undefined), null);
  assert.deepEqual(sectionLayout(emptyLayout, 'contractors'), { panel: 'pinned', view: 'list' });
  assert.deepEqual(sectionLayout(emptyLayout, 'plot-search', { view: 'cards' }), { panel: 'pinned', view: 'cards' });
  const layout = withChoice(emptyLayout, 'contractors', { panel: 'hidden' });
  assert.deepEqual(sectionLayout(layout, 'contractors'), { panel: 'hidden', view: 'list' });
  assert.deepEqual(withChoice(layout, 'contractors', { view: 'cards' }), { panels: { contractors: 'hidden' }, views: { contractors: 'cards' } });
  assert.deepEqual(emptyLayout, { panels: {}, views: {} }, 'withChoice never changes its input');
});

// The panel states themselves (round-polish S9) are covered in round-polish-shell.test.mjs.
test('S14 the columns name the hidden state and the motion', () => {
  assert.equal(panelColumnsClass(true, false), 'bo-columns');
  assert.equal(panelColumnsClass(false, false), 'bo-columns bo-panel-hidden');
  assert.equal(panelColumnsClass(false, true), 'bo-columns bo-panel-hidden bo-panel-motion');
  assert.equal(panelColumnsClass(true, true), 'bo-columns bo-panel-motion');
});

test('S16 the view switch offers Lista and Tarjetas', () => {
  assert.deepEqual(viewOptions, [{ value: 'list', label: 'Lista' }, { value: 'cards', label: 'Tarjetas' }]);
});

// S14, S16: the store

test('S14 connecting reads the cached layout at once, before the API answers', async () => {
  const h = harness({ local: JSON.stringify({ panels: { contractors: 'hidden' }, views: {} }) });
  assert.deepEqual(h.store.get(), emptyLayout, 'nothing before connecting');
  h.store.connect(h.connection);
  assert.deepEqual(h.store.get(), { panels: { contractors: 'hidden' }, views: {} }, 'synchronous');
  await h.settle();
});

test('S14 S16 the API layout hydrates the cache; local-only sections stay; a choice made meanwhile wins', async () => {
  let resolve;
  const h = harness({ local: JSON.stringify({ panels: { contractors: 'hidden', staff: 'hidden' }, views: { crops: 'cards' } }) });
  h.connection.load = () => new Promise(done => { resolve = done; });
  let notified = 0;
  h.store.subscribe(() => { notified += 1; });
  h.store.connect(h.connection);
  h.store.choose('inputs', { view: 'cards' });
  await Promise.resolve();
  resolve({ theme: 'dark', revision: 3, layout: { panels: { contractors: 'shown' }, views: { inputs: 'list', 'work-orders': 'cards' } } });
  await h.settle();
  const expected = { panels: { contractors: 'pinned', staff: 'hidden' }, views: { crops: 'cards', inputs: 'cards', 'work-orders': 'cards' } };
  assert.deepEqual(h.store.get(), expected);
  assert.deepEqual(h.cached.at(-1), expected, 'the cache holds the merged layout');
  assert.ok(notified >= 3, 'subscribers hear the connect, the choice and the hydration');
});

test('S14 a choice applies and caches at once; the save waits and sends one PUT per section with the latest choice', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  h.store.choose('contractors', { panel: 'hidden' });
  assert.deepEqual(sectionLayout(h.store.get(), 'contractors'), { panel: 'hidden', view: 'list' });
  assert.deepEqual(h.cached.at(-1), { panels: { contractors: 'hidden' }, views: {} });
  assert.equal(h.saves.length, 0, 'nothing is sent at once');
  h.store.choose('contractors', { view: 'cards' });
  h.store.choose('staff', { view: 'cards' });
  assert.equal(h.timers.size, 2, 'one debounced save per section');
  assert.deepEqual([...h.timers.values()].map(timer => timer.ms), [500, 500]);
  h.runTimers();
  await h.settle();
  assert.deepEqual(h.saves, [{ section: 'contractors', panel: 'hidden', view: 'cards' }, { section: 'staff', view: 'cards' }]);
  assert.deepEqual(h.saved.map(value => value.revision), [1, 1], 'every answer goes to onSaved (the theme revision handoff)');
  assert.equal(h.timers.size, 0);
});

test('S14 invalid sections or choices are ignored and never sent', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  const before = h.store.get();
  h.store.choose('Bad Key', { panel: 'hidden' });
  h.store.choose('contractors', { panel: 'folded', view: 'grid' });
  h.store.choose('contractors', {});
  assert.equal(h.store.get(), before);
  assert.equal(h.timers.size, 0);
  assert.equal(h.cached.length, 1, 'only the hydration wrote the cache');
});

test('S14 a failed save keeps the local choice, retries once later and then stops without an error', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  const failure = () => Promise.reject(Object.assign(new Error('La API no responde.'), { status: 500 }));
  h.answers.push(failure, failure);
  h.store.choose('staff', { panel: 'hidden' });
  h.runTimers();
  await h.settle();
  assert.equal(h.saves.length, 1);
  assert.deepEqual(sectionLayout(h.store.get(), 'staff').panel, 'hidden', 'the screen keeps the choice');
  assert.deepEqual([...h.timers.values()].map(timer => timer.ms), [5000], 'one retry, later');
  h.runTimers();
  await h.settle();
  assert.equal(h.saves.length, 2);
  assert.deepEqual(h.saves[1], { section: 'staff', panel: 'hidden' });
  assert.equal(h.timers.size, 0, 'no second retry');
  assert.equal(sectionLayout(h.store.get(), 'staff').panel, 'hidden');
  assert.equal(h.saved.length, 0);
  // A later choice of the section is saved normally.
  h.store.choose('staff', { panel: 'shown' });
  h.runTimers();
  await h.settle();
  assert.deepEqual(h.saves[2], { section: 'staff', panel: 'shown' });
});

test('S14 a choice made while the same section saves is sent after that save, never two at once', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  let finish;
  h.answers.push(() => new Promise(done => { finish = done; }));
  h.store.choose('staff', { panel: 'hidden' });
  h.runTimers();
  h.store.choose('staff', { panel: 'shown' });
  h.runTimers();
  await h.settle();
  assert.equal(h.saves.length, 1, 'the second waits for the first');
  finish({ theme: 'light', revision: 1, layout: {} });
  await h.settle();
  await h.settle();
  assert.deepEqual(h.saves, [{ section: 'staff', panel: 'hidden' }, { section: 'staff', panel: 'shown' }]);
});

test('S14 disconnecting drops pending saves; a choice without an identity only changes the screen', async () => {
  const h = harness();
  h.store.connect(h.connection);
  await h.settle();
  h.store.choose('staff', { panel: 'hidden' });
  h.store.disconnect();
  assert.equal(h.timers.size, 0);
  h.store.choose('crops', { view: 'cards' });
  assert.equal(sectionLayout(h.store.get(), 'crops').view, 'cards');
  assert.equal(h.timers.size, 0);
  assert.equal(h.saves.length, 0);
});

// Theme store: the revision of a layout answer

function themeHarness(stored) {
  const timers = new Map();
  let next = 0;
  const store = createThemePreference({
    apply: () => {}, schedule: fn => { timers.set(++next, fn); return next; }, cancel: id => timers.delete(id), delay: 300,
  });
  const saves = [];
  const connection = {
    local: null, cache: () => {}, load: () => Promise.resolve(stored),
    save: body => { saves.push(body); return Promise.resolve({ theme: body.theme, revision: body.revision + 1, layout: {} }); },
  };
  const runTimers = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); };
  return { store, connection, saves, runTimers, settle: () => new Promise(resolve => setTimeout(resolve, 0)) };
}

test('S14 a layout answer that created the preferences hands its revision to the theme store, so a theme save is not stale', async () => {
  const h = themeHarness({ theme: 'light', revision: 0, layout: {} });
  h.store.connect(h.connection);
  await h.settle();
  assert.equal(h.store.get().revision, 0);
  h.store.observe({ theme: 'light', revision: 1, layout: { panels: { staff: 'hidden' }, views: {} } });
  assert.equal(h.store.get().revision, 1);
  h.store.choose('dark');
  h.runTimers();
  await h.settle();
  assert.deepEqual(h.saves, [{ theme: 'dark', revision: 1 }]);
  assert.equal(h.store.get().revision, 2);
});

test('S14 an older or missing revision never lowers the theme store; nothing applies before connecting', async () => {
  const h = themeHarness({ theme: 'dark', revision: 4, layout: {} });
  h.store.observe({ theme: 'light', revision: 9 });
  assert.equal(h.store.get().revision, 0, 'not connected');
  h.store.connect(h.connection);
  await h.settle();
  h.store.observe({ theme: 'light', revision: 2 });
  h.store.observe(null);
  h.store.observe({ theme: 'light' });
  assert.equal(h.store.get().revision, 4);
  assert.equal(h.store.get().theme, 'dark', 'the theme on screen never changes');
});

// S17: the sortable OT list

test('S17 the OT columns sort by their API key; number and date start descending, the rest ascending', () => {
  assert.deepEqual(orderSortColumns.map(column => column.key), ['number', 'date', 'firm', 'labor', 'field', 'status']);
  assert.deepEqual(orderSortColumns.map(column => column.label), ['Nº', 'Fecha', 'Firma', 'Labor', 'Campos', 'Estado']);
  assert.equal(firstSortDirection('number'), 'desc');
  assert.equal(firstSortDirection('date'), 'desc');
  for (const key of ['firm', 'labor', 'field', 'status']) assert.equal(firstSortDirection(key), 'asc', key);
  assert.deepEqual(defaultOrderSort, { key: 'date', dir: 'desc' });
});

test('S17 a header click sorts by its column, a second click reverses it', () => {
  let sort = defaultOrderSort;
  sort = nextOrderSort(sort, 'firm');
  assert.deepEqual(sort, { key: 'firm', dir: 'asc' });
  sort = nextOrderSort(sort, 'firm');
  assert.deepEqual(sort, { key: 'firm', dir: 'desc' });
  sort = nextOrderSort(sort, 'firm');
  assert.deepEqual(sort, { key: 'firm', dir: 'asc' });
  assert.deepEqual(nextOrderSort(sort, 'number'), { key: 'number', dir: 'desc' });
  assert.deepEqual(nextOrderSort(defaultOrderSort, 'date'), { key: 'date', dir: 'asc' }, 'the default is already newest first');
});

test('S17 each header shows aria-sort and an arrow only for the sorted column', () => {
  assert.deepEqual(sortState({ key: 'firm', dir: 'asc' }, 'firm'), { ariaSort: 'ascending', arrow: '↑' });
  assert.deepEqual(sortState({ key: 'firm', dir: 'desc' }, 'firm'), { ariaSort: 'descending', arrow: '↓' });
  assert.deepEqual(sortState({ key: 'firm', dir: 'desc' }, 'date'), { ariaSort: undefined, arrow: '' });
  assert.deepEqual(sortState(defaultOrderSort, 'date'), { ariaSort: 'descending', arrow: '↓' });
});

test('S17 the query sends sort and dir with the filters and the page; the default order sends neither', () => {
  assert.equal(orderQuery({ firmId: 'f1', q: 'x', sort: 'firm', dir: 'asc', limit: 100, offset: 0 }),
    'work-orders?firmId=f1&q=x&sort=firm&dir=asc&limit=100&offset=0');
  assert.equal(orderQuery({ sort: 'number', dir: 'desc', limit: 100, offset: 200 }), 'work-orders?sort=number&dir=desc&limit=100&offset=200');
  assert.equal(orderQuery({ ...defaultOrderSort, limit: 100, offset: 0 }), 'work-orders?limit=100&offset=0', 'newest first stays the API default');
  assert.equal(orderQuery({ sort: 'date', dir: 'asc' }), 'work-orders?sort=date&dir=asc');
  assert.equal(orderQuery({ sort: 'bogus', dir: 'asc' }), 'work-orders', 'an unknown key is never sent');
  assert.equal(orderQuery({ firmId: '', status: '', q: '' }), 'work-orders');
});

test('S17 the cards view orders with "Ordenar por": every column in both directions', () => {
  assert.equal(orderSortOptions.length, orderSortColumns.length * 2);
  assert.deepEqual(orderSortOptions.slice(0, 2), [
    { value: 'number:desc', label: 'Nº (descendente)' }, { value: 'number:asc', label: 'Nº (ascendente)' }]);
  assert.deepEqual(orderSortOptions.slice(2, 4), [
    { value: 'date:desc', label: 'Fecha (más reciente primero)' }, { value: 'date:asc', label: 'Fecha (más antigua primero)' }]);
  assert.deepEqual(orderSortOptions.slice(4, 6), [{ value: 'firm:asc', label: 'Firma (A-Z)' }, { value: 'firm:desc', label: 'Firma (Z-A)' }]);
  assert.deepEqual(readOrderSortOption('labor:desc'), { key: 'labor', dir: 'desc' });
  assert.deepEqual(readOrderSortOption('bogus:asc'), defaultOrderSort);
  assert.deepEqual(readOrderSortOption('firm:up'), defaultOrderSort);
});

// S18, S20: the menu

test('S18 S20 Comparación de presupuestos moves into Planificación and Contratistas into Catálogos', () => {
  assert.deepEqual(navigationPinned.map(item => item.key), ['work-orders', 'plot-search', 'field-notebook', 'dashboard', 'clients', 'inputs']);
  const catalogs = navigationGroups.find(group => group.key === 'catalogs').items.map(item => item.key);
  assert.deepEqual(catalogs, ['providers', 'contractors', 'labor-types', 'stages', 'crops', 'campaigns', 'soil-analyses', 'seed-analyses']);
  const planning = navigationGroups.find(group => group.key === 'planning').items.map(item => item.key);
  assert.deepEqual(planning, ['quote-comparisons', 'plot-campaign-areas', 'recipes', 'recipe-lines']);
  assert.equal(groupOf('contractors'), 'catalogs');
  assert.equal(groupOf('quote-comparisons'), 'planning');
  assert.equal(sectionTitle('contractors'), 'Contratistas');
  assert.equal(sectionTitle('quote-comparisons'), 'Comparación de presupuestos');
});

test('S18 S20 the help describes the new menu places', () => {
  const help = file => read(`../docs/help/${file}`);
  const access = help('acceso-local.md');
  assert.match(access, /\*\*Clientes\*\* e \*\*Insumos\*\*/);
  assert.match(help('contratistas.md'), /Catálogos → Contratistas/);
  assert.match(help('comparacion-de-presupuestos.md'), /Planificación → Comparación de presupuestos/);
  for (const file of ['contratistas.md', 'comparacion-de-presupuestos.md', 'ordenes-de-trabajo.md', 'buscar-lote.md', 'index.md']) {
    if (file !== 'index.md') assert.match(help(file), /^reviewed: 2026-12-(1[6-9]|2\d|3[01])$/m, file);
  }
  const index = help('index.md');
  assert.match(index, /Ocultar formulario/);
  assert.match(index, /Tarjetas/);
  assert.match(help('ordenes-de-trabajo.md'), /Ordenar por/);
});

// S14, S16, S17: the screens use the shared controls

test('S14 every CRUD section with a side form has the hide control and the "Nuevo" button', () => {
  for (const file of ['catalogs.jsx', 'generic.jsx', 'providers.jsx', 'clients.jsx', 'staff.jsx', 'users.jsx', 'soil-analyses.jsx']) {
    const source = read(`app/backoffice/${file}`);
    assert.match(source, /usePanelLayout\(/, file);
    assert.match(source, /PanelShowButton/, file);
    assert.match(source, /panelToggle=|panel=\{panel\}/, file);
  }
  // round-polish S9: the labels live in layout-preference.mjs panelButtons; the control renders them.
  const layout = read('app/backoffice/layout-controls.jsx');
  assert.match(layout, /aria-label=\{button\.label\}/);
  assert.match(layout, /aria-pressed/);
  const labels = read('app/backoffice/layout-preference.mjs');
  for (const label of ['Ocultar formulario', 'Fijar formulario', 'Desfijar formulario']) assert.ok(labels.includes(`label: '${label}'`), label);
  assert.match(read('app/backoffice/form-actions.jsx'), /panelToggle/);
});

test('S16 every list has the List/Cards switch', () => {
  assert.match(read('app/backoffice/records.jsx'), /<ViewToggle/);
  for (const file of ['users.jsx', 'soil-analyses.jsx', 'seed-analyses.jsx', 'quotes.jsx', 'orders.jsx', 'plot-search.jsx']) {
    assert.match(read(`app/backoffice/${file}`), /<ViewToggle/, file);
  }
  const layout = read('app/backoffice/layout-controls.jsx');
  assert.match(layout, /role="group" aria-label=\{label\}/);
  assert.match(layout, /label = 'Vista'/);
});

test('S17 the OT headers are sort buttons and the cards view has "Ordenar por"', () => {
  const orders = read('app/backoffice/orders.jsx');
  assert.match(orders, /aria-sort=/);
  assert.match(orders, /nextOrderSort\(/);
  assert.match(orders, /Ordenar por/);
  assert.match(orders, /\[filters, sort, trackOrders\]/, 'a new sort reloads from the first page');
});

test('S14 S16 the panel slides and the cards keep one size; reduced motion has no animation', () => {
  assert.match(style, /\.bo-panel-hidden/);
  assert.match(style, /transition:grid-template-columns \.2s/);
  assert.match(style, /@media\(prefers-reduced-motion:no-preference\)\{[^}]*\.bo-panel-motion/);
  assert.match(style, /\.bo-cards\{[^}]*grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,260px\),1fr\)\)[^}]*grid-auto-rows:1fr/);
  assert.match(style, /\.bo-table-cards/);
  assert.ok(!/transition:\s*all/.test(style));
});
