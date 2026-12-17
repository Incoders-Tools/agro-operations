// odd/tasks/round-polish-delete-notebook.md, T2: the side panel states (S9), the focus of a new or edited record (S2),
// the form notice under the top bar (S3), the list panel headers (S5), no page-level horizontal scroll (S1) and the
// blocking loader over the viewport (S13).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBlocking } from '../app/backoffice/blocking.mjs';
import { createFocusRequests, firstEditableId } from '../app/backoffice/focus-flow.mjs';
import {
  createLayoutPreference, emptyLayout, panelButtons, panelState, panelStep, readLayout, sectionLayout,
} from '../app/backoffice/layout-preference.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');
const style = read('app/backoffice/style.css');

// S9: hidden | open | pinned

test('S9 the stored choice is pinned or hidden; the earlier "shown" reads as pinned and pinned is the default', () => {
  assert.deepEqual(readLayout({ panels: { staff: 'shown', crops: 'pinned', inputs: 'hidden', stages: 'open' } }).panels,
    { staff: 'pinned', crops: 'pinned', inputs: 'hidden' }, '"open" is never stored');
  assert.equal(sectionLayout(emptyLayout, 'contractors').panel, 'pinned');
});

test('S9 the panel on screen: pinned whatever the session did; else open while the user opened it, else hidden', () => {
  assert.equal(panelState('pinned', false), 'pinned');
  assert.equal(panelState('pinned', true), 'pinned');
  assert.equal(panelState('hidden', false), 'hidden');
  assert.equal(panelState('hidden', true), 'open');
});

test('S9 hidden -> Nuevo or Editar opens it; open -> Fijar pins it, Ocultar hides it; pinned -> only Desfijar, back to open', () => {
  const hidden = { stored: 'hidden', open: false };
  const open = panelStep(hidden, 'open');
  assert.deepEqual(open, { stored: 'hidden', open: true });
  const pinned = panelStep(open, 'pin');
  assert.equal(panelState(pinned.stored, pinned.open), 'pinned');
  assert.equal(pinned.stored, 'pinned', 'pinning is stored');
  assert.deepEqual(panelStep(pinned, 'hide'), pinned, 'a pinned panel cannot be hidden');
  const unpinned = panelStep(pinned, 'unpin');
  assert.deepEqual(unpinned, { stored: 'hidden', open: true }, 'unpinning leaves it open and stores the last choice that is not pinned');
  assert.deepEqual(panelStep(open, 'hide'), hidden, 'hiding is stored');
  assert.deepEqual(panelStep(hidden, 'unpin'), hidden);
  assert.deepEqual(panelStep(pinned, 'open'), pinned);
});

test('S9 saving or discarding never changes a pinned panel; an open one closes', () => {
  const pinned = { stored: 'pinned', open: false };
  assert.deepEqual(panelStep(pinned, 'settle'), pinned);
  assert.deepEqual(panelStep({ stored: 'pinned', open: true }, 'settle'), { stored: 'pinned', open: true });
  assert.deepEqual(panelStep({ stored: 'hidden', open: true }, 'settle'), { stored: 'hidden', open: false });
  assert.deepEqual(panelStep({ stored: 'hidden', open: false }, 'settle'), { stored: 'hidden', open: false });
});

test('S9 the top bar offers Fijar and Ocultar while open, only Desfijar (pressed) while pinned, nothing while hidden', () => {
  assert.deepEqual(panelButtons('hidden'), []);
  assert.deepEqual(panelButtons('open'), [
    { action: 'pin', label: 'Fijar formulario', icon: 'pin', pressed: false },
    { action: 'hide', label: 'Ocultar formulario', icon: 'panel-hide' },
  ]);
  assert.deepEqual(panelButtons('pinned'), [{ action: 'unpin', label: 'Desfijar formulario', icon: 'pin', pressed: true }]);
});

