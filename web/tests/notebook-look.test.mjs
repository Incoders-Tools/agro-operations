import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  breakParts, campaignShort, currentState, importedRotations, notebookTimeline, orderStatusSummary, plotStamp, stampUnverified,
} from '../app/backoffice/field-notebook.mjs';
import { drawerFocusIndex, navigationPinned } from '../app/backoffice/navigation.mjs';

// odd/tasks/notebook-look-mobile-shell.md, T1 (S1-S3).

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');

const importRecord = (payload, extra = {}) => ({
  id: 'ir1', entityType: 'plot', entityId: 'p1', sourceReference: 'BASEDATOS!12', verified: false, rawPayloadJson: JSON.stringify(payload), ...extra,
});

// S3: both provenance shapes

test('S3 the first import\'s nested "campanias" object yields the same rotations as the "CAMPAÑA yy-yy" keys', () => {
  const current = importedRotations([importRecord({ CODIGO: 'L-1', 'CAMPAÑA 22-23': 'PASTURA', 'CAMPAÑA 23-24': 'TRIGO/SOJA' })], 'p1');
  const first = importedRotations([importRecord({ CODIGO: 'L-1', campanias: { '22-23': 'PASTURA', '23-24': 'TRIGO/SOJA' } })], 'p1');
  assert.deepEqual(first, current);
  assert.deepEqual(first.map(rotation => [rotation.season, rotation.label, rotation.text]),
    [['23-24', 'CAMPAÑA 23-24', 'TRIGO/SOJA'], ['22-23', 'CAMPAÑA 22-23', 'PASTURA']]);
  assert.deepEqual(first[0].years, { start: 2023, end: 2024 });
  // The nested object may arrive as JSON text too, and a record with both shapes lists each season once.
  assert.deepEqual(importedRotations([importRecord({ campanias: JSON.stringify({ '22-23': 'PASTURA' }) })], 'p1').map(rotation => rotation.text), ['PASTURA']);
  assert.deepEqual(importedRotations([importRecord({ 'CAMPAÑA 22-23': 'PASTURA', campanias: { '22-23': 'PASTURA' } })], 'p1').map(rotation => rotation.id),
    ['ir1:CAMPAÑA 22-23']);
});

test('S3 the timeline and the current crop read "Campaña 22-23" and the crop text, never "[object Object]" or "Campaña campanias"', () => {
  const rotations = importedRotations([importRecord({ campanias: { '22-23': 'PASTURA', '25-26': 'MAIZ' } })], 'p1');
  const crop = currentState({ plotId: 'p1', rotations }).crop;
  assert.deepEqual(crop, { source: 'imported', season: 'Campaña 25-26', crops: ['MAIZ'], details: [], verified: false });
  const timeline = notebookTimeline({ plotId: 'p1', rotations });
  assert.deepEqual(timeline.map(entry => [entry.season, entry.title]), [['Campaña 25-26', 'MAIZ'], ['Campaña 22-23', 'PASTURA']]);
  for (const entry of timeline) assert.ok(!/object|campanias/i.test(`${entry.season} ${entry.title}`), entry.id);
});

test('S3 a malformed payload never renders a non-string as text', () => {
  const malformed = [
    { campanias: 'PASTURA' }, { campanias: ['PASTURA'] }, { campanias: null }, { campanias: { '22-23': { cultivo: 'PASTURA' } } },
    { campanias: { '22-23': ['TRIGO'], '23-24': 42, '24-25': null, '25-26': '  ' } }, { 'CAMPAÑA 22-23': { cultivo: 'PASTURA' } },
    { 'CAMPAÑA 23-24': ['SOJA'] }, { 'CAMPAÑA 24-25': true },
  ];
  for (const payload of malformed) assert.deepEqual(importedRotations([importRecord(payload)], 'p1'), [], JSON.stringify(payload));
  // The valid cells next to broken ones still show.
  assert.deepEqual(importedRotations([importRecord({ campanias: { '22-23': { x: 1 }, '23-24': ' SOJA ' }, 'CAMPAÑA 21-22': ['x'] })], 'p1')
    .map(rotation => [rotation.season, rotation.text]), [['23-24', 'SOJA']]);
});

test('S3 long names break only after underscores, hyphens and slashes, besides the spaces', () => {
  assert.deepEqual(breakParts('AGROPECUARIA_EL_REFUGIO'), ['AGROPECUARIA_', 'EL_', 'REFUGIO']);
  assert.deepEqual(breakParts('TRIGO/SOJA'), ['TRIGO/', 'SOJA']);
  assert.deepEqual(breakParts('L-12 Norte'), ['L-', '12 Norte']);
  assert.deepEqual(breakParts('Lote Norte'), ['Lote Norte']);
  assert.deepEqual(breakParts('A__B'), ['A_', '_', 'B']);
  assert.deepEqual(breakParts('FIN_'), ['FIN_']);
  assert.deepEqual(breakParts(12), ['12']);
  for (const value of [null, undefined, '', { name: 'x' }]) assert.deepEqual(breakParts(value), [], String(value));
});

