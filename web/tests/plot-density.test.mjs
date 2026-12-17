// odd/tasks/round-density-notes-dashboard.md, T4: the plot detail of Buscar lote with its orders as a full-width
// listing (S2) and its List/Cards switch (S19), and the dense aligned plot rows of Cuaderno de campo (S5, S16).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  notebookPlotRow, notebookPlotsSection, orderInputsSummary, orderNumberLabel, plotOrderRows,
} from '../app/backoffice/field-notebook.mjs';
import { layoutSectionPattern, sectionLayout } from '../app/backoffice/layout-preference.mjs';
import { plotOrdersSection } from '../app/backoffice/plot-search.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');
const style = read('app/backoffice/style.css');
const notebookStyle = read('app/backoffice/field-notebook.css');

const refs = {
  firms: [{ id: 'f1', name: 'AGROPECUARIA_EL_REFUGIO' }],
  labors: [{ id: 'l1', name: 'Pulverización', abbreviation: 'PT' }],
  stages: [{ id: 's1', name: 'Barbecho' }],
  contractors: [{ id: 'c1', name: 'Servicios Agrícolas Norte' }],
  inputs: [
    { id: 'i1', commercialName: 'Glifosato', formulation: null, mixOrder: null },
    { id: 'i2', commercialName: 'Atrazina', formulation: null, mixOrder: null },
    { id: 'i3', commercialName: 'Aceite', formulation: null, mixOrder: null },
    { id: 'i4', commercialName: '2,4-D', formulation: null, mixOrder: null },
  ],
};
const line = (id, inputId, dose, unit = 'l') => ({ id, inputId, dosePerHectare: dose, unit, total: '1' });
const order = (id, extra = {}) => ({
  id, number: 12, firmId: 'f1', issuedOn: '2026-03-04', laborTypeId: 'l1', stageId: 's1', contractorId: 'c1', status: 'emitida',
  plots: [{ plotId: 'p1', workedAreaHectares: '12.5' }], lines: [], ...extra,
});

// S2: the orders row model

test('S2 the Nº column is "Nº number · firm", or "Nº number" without a firm', () => {
  assert.equal(orderNumberLabel({ name: 'AGRO SUR' }, 341), 'Nº 341 · AGRO SUR');
  assert.equal(orderNumberLabel(undefined, 7), 'Nº 7');
  assert.equal(orderNumberLabel({ name: '' }, 7), 'Nº 7');
});

test('S2 the inputs column shows the first two products with their dose and "+N" for the rest; the tooltip lists them all', () => {
  const products = [{ name: 'Glifosato', dose: '2 L/ha' }, { name: 'Atrazina', dose: '1,5 kg/ha' }, { name: 'Aceite', dose: '0,5 L/ha' },
    { name: '2,4-D', dose: '0,8 L/ha' }];
  assert.deepEqual(orderInputsSummary(products), {
    text: 'Glifosato 2 L/ha · Atrazina 1,5 kg/ha +2',
    title: 'Glifosato 2 L/ha · Atrazina 1,5 kg/ha · Aceite 0,5 L/ha · 2,4-D 0,8 L/ha',
  });
  assert.deepEqual(orderInputsSummary(products.slice(0, 2)), { text: 'Glifosato 2 L/ha · Atrazina 1,5 kg/ha', title: 'Glifosato 2 L/ha · Atrazina 1,5 kg/ha' });
  assert.deepEqual(orderInputsSummary(products, 1), { text: 'Glifosato 2 L/ha +3', title: products.map(p => `${p.name} ${p.dose}`).join(' · ') });
  assert.deepEqual(orderInputsSummary([]), { text: 'Sin insumos', title: '' });
  assert.deepEqual(orderInputsSummary(undefined), { text: 'Sin insumos', title: '' });
});