test('S9 a pinned choice is cached as pinned and sent to the API as its stored value "shown"', async () => {
  const timers = [];
  const store = createLayoutPreference({ schedule: fn => { timers.push(fn); return timers.length; }, cancel: () => {}, delay: 1 });
  const saves = [];
  const cached = [];
  store.connect({ local: null, cache: layout => cached.push(layout), load: () => Promise.resolve({ layout: { panels: { staff: 'shown' } } }),
    save: body => { saves.push(body); return Promise.resolve({}); } });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(sectionLayout(store.get(), 'staff').panel, 'pinned', 'the API value "shown" reads as pinned');
  store.choose('crops', { panel: 'pinned' });
  store.choose('inputs', { panel: 'hidden' });
  assert.equal(cached.at(-1).panels.crops, 'pinned');
  timers.splice(0).forEach(run => run());
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(saves, [{ section: 'crops', panel: 'shown' }, { section: 'inputs', panel: 'hidden' }]);
});

test('S9 the screens drive the panel through the shared hook and settle it after a save or a discard', () => {
  const layout = read('app/backoffice/layout-controls.jsx');
  assert.match(layout, /panelButtons\(/);
  assert.match(layout, /panelStep\(/);
  for (const file of ['records.jsx', 'users.jsx', 'soil-analyses.jsx', 'generic.jsx']) {
    assert.match(read(`app/backoffice/${file}`), /panel\??\.settle\(\)/, file);
  }
  for (const file of ['catalogs.jsx', 'generic.jsx', 'providers.jsx', 'clients.jsx', 'staff.jsx', 'users.jsx', 'soil-analyses.jsx']) {
    assert.doesNotMatch(read(`app/backoffice/${file}`), /editing: Boolean\(/, `${file} passes the record itself, so another Editar opens the panel again`);
  }
});

// S2: focus the first field after a user action

test('S2 the first editable field: enabled, visible and not read-only, in form order', () => {
  const controls = [
    { id: 'a', disabled: true, hidden: false, readOnly: false },
    { id: 'b', disabled: false, hidden: true, readOnly: false },
    { id: 'c', disabled: false, hidden: false, readOnly: true },
    { id: 'd', disabled: false, hidden: false, readOnly: false },
    { id: 'e', disabled: false, hidden: false, readOnly: false },
  ];
  assert.equal(firstEditableId(controls), 'd');
  assert.equal(firstEditableId([]), null);
});

test('S2 a focus request is taken once and only shortly after the action; nothing is focused without one', () => {
  let now = 1000;
  const requests = createFocusRequests({ now: () => now, ttl: 1500 });
  assert.equal(requests.take(), false, 'the initial page load focuses nothing');
  requests.request();
  now += 200;
  assert.equal(requests.take(), true);
  assert.equal(requests.take(), false, 'taken once');
  requests.request();
  now += 1501;
  assert.equal(requests.take(), false, 'a stale request is dropped');
});

test('S2 Nuevo, Editar, Descartar and a create ask for the focus; the top bar takes it for its form', () => {
  const actions = read('app/backoffice/form-actions.jsx');
  assert.match(actions, /formFocus\.take\(\)/);
  assert.match(actions, /focusFirstField\(/);
  assert.match(actions, /formFocus\.request\(\)/, 'Descartar');
  assert.match(read('app/backoffice/layout-controls.jsx'), /formFocus\.request\(\)/, 'Nuevo of a hidden panel');
  const records = read('app/backoffice/records.jsx');
  assert.match(records, /formFocus\.request\(\)/, 'Editar and Nuevo of a list, and a create');
  for (const file of ['users.jsx', 'soil-analyses.jsx', 'seed-analyses.jsx', 'quotes.jsx', 'orders.jsx']) {
    assert.match(read(`app/backoffice/${file}`), /formFocus\.request\(\)/, file);
  }
});

// S3: the notice under the top bar

test('S3 the notice of a failed submit renders under the top bar, in the form body, with an icon close button', () => {
  const validation = read('app/backoffice/form-validation.jsx');
  assert.match(validation, /export function FormNotice/);
  assert.match(validation, /aria-label="Cerrar aviso"/);
  assert.match(validation, /<Icon name="close"/);
  assert.match(validation, /hosted/, 'a form with a top bar leaves the notice to it');
  const actions = read('app/backoffice/form-actions.jsx');
  assert.match(actions, /<\/div>\s*<FormNotice \/>/, 'right after the bar');
  assert.match(style, /\.bo-form-summary\{[^}]*align-items:center[^}]*\}/);
  assert.match(style, /\.bo-notice-close\{[^}]*width:32px;height:32px;margin:0[^}]*\}/);
  assert.match(style, /\.bo-notice-close:focus-visible\{outline:2px solid var\(--brand-accent\);outline-offset:2px\}/);
});

