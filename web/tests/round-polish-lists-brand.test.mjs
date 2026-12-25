// odd/tasks/round-polish-delete-notebook.md, T4: the Buscar lote list grid (S4), one status pill per order (S10), the
// order cards (S11) and the brand mark drawn as SVG with matching icons (S14).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { orderStatusPill } from '../app/backoffice/work-orders.mjs';
import { orderStatusPill as notebookPill } from '../app/backoffice/field-notebook.mjs';
import { brandMarkPath } from '../app/backoffice/brand.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');
const style = read('app/backoffice/style.css');
const orders = read('app/backoffice/orders.jsx');
const notebook = read('app/backoffice/field-notebook.jsx');

// S4: Buscar lote list view

test('S4 the list view lays every row on one shared grid: code and name | field · client | area', () => {
  assert.match(style, /\.bo-app \.bo-lot-results\.bo-lot-list\{grid-template-columns:minmax\(0,1\.2fr\) minmax\(0,1fr\) auto/);
  assert.match(style, /\.bo-app \.bo-lot-list>li\{[^}]*grid-column:1\/-1[^}]*grid-template-columns:subgrid/);
  assert.match(style, /\.bo-lot-list \.bo-lot-card\{[^}]*grid-column:1\/-1[^}]*grid-template-columns:subgrid/);
});

