import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { api, apiPage, errorMessage } from '../app/backoffice/api.mjs';
import {
  currentState, notebookTimeline, orderStatusSummary, pinnedOrders, plotOrdersIdle, plotOrdersReducer, plotOrdersStatus,
} from '../app/backoffice/field-notebook.mjs';
import { optionLabel } from '../app/backoffice/schema.mjs';
import {
  editableOrder, importedBadge, isImported, orderPageSize, orderPagesIdle, orderPagesReducer, orderPagesView, orderQuery, plotOrderLimit,
  plotOrdersQuery, statusFilters, statuses, totalCount,
} from '../app/backoffice/work-orders.mjs';

// odd/tasks/import-historical-orders.md, T3 (S3): imported orders, the paged OT list and the notebook by plot id.

const read = relative => readFileSync(fileURLToPath(new URL(`../${relative}`, import.meta.url)), 'utf8');

test('S3 status importada: label, filter option, badge and read-only', () => {
  assert.equal(optionLabel(statuses, 'importada'), 'Importada');
  assert.deepEqual(statuses.map(row => row.value), ['emitida', 'realizada', 'cancelada', 'importada']);
  assert.deepEqual(statusFilters, [{ value: 'emitida', label: 'Emitidas' }, { value: 'realizada', label: 'Realizadas' },
    { value: 'cancelada', label: 'Canceladas' }, { value: 'importada', label: 'Importadas' }]);
  assert.equal(importedBadge, 'Importada, sin verificar');
  assert.equal(isImported('importada'), true);
  assert.equal(isImported('realizada'), false);
  assert.equal(editableOrder('emitida'), true);
  for (const status of ['importada', 'realizada', 'cancelada', undefined]) assert.equal(editableOrder(status), false, status);
});

test('S3 the importada pill has its own colour from theme variables', () => {
  const css = read('app/backoffice/style.css');
  const rule = /\.bo-status-importada\{([^}]*)\}/.exec(css)?.[1];
  assert.ok(rule, 'bo-status-importada rule');
  assert.match(rule, /background:var\(--brand-[a-z-]+\)/);
  assert.match(rule, /color:var\(--brand-[a-z-]+\)/);
  assert.doesNotMatch(rule, /#[0-9a-f]{3,6}/i);
});

test('S3 the list request carries plotId, limit and offset when set', () => {
  assert.equal(orderPageSize, 100);
  assert.equal(orderQuery({ firmId: 'f1', status: 'importada', q: '', limit: 100, offset: 0 }), 'work-orders?firmId=f1&status=importada&limit=100&offset=0');
  assert.equal(orderQuery({ q: 'x', limit: 100, offset: 200 }), 'work-orders?q=x&limit=100&offset=200');
  assert.equal(plotOrderLimit, 500);
  assert.equal(plotOrdersQuery('p 1'), 'work-orders?plotId=p+1&limit=500');
  // Without paging the request stays as before.
  assert.equal(orderQuery({ firmId: '', status: '', q: '' }), 'work-orders');
});

test('S3 X-Total-Count: a non-negative integer, else null', () => {
  assert.equal(totalCount('6381'), 6381);
  assert.equal(totalCount(' 0 '), 0);
  for (const value of [null, undefined, '', '-1', '1.5', 'abc', '12abc']) assert.equal(totalCount(value), null, String(value));
});

test('S3 apiPage returns the parsed body and the total header; api errors still map to Spanish', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify([{ id: 'w1' }]), { status: 200, headers: { 'X-Total-Count': '250' } });
    assert.deepEqual(await apiPage('work-orders?limit=100&offset=0'), { data: [{ id: 'w1' }], total: 250 });
    globalThis.fetch = async () => new Response('[]', { status: 200 });
    assert.deepEqual(await apiPage('work-orders'), { data: [], total: null });
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Limit must be between 1 and 500' }), { status: 400 });
    await assert.rejects(apiPage('work-orders?limit=0'), { message: 'El tamaño de página debe estar entre 1 y 500.', status: 400 });
  } finally { globalThis.fetch = original; }
  assert.equal(errorMessage(400, { error: 'Offset must not be negative' }), 'La posición de la página no puede ser negativa.');
  assert.equal(errorMessage(409, { error: 'Work order is not editable' }), 'Esta orden ya no se puede editar.');
});

