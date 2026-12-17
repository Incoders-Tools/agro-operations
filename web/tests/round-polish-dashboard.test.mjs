// odd/tasks/round-polish-delete-notebook.md, T5 (S6): the Tablero layout. The filter row is three cards on one top line
// (Lote, Período A, Período B) with a card header instead of a fieldset legend; from 1280 px the board is a 12-column
// grid with Insumos utilizados beside Rendimiento; the bars keep a fixed value column; pie legends wrap names to two
// lines. Names are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { boardSlots, periodHeading, shownSeries } from '../app/backoffice/dashboard.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');
const board = read('app/backoffice/dashboard.jsx');
const style = read('app/backoffice/dashboard.css');
const help = readFileSync(path.join(webDir, '..', 'docs', 'help', 'tablero.md'), 'utf8');

const campaigns = [{ id: 'c22', name: '2022-23' }, { id: 'c23', name: '2023-24' }];
const fact = (over = {}) => ({ id: 'o', issuedOn: '2023-01-10', campaignId: null, laborTypeId: 'l1', cropId: null, worked: 10, lines: [], ...over });

test('S6 a period card header names the period and counts its orders: "2022-23 · 1 orden"', () => {
  const facts = [fact({ campaignId: 'c22' }), fact({ campaignId: 'c23' }), fact({ issuedOn: '2023-09-01' })];
  assert.equal(periodHeading({ mode: 'campaign', campaignId: 'c22' }, facts, campaigns), '2022-23 · 1 orden');
  assert.equal(periodHeading({ mode: 'campaign', campaignId: 'c23' }, facts, campaigns), '2023-24 · 2 órdenes');
  assert.equal(periodHeading({ mode: 'range', from: '2023-01-01', to: '2023-12-31' }, facts, campaigns), '01/01/2023 – 31/12/2023 · 3 órdenes');
  assert.equal(periodHeading({ mode: 'range', from: '2020-01-01', to: '2020-12-31' }, facts, campaigns), '01/01/2020 – 31/12/2020 · 0 órdenes');
  assert.equal(periodHeading({ mode: 'campaign', campaignId: '' }, facts, campaigns), null, 'an incomplete period has no summary');
  assert.equal(periodHeading({ mode: 'range', from: '2024-02-01', to: '2024-01-01' }, facts, campaigns), null);
});

test('S6 from 1280 px the first unit family sits beside Rendimiento (7/5) and Labores por tipo beside the second family', () => {
  assert.deepEqual(boardSlots(['L', 'kg']), [
    { kind: 'inputs', unit: 'L', span: 7 }, { kind: 'yields', span: 5 }, { kind: 'inputs', unit: 'kg', span: 7 }, { kind: 'labors', span: 5 },
  ]);
  assert.deepEqual(boardSlots(['L']), [{ kind: 'inputs', unit: 'L', span: 7 }, { kind: 'yields', span: 5 }, { kind: 'labors', span: 12 }],
    'a single family leaves no gap: Labores takes the next full row');
  assert.deepEqual(boardSlots([]), [{ kind: 'inputs', unit: null, span: 7 }, { kind: 'yields', span: 5 }, { kind: 'labors', span: 12 }],
    'without inputs the empty Insumos card keeps its place');
  assert.deepEqual(boardSlots(['L', 'kg', 'ha']).slice(4), [{ kind: 'inputs', unit: 'ha', span: 12 }]);
});

test('S6 a bar row shows only the series with a value; a row with none shows the first as "—"', () => {
  const series = [{ key: 'grain' }, { key: 'forage' }];
  assert.deepEqual(shownSeries({ grain: { value: 3100 }, forage: { value: null } }, series), [{ key: 'grain' }]);
  assert.deepEqual(shownSeries({ grain: { value: null }, forage: { value: 9000 } }, series), [{ key: 'forage' }]);
  assert.deepEqual(shownSeries({ grain: { value: 3100 }, forage: { value: 9000 } }, series), series);
  assert.deepEqual(shownSeries({ grain: { value: null }, forage: {} }, series), [{ key: 'grain' }]);
  assert.deepEqual(shownSeries({ a: { value: 0 }, b: { value: 2 } }, [{ key: 'a' }, { key: 'b' }]), [{ key: 'a' }, { key: 'b' }], 'zero is a value');
});

