import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notebookListRows } from '../app/backoffice/field-notebook.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

// Owner request 2026-12-17: "cuando mostramos el formato lista de las OT deberíamos contar con una subtabla colapsada por
// defecto pero si el usuario desea abre la fila y ve el listado de ítems de insumos asociados a la OT. Sería el detalle."
const order = {
  id: 'o1', type: 'order', when: '2026-11-06', date: '06/11/2026', number: 1700, title: 'FIRMA Nº 1700', labor: 'Pulverización',
  stage: 'Postemergencia', contractor: 'Propio', worked: '20 ha', status: 'importada', plotCount: 2,
  products: [
    { id: 'l1', name: 'Producto A (3 SC)', dose: '0,6 L/ha', total: '12 L', orderTotal: '30 L' },
    { id: 'l2', name: 'Aceite (11 EC)', dose: '0,25 L/ha', total: '5 L', orderTotal: '12,5 L' },
  ],
};

test('an order row carries its input lines as the detail, with the totals of this plot and of the order', () => {
  const [row] = notebookListRows([order]);
  assert.deepEqual(row.details, [
    { id: 'l1', name: 'Producto A (3 SC)', dose: '0,6 L/ha', total: '12 L', orderTotal: '30 L' },
    { id: 'l2', name: 'Aceite (11 EC)', dose: '0,25 L/ha', total: '5 L', orderTotal: '12,5 L' },
  ]);
  assert.equal(row.detailsInOrder, true);
});

test('an order with one plot does not repeat the order total; rows without inputs have no detail', () => {
  const [single] = notebookListRows([{ ...order, plotCount: 1 }]);
  assert.equal(single.detailsInOrder, false);
  const [empty] = notebookListRows([{ ...order, products: [] }]);
  assert.deepEqual(empty.details, []);
  const [crop] = notebookListRows([{ id: 'c1', type: 'crop', when: '2026-06-30', season: 'Campaña 25-26', title: 'SOJA', details: [], yields: [] }]);
  assert.deepEqual(crop.details, []);
});

test('the list view opens a collapsed subtable of inputs per order row', () => {
  const view = read('../app/backoffice/field-notebook.jsx');
  assert.match(view, /aria-expanded=\{open\}/);
  assert.match(view, /aria-controls=\{detailId\}/);
  assert.match(view, /className="bo-nb-detail-row" id=\{detailId\} hidden=\{!open\}/);
  assert.match(view, /<table className="bo-nb-subtable"/);
  assert.match(view, /\$\{open \? 'Ocultar' : 'Ver'\} los insumos de la orden \$\{row\.numberTitle\}/);
  const css = read('../app/backoffice/field-notebook.css');
  assert.match(css, /\.bo-nb-subtable\{/);
  assert.match(css, /\.bo-nb-table \.bo-nb-detail-row>td/);
  // The mid-width rule that hides the Tipo column (2nd cell) must not hide the subtable's Dosis column.
  assert.match(css, /\.bo-nb-table \.bo-nb-subtable :is\(th,td\):nth-child\(2\)\{display:table-cell\}/);
  assert.match(view, /<PrintLink compact id=\{row\.printId\}/);
});