test('S2 a plot order row has number, date, labor, stage, contractor, worked area, inputs and status, newest first', () => {
  const rows = plotOrderRows([
    order('old', { number: 3, issuedOn: '2025-01-10', status: 'importada', stageId: null }),
    order('new', { number: 20, issuedOn: '2026-05-01', lines: [line('a', 'i1', '2'), line('b', 'i2', '1.5', 'kg'), line('c', 'i3', '0.5')] }),
    null,
    order('same-day', { number: 21, issuedOn: '2026-05-01', status: 'realizada', plots: [{ plotId: 'p9', workedAreaHectares: '3' }] }),
  ], 'p1', refs);
  assert.deepEqual(rows.map(row => row.id), ['same-day', 'new', 'old']);
  const [, fresh, imported] = rows;
  assert.deepEqual(fresh, {
    id: 'new', number: 'Nº 20', firm: 'AGROPECUARIA_EL_REFUGIO', numberTitle: 'Nº 20 · AGROPECUARIA_EL_REFUGIO', title: 'AGROPECUARIA_EL_REFUGIO Nº 20', date: '01/05/2026',
    labor: 'Pulverización (PT)', stage: 'Barbecho', contractor: 'Servicios Agrícolas Norte', worked: '12,5 ha',
    inputs: 'Glifosato 2 L/ha · Atrazina 1,5 kg/ha +1', inputsTitle: 'Glifosato 2 L/ha · Atrazina 1,5 kg/ha · Aceite 0,5 L/ha',
    status: 'emitida', statusLabel: 'Emitida', badge: null, pill: { label: 'Emitida', className: 'bo-status bo-status-emitida' },
  });
  assert.equal(imported.status, 'importada');
  assert.equal(imported.statusLabel, 'Importada');
  assert.equal(imported.badge, 'Importada, sin verificar');
  assert.equal(imported.stage, '—');
  assert.equal(imported.inputs, 'Sin insumos');
  assert.equal(rows[0].worked, '—', 'an order without this plot has no worked area here');
  assert.deepEqual(plotOrderRows([], 'p1', refs), []);
});

// S5: the notebook plot rows

test('S5 a notebook plot row has code, name, field · client and the area, each one line', () => {
  const plot = { id: 'p1', code: 'L-12', name: 'La Cañada Norte', areaHectares: '45.25' };
  assert.deepEqual(notebookPlotRow({ plot, field: { name: 'El Ombú' }, client: { name: 'Agro Sur' } }), {
    id: 'p1', code: 'L-12', name: 'La Cañada Norte', place: 'El Ombú · Agro Sur', area: '45,25 ha',
    title: 'L-12 · La Cañada Norte · El Ombú · Agro Sur · 45,25 ha',
  });
  assert.deepEqual(notebookPlotRow({ plot: { id: 'p2', code: '', name: 'Bajo', areaHectares: null }, field: null, client: null }), {
    id: 'p2', code: '—', name: 'Bajo', place: 'Campo sin referencia · Cliente sin referencia', area: null,
    title: 'Bajo · Campo sin referencia · Cliente sin referencia',
  });
});

// S16, S19: the view keys

