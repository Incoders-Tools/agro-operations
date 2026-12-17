import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

// Owner report 2026-12-17: "Existen fechas dentro del listado de OT que están haciendo saltos de líneas [...] Siempre
// debería verse completo el valor [...] reducimos el campo estado o la columna de impresión PDF".
test('OT list dates and states never break inside the value', () => {
  const orders = read('../app/backoffice/orders.jsx');
  assert.match(orders, /<td data-label="Fecha" className="bo-nowrap">/);
  assert.match(orders, /<td data-label="Estado" className="bo-nowrap">/);
  const css = read('../app/backoffice/style.css');
  assert.match(css, /\.bo-orders td\.bo-nowrap\{white-space:nowrap;overflow-wrap:normal;word-break:normal\}/);
});

test('the OT list print column is compact ("PDF") and keeps its full accessible name', () => {
  const orders = read('../app/backoffice/orders.jsx');
  assert.match(orders, /<td data-label="PDF"><PrintLink compact id=\{order\.id\}/);
  assert.match(orders, /export function PrintLink\(\{ id, label, compact = false \}\)/);
  assert.match(orders, /\{compact \? 'PDF' : 'Imprimir \/ PDF'\}/);
});

test('the OT list uses the whole main area with the compact header, like Procedencia', () => {
  const orders = read('../app/backoffice/orders.jsx');
  assert.match(orders, /<section className="bo-list bo-wo-list" aria-label="Listado de órdenes de trabajo">/);
  const css = read('../app/backoffice/style.css');
  assert.match(css, /\.bo-main:is\(:has\(>\.bo-provenance\),:has\(\.bo-wo-list\)\)\{padding:16px 24px 20px\}/);
  assert.match(css, /:has\(>\.bo-provenance\),:has\(\.bo-wo-list\)\)>header h1\{font-size:30px\}/);
});