test('S3 preserve: api() still returns the parsed body, null for 204, and throws the Spanish message', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify([{ id: 'w1' }]), { status: 200, headers: { 'X-Total-Count': '1' } });
    assert.deepEqual(await api('work-orders'), [{ id: 'w1' }]);
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await api('client-providers/x', { method: 'DELETE' }), null);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Work order is not editable' }), { status: 409 });
    await assert.rejects(api('work-orders/x/complete', { method: 'POST' }), { message: 'Esta orden ya no se puede editar.', status: 409 });
  } finally { globalThis.fetch = original; }
});

const rows = (from, count) => Array.from({ length: count }, (_, n) => ({ id: `w${from + n}` }));

test('S3 paging: first page, "Cargar más" appends, the end hides it and a new load resets', () => {
  let state = orderPagesReducer(orderPagesIdle, { type: 'load' });
  assert.equal(state.loading, true);
  state = orderPagesReducer(state, { type: 'page', rows: rows(0, 100), total: 250, offset: 0 });
  assert.deepEqual(orderPagesView(state), { shown: 100, total: 250, hasMore: true, nextOffset: 100, label: 'Mostrando 100 de 250' });
  assert.equal(state.loading, false);
  state = orderPagesReducer(state, { type: 'more' });
  assert.equal(state.more, true);
  state = orderPagesReducer(state, { type: 'page', rows: rows(100, 100), total: 250, offset: 100 });
  assert.equal(state.more, false);
  assert.deepEqual(orderPagesView(state), { shown: 200, total: 250, hasMore: true, nextOffset: 200, label: 'Mostrando 200 de 250' });
  // A row that shifted into the next page (a new order meanwhile) shows once.
  state = orderPagesReducer(state, { type: 'page', rows: [{ id: 'w199' }, ...rows(200, 49)], total: 250, offset: 200 });
  assert.deepEqual(orderPagesView(state), { shown: 249, total: 250, hasMore: false, nextOffset: 250, label: 'Mostrando 249 de 250' });
  // A filter or search starts again from the first page.
  state = orderPagesReducer(orderPagesReducer(state, { type: 'load' }), { type: 'page', rows: rows(0, 3), total: 3, offset: 0 });
  assert.deepEqual(orderPagesView(state), { shown: 3, total: 3, hasMore: false, nextOffset: 3, label: 'Mostrando 3 de 3' });
});

test('S3 paging: failures and an empty page always end the loading; no header falls back to a full page', () => {
  let state = orderPagesReducer(orderPagesReducer(orderPagesIdle, { type: 'load' }), { type: 'failed' });
  assert.equal(state.loading, false);
  state = orderPagesReducer(orderPagesReducer(orderPagesIdle, { type: 'load' }), { type: 'page', rows: rows(0, 100), total: 300, offset: 0 });
  state = orderPagesReducer(orderPagesReducer(state, { type: 'more' }), { type: 'failed' });
  assert.equal(state.more, false);
  assert.equal(orderPagesView(state).hasMore, true, 'the button stays to retry');
  // The total was stale: an empty page ends the list.
  state = orderPagesReducer(orderPagesReducer(state, { type: 'more' }), { type: 'page', rows: [], total: 300, offset: 100 });
  assert.equal(orderPagesView(state).hasMore, false);
  // Without X-Total-Count: a full page may have more, a short one is the end.
  state = orderPagesReducer(orderPagesIdle, { type: 'page', rows: rows(0, 100), total: null, offset: 0 });
  assert.deepEqual(orderPagesView(state), { shown: 100, total: 100, hasMore: true, nextOffset: 100, label: 'Mostrando 100' });
  state = orderPagesReducer(state, { type: 'page', rows: rows(100, 5), total: null, offset: 100 });
  assert.deepEqual(orderPagesView(state), { shown: 105, total: 105, hasMore: false, nextOffset: 105, label: 'Mostrando 105' });
});

const summary = (id, issuedOn, status, number = 1) => ({ id, firmId: 'firm', number, issuedOn, laborTypeId: 'pulv', contractorId: 'con', status, fieldIds: ['f1'] });

