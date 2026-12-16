// odd/tasks/round-density-notes-dashboard.md, browser check of 2026-12-16 at 1440x900: the order number first in the
// plot orders (S2), one status pill per order (S2), no word broken in the plot data (S2), the lot pages on the full
// width (S1, S2), a readable code column in the notebook index (S5), and example labels only on example values plus
// five KPI cards in one row (S22).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exampleLabel, yieldValue } from '../app/backoffice/dashboard.mjs';
import { orderNumberLabel, orderStatusPill, plotOrderRows } from '../app/backoffice/field-notebook.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');
const style = read('app/backoffice/style.css');
const notebookStyle = read('app/backoffice/field-notebook.css');
const dashboardStyle = read('app/backoffice/dashboard.css');

const refs = { firms: [{ id: 'f1', name: 'AGROPECUARIA_EL_REFUGIO' }], labors: [], stages: [], contractors: [], inputs: [] };
const order = (id, extra = {}) => ({ id, number: 1698, firmId: 'f1', issuedOn: '2026-03-04', laborTypeId: null, stageId: null, contractorId: null,
  status: 'emitida', plots: [{ plotId: 'p1', workedAreaHectares: '10' }], lines: [], ...extra });

// 1. The order number first

test('S2 the Nº of a plot order reads "Nº number" first, the firm after it, and the tooltip names both in that order', () => {
  assert.equal(orderNumberLabel({ name: 'AGROPECUARIA_EL_REFUGIO' }, 1698), 'Nº 1698 · AGROPECUARIA_EL_REFUGIO');
  assert.equal(orderNumberLabel(undefined, 7), 'Nº 7');
  assert.equal(orderNumberLabel({ name: '' }, 7), 'Nº 7');
  const [row] = plotOrderRows([order('o1')], 'p1', refs);
  assert.equal(row.number, 'Nº 1698');
  assert.equal(row.firm, 'AGROPECUARIA_EL_REFUGIO');
  assert.equal(row.numberTitle, 'Nº 1698 · AGROPECUARIA_EL_REFUGIO');
  const [bare] = plotOrderRows([order('o2', { firmId: 'gone' })], 'p1', refs);
  assert.deepEqual([bare.number, bare.firm, bare.numberTitle], ['Nº 1698', null, 'Nº 1698']);
});

test('S2 the Nº cell shows the number bold and the firm muted and cut on its own, in the table and the cards', () => {
  const search = read('app/backoffice/plot-search.jsx');
  assert.match(search, /<td data-label="Nº"><span className="bo-lot-number" title=\{row\.numberTitle\}><strong>\{row\.number\}<\/strong>/);
  assert.match(search, /<span className="bo-lot-firm">/);
  assert.match(style, /\.bo-lot-number\{[^}]*display:flex[^}]*white-space:nowrap/);
  assert.match(style, /\.bo-lot-number>strong\{[^}]*flex:none/);
  assert.match(style, /\.bo-lot-firm\{[^}]*min-width:0[^}]*overflow:hidden[^}]*text-overflow:ellipsis[^}]*color:var\(--brand-text-faint\)/);
});

// 2. One status pill

test('S2 an order shows one status pill: an imported order only "Importada, sin verificar", any other status its own label', () => {
  assert.deepEqual(orderStatusPill('importada'), { label: 'Importada, sin verificar', className: 'bo-imported-badge' });
  assert.deepEqual(orderStatusPill('emitida'), { label: 'Emitida', className: 'bo-status bo-status-emitida' });
  assert.deepEqual(orderStatusPill('realizada'), { label: 'Realizada', className: 'bo-status bo-status-realizada' });
  const [imported, issued] = plotOrderRows([order('i', { status: 'importada' }), order('e', { issuedOn: '2026-01-01' })], 'p1', refs);
  assert.deepEqual(imported.pill, orderStatusPill('importada'));
  assert.deepEqual(issued.pill, orderStatusPill('emitida'));
  const search = read('app/backoffice/plot-search.jsx');
  assert.match(search, /<span className=\{row\.pill\.className\}>\{row\.pill\.label\}<\/span>/);
  assert.doesNotMatch(search, /<OrderStatus /, 'the listing no longer shows the status and the badge side by side');
  assert.match(style, /\.bo-lot-pills\{[^}]*flex-wrap:nowrap/);
});