test('S19 S16 the plot orders and the notebook plots store their view under their own section keys, as a list first', () => {
  assert.equal(plotOrdersSection, 'plot-orders');
  assert.equal(notebookPlotsSection, 'notebook-plots');
  for (const key of [plotOrdersSection, notebookPlotsSection]) {
    assert.match(key, layoutSectionPattern);
    assert.equal(sectionLayout({ panels: {}, views: {} }, key).view, 'list');
    assert.equal(sectionLayout({ panels: {}, views: { [key]: 'cards' } }, key).view, 'cards');
  }
  const search = read('app/backoffice/plot-search.jsx');
  assert.match(search, /useSectionLayout\(plotOrdersSection/);
  assert.match(search, /<ViewToggle id="bo-view-plot-orders"/);
  assert.match(search, /tableViewClass\(view, 'bo-table bo-lot-orders-table'\)/);
  const notebook = read('app/backoffice/field-notebook.jsx');
  assert.match(notebook, /useSectionLayout\(notebookPlotsSection/);
  assert.match(notebook, /<ViewToggle id="bo-view-notebook-plots"/);
});

// S2: the plot detail screen

test('S2 the plot detail shows data, crops and soil in one row and the orders below as a full-width table', () => {
  const search = read('app/backoffice/plot-search.jsx');
  assert.match(search, /className="bo-lot-sections bo-lot-top"/);
  assert.match(search, /<section className="bo-lot-orders"/);
  for (const label of ['Nº', 'Fecha', 'Labor', 'Etapa', 'Contratista', 'Superficie', 'Insumos', 'Estado']) {
    assert.ok(search.includes(`<th scope="col">${label}</th>`), label);
    assert.ok(search.includes(`data-label="${label}"`), label);
  }
  assert.match(search, /<span className=\{row\.pill\.className\}>\{row\.pill\.label\}<\/span>/);
  assert.match(search, /<PrintLink id=\{row\.id\}/);
  assert.match(search, /Cargar más/);
  assert.doesNotMatch(search, /bo-lot-order"/, 'the stacked order rows are gone');
  // The top row fills the width in three columns on a desktop; the cards keep their own height.
  assert.match(style, /\.bo-lot-top\{[^}]*align-items:start/);
  assert.match(style, /@media\(min-width:1100px\)\{[^}]*\.bo-lot-top\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}/);
});

test('S2 no order text breaks letter by letter: one line with an ellipsis and its tooltip, words wrap whole in cards', () => {
  const search = read('app/backoffice/plot-search.jsx');
  for (const key of ['numberTitle', 'labor', 'stage', 'contractor', 'inputsTitle']) assert.match(search, new RegExp(`title=\\{row\\.${key}\\}`), key);
  assert.match(style, /\.bo-lot-orders-table td\{[^}]*overflow-wrap:normal[^}]*word-break:normal/);
  assert.match(style, /\.bo-lot-clip\{[^}]*white-space:nowrap[^}]*overflow:hidden[^}]*text-overflow:ellipsis/);
  assert.match(style, /\.bo-lot-orders-table\.bo-table-cards \.bo-lot-clip[^{]*\{[^}]*white-space:normal[^}]*overflow-wrap:break-word/);
  // The columns line up across rows from a wide container and stack as labelled rows below it.
  assert.match(style, /\.bo-lot-orders\{[^}]*container:lot-orders\/inline-size/);
  assert.match(style, /@container lot-orders \(min-width:1100px\)\{[^}]*\.bo-lot-orders-table:not\(\.bo-table-cards\) tr\{[^}]*grid-template-columns:var\(--bo-lot-order-columns\)/);
  assert.doesNotMatch(style, /\.bo-lot-orders-table[^{]*\{[^}]*overflow-wrap:anywhere/);
});

// S5: the notebook list screen

test('S5 the notebook rows keep the code, name, field · client, area and arrow in aligned one-line columns', () => {
  const notebook = read('app/backoffice/field-notebook.jsx');
  for (const part of ['bo-nb-item-code', 'bo-nb-item-name', 'bo-nb-item-place', 'bo-nb-item-area', 'bo-nb-item-arrow']) assert.ok(notebook.includes(`"${part}"`), part);
  assert.match(notebook, /id=\{`bo-nb-item-\$\{row\.id\}`\}/);
  assert.match(notebook, /aria-current=\{row\.id === plotId \? 'page' : undefined\}/);
  assert.match(notebookStyle, /\.bo-nb-item\{[^}]*display:grid[^}]*grid-template-columns:var\(--bo-nb-row-columns\)/);
  assert.match(notebookStyle, /\.bo-nb-item>span\{[^}]*white-space:nowrap[^}]*overflow:hidden[^}]*text-overflow:ellipsis/);
  assert.match(notebookStyle, /\.bo-nb-list:not\(\.bo-nb-cards\) \.bo-nb-item\{[^}]*min-height:44px/);
  assert.match(notebookStyle, /@container nb-list \(min-width:520px\)\{/);
  assert.match(notebookStyle, /\.bo-nb-list\.bo-nb-cards\{[^}]*grid-auto-rows:1fr/);
  assert.match(notebookStyle, /\.bo-nbapp \.bo-view-toggle button\{/);
  assert.doesNotMatch(notebookStyle, /\.bo-nb-item[^{]*\{[^}]*overflow-wrap:break-word/);
});

test('S2 S5 S19 the help of Buscar lote and Cuaderno de campo describe the new listings', () => {
  const help = file => read(`../docs/help/${file}`);
  const lot = help('buscar-lote.md');
  assert.match(lot, /^reviewed: 2026-12-17$/m, 'reviewed again by round-polish T4');
  for (const words of ['Insumos', 'Cargar más', '**Vista**', '**Lista**', '**Tarjetas**', '+2']) assert.ok(lot.includes(words), words);
  const notebook = help('cuaderno-de-campo.md');
  assert.match(notebook, /^reviewed: 2026-12-17$/m, 'reviewed again by round-polish T4');
  for (const words of ['**Vista**', '**Lista**', '**Tarjetas**', 'superficie']) assert.ok(notebook.includes(words), words);
});