test('S3 "Última orden" is the newest realizada or importada; pending counts only emitida', () => {
  const summaries = [summary('w5', '2026-03-01', 'emitida', 5), summary('w4', '2026-02-01', 'cancelada', 4), summary('w3', '2025-12-01', 'importada', 3),
    summary('w2', '2025-11-01', 'realizada', 2), summary('w1', '2025-10-01', 'emitida', 1)];
  const state = currentState({ plotId: 'p1', summaries });
  assert.equal(state.lastDone.id, 'w3');
  assert.deepEqual(state.pending.map(row => row.id), ['w5', 'w1']);
  const realizadaNewer = [summary('w9', '2026-01-02', 'realizada', 9), summary('w8', '2026-01-01', 'importada', 8)];
  assert.equal(currentState({ plotId: 'p1', summaries: realizadaNewer }).lastDone.id, 'w9');
  assert.deepEqual(currentState({ plotId: 'p1', summaries: [summary('w1', '2026-01-01', 'importada')] }).pending, []);
  // The loaded details give the same answer when no summaries are given.
  const order = (id, issuedOn, status) => ({ ...summary(id, issuedOn, status), plots: [{ plotId: 'p1', workedAreaHectares: 1 }], lines: [] });
  assert.equal(currentState({ plotId: 'p1', orders: [order('a', '2024-01-01', 'realizada'), order('b', '2024-02-01', 'importada')] }).lastDone.id, 'b');
});

test('S3 the "Estado" fact names whether the last order was realizada or importada', () => {
  assert.equal(orderStatusSummary({ pending: 0, lastDone: '01/12/2025', lastLabel: 'importada' }), 'Sin órdenes pendientes · última importada 01/12/2025');
  assert.equal(orderStatusSummary({ pending: 2, lastDone: '01/12/2025' }), '2 órdenes pendientes · última realizada 01/12/2025');
});

test('S3 history entries of imported orders carry the badge; a summary without plots or lines still renders', () => {
  const refs = { firms: [{ id: 'firm', name: 'Firma' }], labors: [{ id: 'pulv', name: 'Pulverización', abbreviation: null }], contractors: [{ id: 'con', name: 'Propio' }] };
  const detail = { ...summary('w3', '2025-12-01', 'importada', 3), plots: [{ plotId: 'p1', workedAreaHectares: 14 }], lines: [] };
  const [entry] = notebookTimeline({ plotId: 'p1', orders: [detail], refs });
  assert.equal(entry.statusLabel, 'Importada');
  assert.equal(entry.badge, 'Importada, sin verificar');
  const [done] = notebookTimeline({ plotId: 'p1', orders: [{ ...detail, id: 'w2', status: 'realizada' }], refs });
  assert.equal(done.badge, null);
});

test('S3 the plot loader keeps the total and reads extra details for the current state', () => {
  const candidates = rows(0, 45);
  let state = plotOrdersReducer(plotOrdersReducer(plotOrdersIdle, { type: 'start' }), { type: 'candidates', candidates, total: 645 });
  assert.equal(state.total, 645);
  state = plotOrdersReducer(state, { type: 'batch', details: rows(0, 20) });
  assert.deepEqual(plotOrdersStatus(state), { loading: false, settled: true, noData: false, unchecked: 25 });
  state = plotOrdersReducer(state, { type: 'pinned', details: [{ id: 'w40' }, null] });
  assert.deepEqual(state.pinned.map(row => row.id), ['w40']);
  assert.equal(state.checked, 20, 'pinned reads do not count as checked');
  // Without a total header the total is the candidates.
  assert.equal(plotOrdersReducer(plotOrdersIdle, { type: 'candidates', candidates: rows(0, 3) }).total, 3);
});

test('S3 the current state reads the details of its orders when the first batch does not', () => {
  const summaries = [...Array.from({ length: 25 }, (_, n) => summary(`c${n}`, '2026-05-01', 'cancelada', 100 - n)),
    summary('e1', '2026-04-01', 'emitida', 50), summary('i1', '2026-03-01', 'importada', 40), summary('e0', '2026-02-01', 'emitida', 30)];
  assert.deepEqual(pinnedOrders(summaries).map(row => row.id), ['i1', 'e1']);
  assert.deepEqual(pinnedOrders(summaries, 30), []);
  assert.deepEqual(pinnedOrders([]), []);
});