// 3. No word broken in "Datos del lote" and the other top cards

test('S2 the values of the three top cards never break inside a word: one line with an ellipsis and the whole text as tooltip', () => {
  const search = read('app/backoffice/plot-search.jsx');
  for (const key of ['clientName', 'firmsText', 'fieldName', 'codeText']) assert.match(search, new RegExp(`<dd title=\\{${key}\\}>`), key);
  assert.match(style, /\.bo-lot-top dd\{[^}]*white-space:nowrap[^}]*overflow:hidden[^}]*text-overflow:ellipsis/);
  assert.match(style, /\.bo-lot-top \.bo-lot-rows>li>:is\(strong,small\)\{[^}]*white-space:nowrap[^}]*overflow:hidden[^}]*text-overflow:ellipsis/);
  assert.match(style, /\.bo-lot-top \.bo-lot-rows>li\{[^}]*overflow-wrap:normal/);
  assert.match(search, /<strong title=\{`\$\{line\.campaign\} · \$\{line\.crop\}`\}>/);
});

// 4. The lot pages on the full width

test('S1 S2 Buscar lote and the plot detail use the full width of the main area with the compact page padding', () => {
  assert.match(style, /@media\(min-width:951px\)\{\.bo-main:has\(>\.bo-lot-search,>\.bo-lot-detail\)\{padding:20px 24px 32px\}\}/);
});

// 5. The notebook code column

test('S5 from 1200 px the notebook index is wider and the code column takes the width of the longest code, up to a maximum', () => {
  assert.match(notebookStyle, /@media\(min-width:1200px\)\{\.bo-nb\{grid-template-columns:clamp\(420px,34vw,620px\) minmax\(0,1fr\)\}\}/);
  assert.match(notebookStyle, /@supports \(grid-template-columns:subgrid\)\{/);
  assert.match(notebookStyle, /\.bo-nb-list:not\(\.bo-nb-cards\)\{[^}]*display:grid[^}]*grid-template-columns:fit-content\(var\(--bo-nb-code-max\)\)/);
  assert.match(notebookStyle, /\.bo-nb-list:not\(\.bo-nb-cards\) :is\(li,\.bo-nb-item\)\{[^}]*grid-column:1\/-1[^}]*grid-template-columns:subgrid/);
  assert.match(notebookStyle, /--bo-nb-code-max:12rem/);
  assert.doesNotMatch(notebookStyle, /\.bo-nb-item-code[^{]*\{[^}]*overflow-wrap:(anywhere|break-word)/);
});

// 6. The dashboard

test('S22 a value is labelled as an example only when an example value is shown; an empty value is just "—"', () => {
  assert.deepEqual(yieldValue(4200, true), { value: 4200, example: true });
  assert.deepEqual(yieldValue(null, true), { value: null, example: false });
  assert.deepEqual(yieldValue(undefined, true), { value: null, example: false });
  assert.deepEqual(yieldValue(3100, false), { value: 3100, example: false });
  assert.equal(exampleLabel, 'dato de ejemplo');
  const board = read('app/backoffice/dashboard.jsx');
  assert.match(board, /grain: yieldValue\(row\.grain, row\.example\), forage: yieldValue\(row\.forage, row\.example\)/);
});

test('S22 the five KPI cards share one row from 1200 px', () => {
  assert.match(dashboardStyle, /@media\(min-width:1200px\)\{\.bo-dash-kpis\{grid-template-columns:repeat\(5,minmax\(0,1fr\)\)\}\}/);
});