// S5: list panel headers

test('S5 a list header keeps title and actions on one row; the actions wrap as a group; the description sits below', () => {
  assert.match(style, /\.bo-section-head\{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px\}/);
  assert.match(style, /\.bo-app \.bo-section-head>:is\(h2,\.bo-title-row\)\{flex:1 1 auto;min-width:0;margin:0\}/);
  assert.match(style, /\.bo-section-head>div:last-child:not\(\.bo-title-row\)\{flex:0 1 auto;max-width:100%;margin-left:auto;justify-content:flex-end\}/);
  assert.match(style, /\.bo-app \.bo-list>\.bo-section-head\+\.bo-list-note\{margin:0 0 12px\}/);
  const records = read('app/backoffice/records.jsx');
  assert.match(records, /<\/div><\/div>\s*\{description && <p className="bo-list-note">/, 'the description follows the header, never inside it');
});

// S1: no page-level horizontal scroll

test('S1 the page never scrolls sideways: the root clips the x axis and grid children may shrink', () => {
  assert.match(style, /\.bo-root\{overflow-x:clip\}/);
  assert.match(style, /\.bo-columns>\*,\.bo-busy-zone>\*\{min-width:0\}/);
  assert.doesNotMatch(style, /\.bo-root\{[^}]*overflow-x:hidden/, 'hidden would break the sticky bars');
});

// S13: the blocking loader

test('S13 the blocking state counts overlapping loads and shows the latest label until the last ends', () => {
  const blocking = createBlocking();
  const seen = [];
  blocking.subscribe(() => seen.push(blocking.get()));
  assert.deepEqual(blocking.get(), { active: false, label: '' });
  const first = blocking.acquire('Cargando clientes…');
  const second = blocking.acquire('Cargando campo…');
  assert.deepEqual(blocking.get(), { active: true, label: 'Cargando campo…' });
  second();
  assert.deepEqual(blocking.get(), { active: true, label: 'Cargando clientes…' });
  second();
  assert.deepEqual(blocking.get(), { active: true, label: 'Cargando clientes…' }, 'releasing twice is harmless');
  first();
  assert.deepEqual(blocking.get(), { active: false, label: '' });
  assert.equal(seen.length, 4);
  assert.equal(blocking.get(), blocking.get(), 'a stable snapshot');
});

test('S13 the loader is fixed over the viewport and centred; the app behind it is inert and busy while it shows', () => {
  assert.match(style, /\.bo-blocking\{position:fixed;inset:0;z-index:200;display:grid;place-items:center/);
  assert.match(style, /@media\(prefers-reduced-motion:no-preference\)\{\.bo-blocking\{animation:/);
  const overlay = read('app/backoffice/blocking-overlay.jsx');
  assert.match(overlay, /\.inert = true/);
  assert.match(overlay, /setAttribute\('aria-busy', 'true'\)/);
  assert.match(overlay, /\.inert = false/);
  assert.match(overlay, /role="status"/);
  assert.match(read('app/backoffice/shell.jsx'), /<BlockingOverlay \/>/);
  const records = read('app/backoffice/records.jsx');
  assert.match(records, /blocking\.acquire\(/);
});