test('S4 the field · client text is centred in its column and cut with an ellipsis; the cards view keeps its layout', () => {
  assert.match(style, /\.bo-lot-list \.bo-lot-card small\{[^}]*grid-column:2[^}]*text-align:center/);
  assert.match(style, /\.bo-lot-card small\{white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
  assert.match(read('app/backoffice/plot-search.jsx'), /<small title=\{place\}>\{place\}<\/small>/);
  assert.match(style, /\.bo-lot-results\{grid-auto-rows:1fr\}/, 'cards of the same size');
});

// S10: one pill per order

test('S10 one status pill helper: an imported order shows only "Importada, sin verificar"', () => {
  assert.deepEqual(orderStatusPill('importada'), { label: 'Importada, sin verificar', className: 'bo-imported-badge' });
  assert.deepEqual(orderStatusPill('cancelada'), { label: 'Cancelada', className: 'bo-status bo-status-cancelada' });
  assert.equal(notebookPill, orderStatusPill, 'the notebook reuses the same helper');
});

test('S10 the order list, its cards and the detail render that one pill; no badge next to the status', () => {
  assert.match(orders, /export function OrderStatus\(\{ status \}\) \{\s*const pill = orderStatusPill\(status\);\s*return <span className=\{pill\.className\}>\{pill\.label\}<\/span>;/);
  assert.doesNotMatch(orders, /bo-imported-badge/);
  assert.match(orders, /<td data-label="Estado" className="bo-nowrap"><OrderStatus status=\{order\.status\} \/><\/td>/);
});

test('S10 the notebook history and "Última orden" render that one pill', () => {
  assert.match(notebook, /const StatusPill = \(\{ entry \}\) => \{\s*const pill = orderStatusPill\(entry\.status\);/);
  assert.doesNotMatch(notebook, /entry\.badge &&/);
  assert.match(notebook, /<p className="bo-nb-state-value">\{lastDone\.date\} <StatusPill entry=\{lastDone\} \/><\/p>/);
  assert.match(notebook, /<strong>\{entry\.title\}<\/strong> <StatusPill entry=\{entry\} \/>/);
});

test('S10 pills shown together keep an 8 px gap', () => {
  assert.match(style, /\.bo-lot-pills\{[^}]*gap:8px/);
  assert.match(style, /:is\(\.bo-status,\.bo-imported-badge,\.bo-nb-unverified,\.bo-badge\)\+:is\(\.bo-status,\.bo-imported-badge,\.bo-nb-unverified,\.bo-badge\)\{margin-left:8px\}/);
});

// S11: order cards

test('S11 a table card is a two-column grid: every label in one column, every value in the other', () => {
  assert.match(style, /\.bo-table\.bo-table-cards tr\{[^}]*grid-template-columns:minmax\(80px,max-content\) minmax\(0,1fr\)/);
  assert.match(style, /\.bo-table\.bo-table-cards td\{[^}]*grid-column:1\/-1;grid-template-columns:subgrid/);
  assert.match(style, /\.bo-table\.bo-table-cards td>:is\(\.bo-status,\.bo-imported-badge,\.bo-lot-pills\)\{[^}]*grid-column:2[^}]*justify-self:start/);
  assert.match(style, /\.bo-app \.bo-table\.bo-table-cards tbody\{[^}]*grid-auto-rows:1fr/, 'cards of a row have the same height');
});

test('S11 the Nº link and firm names break at word boundaries, after an underscore, never inside a word', () => {
  assert.match(orders, /import \{ Breakable \} from '\.\/breakable\.jsx';/);
  assert.match(orders, /<td data-label="Nº"><button type="button" className="bo-link" onClick=\{\(\) => show\(\{ mode: 'detail', id: order\.id \}\)\}><Breakable text=\{orderLabel\(firm, order\.number\)\} \/><\/button><\/td>/);
  assert.match(orders, /<td data-label="Firma">\{firm \? <Breakable text=\{firm\.name\} \/> : 'Sin referencia'\}<\/td>/);
  assert.match(read('app/backoffice/breakable.jsx'), /breakParts\(text\)/);
  assert.match(notebook, /import \{ Breakable \} from '\.\/breakable\.jsx';/);
  assert.doesNotMatch(notebook, /function Breakable/, 'one Breakable for the whole backoffice');
  assert.match(style, /\.bo-table\.bo-table-cards td\{[^}]*overflow-wrap:break-word;word-break:normal/);
});

// S14: brand mark

const glyphs = /[\u2731\u2732\u2733\u2734\u2735\u273B\u273C\u273D\u2743\u2749\u274A\u274B]|\\u273[1-5bcdBCD]|\\u274[39abAB]|&#1003[3-7];/;
const sources = dir => readdirSync(dir).flatMap(name => {
  const full = path.join(dir, name);
  return statSync(full).isDirectory() ? sources(full) : /\.(jsx?|mjs|css)$/.test(name) ? [full] : [];
});

test('S14 the backoffice, its routes and the root layout never draw the mark as a text glyph (iOS shows it as an emoji)', () => {
  const files = [...sources(path.join(webDir, 'app/backoffice')), ...sources(path.join(webDir, 'app/cuaderno')),
    ...sources(path.join(webDir, 'app/lotes')), path.join(webDir, 'app/layout.jsx')];
  const offenders = files.filter(file => glyphs.test(readFileSync(file, 'utf8'))).map(file => path.relative(webDir, file));
  assert.deepEqual(offenders, []);
});

test('S14 one inline SVG mark in the login, the sidebar, the top bar, the notebook header and the print headers', () => {
  const mark = read('app/backoffice/brand-mark.jsx');
  assert.match(mark, /<svg[^>]*viewBox="0 0 24 24"[^>]*aria-hidden="true"/);
  assert.match(mark, /d=\{brandMarkPath\}/);
  const workspace = read('app/backoffice/workspace.jsx');
  assert.equal((workspace.match(/<BrandMark \/>/g) ?? []).length, 5, 'two sidebars, the top bar and two login panels');
  assert.match(notebook, /<span className="bo-nb-brandmark" aria-hidden="true"><BrandMark \/><\/span>/);
  assert.match(read('app/backoffice/print.jsx'), /<p className="ot-mark"><BrandMark \/>/);
  assert.match(read('app/backoffice/business-doc.jsx'), /<p className="ot-mark"><BrandMark \/>/);
  assert.match(style, /\.bo-brand-mark\{[^}]*vertical-align/);
  assert.match(read('app/backoffice/print.css'), /\.bo-brand-mark\{[^}]*vertical-align/);
});

test('S14 the icon, the apple-touch-icon and the theme colour match the mark', () => {
  const icon = read('app/icon.svg');
  assert.ok(icon.includes(`d="${brandMarkPath}"`), 'icon.svg draws the same mark');
  assert.match(icon, /fill="#183a3d"/);
  assert.match(icon, /stroke="#cead6c"/);
  const png = readFileSync(path.join(webDir, 'app/apple-icon.png'));
  assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [180, 180]);
  assert.ok(!existsSync(path.join(webDir, 'app/apple-icon.svg')), 'Next takes apple-icon as png or jpg only');
  assert.match(read('app/layout.jsx'), /export const viewport = \{ themeColor: '#183a3d' \};/);
});

test('S4 S10 S11 the help of Buscar lote, Órdenes de trabajo and Cuaderno de campo describes the lists and the one pill', () => {
  const help = file => read(`../docs/help/${file}`);
  const lot = help('buscar-lote.md');
  assert.match(lot, /^reviewed: 2026-12-17$/m);
  assert.ok(lot.includes('campo · cliente (centrado en su columna)'));
  const ordersHelp = help('ordenes-de-trabajo.md');
  // Reviewed again for ot-lot-first.
  assert.match(ordersHelp, /^reviewed: 2026-12-25$/m);
  assert.ok(ordersHelp.includes('Su etiqueta dice **Importada, sin verificar** (una sola etiqueta)'));
  assert.ok(ordersHelp.includes('nunca en medio de una palabra'));
  const notebookHelp = help('cuaderno-de-campo.md');
  assert.match(notebookHelp, /^reviewed: 2026-12-17$/m);
  assert.ok(notebookHelp.includes('muestra una sola etiqueta de estado: **Importada, sin verificar**'));
});