// S2: the plot page of /cuaderno

test('S2 the stamp shows the current campaign in short form and the provenance or the latest order status', () => {
  assert.equal(stampUnverified, 'Importado · sin verificar');
  assert.equal(campaignShort('Campaña 2026/27'), '26-27');
  assert.equal(campaignShort('Campaña 22-23'), '22-23');
  assert.equal(campaignShort('Campaña 2024'), '2024');
  assert.equal(campaignShort('Campaña sin referencia'), null);
  assert.equal(campaignShort(undefined), null);
  const imported = { source: 'imported', season: 'Campaña 26-27', crops: ['SOJA'], details: [], verified: false };
  assert.deepEqual(plotStamp({ crop: imported, latestOrder: { statusLabel: 'Emitida' } }), { campaign: '26-27', note: stampUnverified });
  assert.deepEqual(plotStamp({ crop: { ...imported, verified: true }, latestOrder: { statusLabel: 'Emitida' } }), { campaign: '26-27', note: 'Emitida' });
  const recorded = { source: 'recorded', season: 'Campaña 2025/26', crops: ['Trigo'], details: [] };
  assert.deepEqual(plotStamp({ crop: recorded, latestOrder: { statusLabel: 'Realizada' } }), { campaign: '25-26', note: 'Realizada' });
  assert.deepEqual(plotStamp({ crop: recorded }), { campaign: '25-26', note: null });
  assert.deepEqual(plotStamp({ crop: null, latestOrder: null }), { campaign: null, note: null });
});

test('S2 the "Estado" fact summarises the pending orders and the last completed one', () => {
  assert.equal(orderStatusSummary({ pending: 0, lastDone: null }), 'Sin órdenes pendientes');
  assert.equal(orderStatusSummary({ pending: 1, lastDone: null }), '1 orden pendiente');
  assert.equal(orderStatusSummary({ pending: 3, lastDone: '02/11/2024' }), '3 órdenes pendientes · última realizada 02/11/2024');
  assert.equal(orderStatusSummary({ pending: 0, lastDone: '02/11/2024' }), 'Sin órdenes pendientes · última realizada 02/11/2024');
});

test('S2 /cuaderno renders the notebook on its own page and the backoffice menu links to it', () => {
  const notebook = navigationPinned.find(item => item.key === 'field-notebook');
  assert.equal(notebook.href, '/cuaderno');
  assert.ok(navigationPinned.filter(item => item.key !== 'field-notebook').every(item => !item.href));
  const workspace = read('app/backoffice/workspace.jsx');
  assert.match(workspace, /entry === 'cuaderno' && section === 'field-notebook'/);
  const notebookSource = read('app/backoffice/field-notebook.jsx');
  for (const words of ['CUADERNO', 'DE CAMPO', 'Volver al sistema', 'href="/backoffice"', 'Explorar', 'Ficha de lote', '01 / Bitácora', '02 / Órdenes',
    'Orden vigente', 'Cultivo actual', 'Superficie', 'Estado', 'Último análisis de suelo', 'Última orden realizada']) {
    assert.ok(notebookSource.includes(words), words);
  }
});

// S1: the mobile shell

test('S1 the menu drawer keeps Tab inside: it wraps at both ends and enters at the first or last control', () => {
  assert.equal(drawerFocusIndex(4, 5, false), 0);
  assert.equal(drawerFocusIndex(0, 5, true), 4);
  assert.equal(drawerFocusIndex(2, 5, false), null);
  assert.equal(drawerFocusIndex(2, 5, true), null);
  assert.equal(drawerFocusIndex(-1, 5, false), 0);
  assert.equal(drawerFocusIndex(-1, 5, true), 4);
  assert.equal(drawerFocusIndex(0, 1, false), 0);
  assert.equal(drawerFocusIndex(0, 0, false), null);
});

test('S1 phones and tablets get one top app bar with the menu button and a modal drawer; no horizontal strip', () => {
  const workspace = read('app/backoffice/workspace.jsx');
  for (const words of ['id="bo-menu-button"', 'aria-label="Abrir menú"', 'aria-controls="bo-drawer"', 'role="dialog"', 'aria-modal="true"']) {
    assert.ok(workspace.includes(words), words);
  }
  const style = read('app/backoffice/style.css');
  assert.ok(!/\.bo-sidebar nav\{display:flex;overflow:auto\}/.test(style), 'the horizontal menu strip is gone');
  assert.ok(!style.includes('.bo-nav-section,.bo-nav-items,.bo-nav-items[hidden]{display:contents}'), 'the strip flattening is gone');
});