test('S6 Período A and B are card headers in a grouped section, never a fieldset legend', () => {
  assert.ok(!/<fieldset|<legend/.test(board), 'no fieldset or legend');
  assert.match(board, /<section className=\{`bo-dash-filter bo-dash-period bo-dash-period-\$\{side\}`\} id=\{id\} role="group" aria-labelledby=\{`\$\{id\}-title`\}>/);
  assert.match(board, /<section className="bo-dash-filter bo-dash-lote" id="bo-dash-lote" role="group" aria-labelledby="bo-dash-lote-title">/);
  assert.match(board, /className=\{`bo-dash-swatch bo-dash-swatch-\$\{side\}`\}/);
  assert.match(board, /className="bo-dash-filter-summary"/);
  assert.match(style, /\.bo-filters\.bo-dash-filters\{[^}]*align-items:stretch/);
  assert.match(style, /\.bo-dash-filter-head\{[^}]*min-height:34px/);
  assert.match(style, /\.bo-dash-mode\{[^}]*margin-left:auto/);
});

test('S6 the board is a 12-column grid from 1280 px and one column below', () => {
  assert.match(style, /\.bo-dash-grid\{display:grid;grid-template-columns:minmax\(0,1fr\)/);
  const wide = style.slice(style.indexOf('@media(min-width:1280px){'));
  assert.match(wide, /\.bo-dash-grid\{grid-template-columns:repeat\(12,minmax\(0,1fr\)\)/);
  for (const span of [5, 7, 12]) assert.match(wide, new RegExp(`\\.bo-dash-span-${span}\\{grid-column:span ${span}\\}`));
  assert.match(board, /className=\{`bo-dash-card bo-dash-span-\$\{span\}`\}/);
  assert.match(board, /boardSlots\(/);
});

test('S6 bars: a flexible track and a fixed right-aligned 9rem value column; the label goes on top in a narrow card', () => {
  assert.match(style, /\.bo-dash-card\{[^}]*container:dash-card\/inline-size/);
  assert.match(style, /\.bo-dash-bar\{display:grid;grid-template-columns:minmax\(0,1fr\) 9rem/);
  assert.match(style, /\.bo-dash-bar-value\{[^}]*text-align:right/);
  assert.match(style, /@container dash-card \(max-width:560px\)\{[^@]*\.bo-dash-bar-row\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(board, /shownSeries\(row\.values, series\)/);
});

test('S6 pie legends wrap a name to two lines with an ellipsis and go below the pie in a narrow pie', () => {
  assert.match(style, /\.bo-dash-legend-name\{[^}]*-webkit-line-clamp:2/);
  assert.match(style, /\.bo-dash-pie\{[^}]*container:dash-pie\/inline-size/);
  assert.match(style, /@container dash-pie \(min-width:300px\)\{\.bo-dash-pie-body\{grid-template-columns:/);
  assert.ok(!/\.bo-dash-legend-name\{[^}]*white-space:nowrap/.test(style));
});

test('S6 the Campaña | Fechas switch keeps its words on phones', () => {
  assert.match(style, /\.bo-view-toggle\.bo-dash-mode span\{position:static/);
});

test('S6 the help describes the period card header and the side-by-side board', () => {
  assert.match(help, /reviewed: 2026-12-17/);
  for (const words of ['encabezado', '1280 px', 'Insumos utilizados', 'Rendimiento por campaña y cultivo', 'Labores por tipo', 'Buscar lote']) {
    assert.ok(help.includes(words), words);
  }
});
