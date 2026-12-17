// odd/tasks/round-density-notes-dashboard.md, T6 (S22): the plot dashboard. Period assignment (campaign, date range and
// the July-June season of a campaign name), aggregation of inputs and labors, illustrative yields (stable and labelled),
// pie slicing, KPI deltas, the SVG geometry, the order loading and the menu and help placement. Names are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  averageYield, campaignRange, dashboardBanner, defaultPeriods, deltaLabel, exampleLabel, illustrativeYield, inPeriod, inputUsage, laborCounts, mapLimit,
  orderCampaign, orderFacts, percentDelta, periodCampaignIds, periodFromForm, periodSummary, pieGeometry, pieSlices, readAllPages, seasonRange,
  sliceColors, slicePath, unitFamily, usageByUnit, yieldRows,
} from '../app/backoffice/dashboard.mjs';
import { helpKeyFor, helpScreens } from '../app/backoffice/help.mjs';
import { parseFrontMatter } from '../app/backoffice/markdown.mjs';
import { groupOf, navigationPinned, sectionTitle } from '../app/backoffice/navigation.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const helpDir = path.join(webDir, '..', 'docs', 'help');
const read = file => readFileSync(path.join(webDir, file), 'utf8');

const campaigns = [
  { id: 'c22', name: '2022/2023' }, { id: 'c23', name: '2023/2024' }, { id: 'c24', name: 'Campaña 24-25' }, { id: 'cx', name: 'Sin años' },
];
const fact = (over = {}) => ({ id: 'o', issuedOn: '2024-01-10', campaignId: null, laborTypeId: 'l1', cropId: null, worked: 10, lines: [], ...over });

// Period assignment

test('S22 a campaign name gives its July 1 to June 30 season; a single year is the season that ends in it', () => {
  assert.deepEqual(seasonRange('2023/2024'), { from: '2023-07-01', to: '2024-06-30' });
  assert.deepEqual(seasonRange('Campaña 24-25'), { from: '2024-07-01', to: '2025-06-30' });
  assert.deepEqual(seasonRange('2025'), { from: '2024-07-01', to: '2025-06-30' });
  assert.equal(seasonRange('Sin años'), null);
  assert.equal(seasonRange(null), null);
});

test('S22 a campaign with its own dates uses them before the season of its name', () => {
  assert.deepEqual(campaignRange({ name: '2023/2024', startsOn: '2023-05-01', endsOn: '2024-04-30' }), { from: '2023-05-01', to: '2024-04-30' });
  assert.deepEqual(campaignRange({ name: '2023/2024' }), { from: '2023-07-01', to: '2024-06-30' });
  assert.equal(campaignRange(undefined), null);
});

test('S22 an order with a campaign belongs to that campaign only, whatever its date', () => {
  const order = fact({ campaignId: 'c22', issuedOn: '2024-01-10' });
  assert.equal(inPeriod(order, { kind: 'campaign', campaignId: 'c22' }, campaigns), true);
  assert.equal(inPeriod(order, { kind: 'campaign', campaignId: 'c23' }, campaigns), false);
  assert.equal(orderCampaign(order, campaigns), 'c22');
});

test('S22 an order without a campaign belongs to the campaign whose season holds its date, both ends included', () => {
  const period = { kind: 'campaign', campaignId: 'c23' };
  assert.equal(inPeriod(fact({ issuedOn: '2023-07-01' }), period, campaigns), true);
  assert.equal(inPeriod(fact({ issuedOn: '2024-06-30' }), period, campaigns), true);
  assert.equal(inPeriod(fact({ issuedOn: '2023-06-30' }), period, campaigns), false);
  assert.equal(inPeriod(fact({ issuedOn: '2024-07-01' }), period, campaigns), false);
  assert.equal(inPeriod(fact(), { kind: 'campaign', campaignId: 'cx' }, campaigns), false, 'a campaign without years holds only its own orders');
  assert.equal(orderCampaign(fact({ issuedOn: '2024-08-02' }), campaigns), 'c24');
  assert.equal(orderCampaign(fact({ issuedOn: '2019-08-02' }), campaigns), null);
});

test('S22 a date range holds the orders issued between Desde and Hasta, both included, whatever their campaign', () => {
  const period = { kind: 'range', from: '2024-01-01', to: '2024-03-31' };
  assert.equal(inPeriod(fact({ issuedOn: '2024-01-01', campaignId: 'c22' }), period, campaigns), true);
  assert.equal(inPeriod(fact({ issuedOn: '2024-03-31' }), period, campaigns), true);
  assert.equal(inPeriod(fact({ issuedOn: '2024-04-01' }), period, campaigns), false);
  assert.equal(inPeriod(fact(), null, campaigns), false);
});

test('S22 the period form: a campaign, or a complete range in order; anything else is no period with its reason', () => {
  assert.deepEqual(periodFromForm({ mode: 'campaign', campaignId: 'c23' }), { period: { kind: 'campaign', campaignId: 'c23' }, problem: null });
  assert.deepEqual(periodFromForm({ mode: 'campaign', campaignId: '' }), { period: null, problem: 'Elige una campaña.' });
  assert.deepEqual(periodFromForm({ mode: 'range', from: '2024-01-01', to: '2024-02-01' }),
    { period: { kind: 'range', from: '2024-01-01', to: '2024-02-01' }, problem: null });
  assert.deepEqual(periodFromForm({ mode: 'range', from: '2024-01-01', to: '' }), { period: null, problem: 'Indica Desde y Hasta.' });
  assert.deepEqual(periodFromForm({ mode: 'range', from: '2024-03-01', to: '2024-02-01' }), { period: null, problem: 'Desde debe ser anterior o igual a Hasta.' });
});

test('S22 defaults: A is the newest campaign with orders of the plot and B the previous one', () => {
  const facts = [fact({ campaignId: 'c22' }), fact({ issuedOn: '2023-09-01' }), fact({ issuedOn: '2024-09-01' })];
  assert.deepEqual(defaultPeriods(facts, campaigns, []), { a: { mode: 'campaign', campaignId: 'c24', from: '', to: '' },
    b: { mode: 'campaign', campaignId: 'c23', from: '', to: '' } });
  // With orders in one campaign only, B is the newest other campaign of the plot crops, else of the catalog.
  assert.equal(defaultPeriods([fact({ campaignId: 'c23' })], campaigns, [{ campaignId: 'c22' }]).b.campaignId, 'c22');
  assert.equal(defaultPeriods([fact({ campaignId: 'c23' })], campaigns, []).b.campaignId, 'c24');
  assert.deepEqual(defaultPeriods([], [], []).a, { mode: 'campaign', campaignId: '', from: '', to: '' });
});

test('S22 the campaigns of a period: its own campaign, or every campaign whose season overlaps the range', () => {
  assert.deepEqual(periodCampaignIds({ kind: 'campaign', campaignId: 'c23' }, campaigns), ['c23']);
  assert.deepEqual(periodCampaignIds({ kind: 'range', from: '2024-05-01', to: '2024-08-01' }, campaigns), ['c23', 'c24']);
  assert.deepEqual(periodCampaignIds(null, campaigns), []);
});

// Aggregation

test('S22 an order detail gives this plot worked area, its campaign, crop and lines; a summary gives none of them', () => {
  const detail = { id: 'o1', issuedOn: '2024-01-02', laborTypeId: 'l1', campaignId: 'c23', cropId: 'k1', status: 'realizada',
    plots: [{ plotId: 'other', workedAreaHectares: 99 }, { plotId: 'p1', workedAreaHectares: 12.5 }],
    lines: [{ inputId: 'i1', dosePerHectare: 2, unit: 'l' }] };
  assert.deepEqual(orderFacts(detail, 'p1'), { id: 'o1', issuedOn: '2024-01-02', laborTypeId: 'l1', campaignId: 'c23', cropId: 'k1', worked: 12.5,
    lines: [{ inputId: 'i1', dose: 2, unit: 'l' }] });
  assert.deepEqual(orderFacts({ id: 'o2', issuedOn: '2024-01-03', laborTypeId: 'l2', status: 'emitida' }, 'p1'),
    { id: 'o2', issuedOn: '2024-01-03', laborTypeId: 'l2', campaignId: null, cropId: null, worked: null, lines: [] });
});

test('S22 units fold into families: litres (cc, ml) and kilograms (g, t); any other unit stays its own family', () => {
  assert.deepEqual(unitFamily('lts'), { unit: 'L', factor: 1 });
  assert.deepEqual(unitFamily('cc'), { unit: 'L', factor: 0.001 });
  assert.deepEqual(unitFamily('ml'), { unit: 'L', factor: 0.001 });
  assert.deepEqual(unitFamily('Kg'), { unit: 'kg', factor: 1 });
  assert.deepEqual(unitFamily('g'), { unit: 'kg', factor: 0.001 });
  assert.deepEqual(unitFamily('tn'), { unit: 'kg', factor: 1000 });
  assert.deepEqual(unitFamily('bolsa'), { unit: 'bolsa', factor: 1 });
  assert.deepEqual(unitFamily(''), { unit: 'sin unidad', factor: 1 });
});

test('S22 input usage: dose x worked area per product and unit family, with the count of applications', () => {
  const inputs = [{ id: 'i1', commercialName: 'Herbicida Uno' }, { id: 'i2', commercialName: 'Urea Ejemplo' }];
  const facts = [
    fact({ worked: 10, lines: [{ inputId: 'i1', dose: 2, unit: 'l' }, { inputId: 'i2', dose: 100, unit: 'kg' }] }),
    fact({ worked: 5, lines: [{ inputId: 'i1', dose: 500, unit: 'cc' }] }),
    fact({ worked: null, lines: [{ inputId: 'i1', dose: 3, unit: 'l' }] }),
  ];
  const usage = inputUsage(facts, inputs);
  assert.deepEqual(usage.map(row => [row.name, row.unit, row.quantity, row.applications]),
    [['Urea Ejemplo', 'kg', 1000, 1], ['Herbicida Uno', 'L', 22.5, 3]]);
  assert.deepEqual(usageByUnit(usage).map(group => group.unit), ['kg', 'L']);
  assert.equal(inputUsage([fact({ lines: [{ inputId: 'gone', dose: 1, unit: 'l' }] })], inputs)[0].name, 'Sin referencia');
});

test('S22 labor counts per labor type, A beside B, most frequent first, names by labor type', () => {
  const labors = [{ id: 'l1', name: 'Siembra' }, { id: 'l2', name: 'Pulverización', abbreviation: 'PT' }];
  const rows = laborCounts([fact(), fact(), fact({ laborTypeId: 'l2' })], [fact({ laborTypeId: 'l2' }), fact({ laborTypeId: 'l2' }), fact({ laborTypeId: 'l9' })], labors);
  assert.deepEqual(rows, [
    { id: 'l2', name: 'Pulverización (PT)', a: 1, b: 2 }, { id: 'l1', name: 'Siembra', a: 2, b: 0 }, { id: 'l9', name: 'Sin referencia', a: 0, b: 1 },
  ]);
});

test('S22 a period summary: labors, treated hectares (orders with inputs) and distinct inputs', () => {
  const facts = [fact({ worked: 10, lines: [{ inputId: 'i1', dose: 1, unit: 'l' }, { inputId: 'i2', dose: 1, unit: 'l' }] }),
    fact({ worked: 7.5, lines: [{ inputId: 'i1', dose: 1, unit: 'l' }] }), fact({ worked: 30, lines: [] })];
  assert.deepEqual(periodSummary(facts), { labors: 3, hectares: 17.5, inputs: 2 });
  assert.deepEqual(periodSummary([]), { labors: 0, hectares: 0, inputs: 0 });
});

// Pies

test('S22 a pie keeps the six largest and groups the rest as "Otros"; six or fewer stay whole', () => {
  const items = [1, 9, 3, 7, 5, 2, 8, 4].map((quantity, n) => ({ key: `k${n}`, name: `Producto ${n}`, quantity }));
  const slices = pieSlices(items);
  assert.deepEqual(slices.map(slice => slice.name), ['Producto 1', 'Producto 6', 'Producto 3', 'Producto 4', 'Producto 7', 'Producto 2', 'Otros']);
  assert.equal(slices.at(-1).quantity, 3);
  assert.equal(slices.at(-1).other, true);
  assert.ok(Math.abs(slices.reduce((sum, slice) => sum + slice.share, 0) - 1) < 1e-9);
  assert.equal(pieSlices(items.slice(0, 6)).length, 6);
  assert.deepEqual(pieSlices([]), []);
  assert.deepEqual(pieSlices([{ key: 'z', name: 'Cero', quantity: 0 }]), [], 'nothing measurable draws no pie');
});

test('S22 a product keeps one colour in both pies; "Otros" has its own', () => {
  const a = pieSlices([{ key: 'x', name: 'X', quantity: 5 }, { key: 'y', name: 'Y', quantity: 1 }]);
  const b = pieSlices([{ key: 'y', name: 'Y', quantity: 9 }, { key: 'z', name: 'Z', quantity: 1 }]);
  const colors = sliceColors(a, b);
  assert.equal(colors.get('y'), 1);
  assert.equal(colors.get('x'), 2);
  assert.equal(colors.get('z'), 3);
  assert.equal(colors.get('other'), 'other');
});

// SVG geometry

test('S22 the slices of a pie start at 12 o\'clock and their arcs add up to the full circle', () => {
  const angles = pieGeometry([3, 1, 2, 0]);
  assert.equal(angles[0].start, -Math.PI / 2);
  for (let n = 1; n < angles.length; n += 1) assert.equal(angles[n].start, angles[n - 1].end);
  const swept = angles.reduce((sum, slice) => sum + (slice.end - slice.start), 0);
  assert.ok(Math.abs(swept - 2 * Math.PI) < 1e-9);
  assert.ok(Math.abs(angles.at(-1).end - (3 * Math.PI) / 2) < 1e-9);
  assert.deepEqual(pieGeometry([0, 0]), []);
});

test('S22 a slice path: a wedge from the centre, the large-arc flag past half a circle, a whole circle as two arcs', () => {
  assert.equal(slicePath(100, 100, 50, -Math.PI / 2, 0), 'M100 100L100 50A50 50 0 0 1 150 100Z');
  assert.match(slicePath(100, 100, 50, -Math.PI / 2, Math.PI), /A50 50 0 1 1 /);
  const whole = slicePath(100, 100, 50, -Math.PI / 2, (3 * Math.PI) / 2);
  assert.equal(whole, 'M100 50A50 50 0 1 1 100 150A50 50 0 1 1 100 50Z');
});

// KPIs

test('S22 KPI delta of A against B: a percentage, zero when both are zero, no base when B is zero', () => {
  assert.equal(percentDelta(12, 10), 20);
  assert.equal(percentDelta(5, 10), -50);
  assert.equal(percentDelta(0, 0), 0);
  assert.equal(percentDelta(4, 0), null);
  assert.equal(deltaLabel(20), '+20 %');
  assert.equal(deltaLabel(-12.345), '−12,3 %');
  assert.equal(deltaLabel(0), '0 %');
  assert.equal(deltaLabel(null), 'Sin base en B');
});

// Yields

test('S22 an illustrative yield is stable for a plot, campaign and crop, and within the typical range of the crop', () => {
  const soy = { id: 'k1', name: 'Soja' };
  const first = illustrativeYield('p1', 'c23', soy);
  assert.deepEqual(illustrativeYield('p1', 'c23', soy), first);
  assert.equal(first.forage, null);
  assert.ok(first.grain >= 2600 && first.grain <= 3800 && first.grain % 10 === 0, String(first.grain));
  assert.notDeepEqual(illustrativeYield('p1', 'c22', soy), first);
  const pasture = illustrativeYield('p1', 'c23', { id: 'k2', name: 'Pastura base alfalfa' });
  assert.equal(pasture.grain, null);
  assert.ok(pasture.forage >= 7000 && pasture.forage <= 13000);
  const unknown = illustrativeYield('p1', 'c23', null);
  assert.ok(unknown.grain >= 3000 && unknown.grain <= 5000);
});

test('S22 yield rows: stored values as they are; a campaign without any stored yield gets labelled example values', () => {
  const crops = [{ id: 'k1', name: 'Trigo' }, { id: 'k2', name: 'Soja' }, { id: 'k3', name: 'Maíz' }];
  const plotCrops = [
    { campaignId: 'c23', cropId: 'k1', position: 1, grainYieldKgHa: 4100, forageBiomassKgHa: null },
    { campaignId: 'c23', cropId: 'k2', position: 2, grainYieldKgHa: null, forageBiomassKgHa: null },
    { campaignId: 'c22', cropId: 'k3', position: 1, grainYieldKgHa: null, forageBiomassKgHa: null },
  ];
  const rows = yieldRows({ plotId: 'p1', plotCrops, campaigns, crops, campaignIds: ['c24'], orderCrops: new Map([['c24', 'k2']]) });
  assert.deepEqual(rows.map(row => [row.campaign, row.crop, row.example]),
    [['2022/2023', 'Maíz', true], ['2023/2024', 'Trigo', false], ['2023/2024', 'Soja', false], ['Campaña 24-25', 'Soja', true]]);
  assert.equal(rows[1].grain, 4100);
  assert.equal(rows[2].grain, null, 'a campaign with a stored yield shows no example for its other crop');
  assert.deepEqual(rows[0], { ...rows[0], ...illustrativeYield('p1', 'c22', crops[2]) });
  assert.equal(yieldRows({ plotId: 'p1', plotCrops: [], campaigns, crops, campaignIds: ['cx'] })[0].crop, 'Sin cultivo cargado');
  assert.equal(exampleLabel, 'dato de ejemplo');
});

test('S22 average yield of grain and forage over the rows with a value, saying when an example value is part of it', () => {
  const rows = [{ campaignId: 'a', grain: 3000, forage: null, example: false }, { campaignId: 'b', grain: 5000, forage: 8000, example: true },
    { campaignId: 'c', grain: null, forage: null, example: false }];
  assert.deepEqual(averageYield(rows, 'grain'), { value: 4000, count: 2, example: true });
  assert.deepEqual(averageYield(rows, 'forage'), { value: 8000, count: 1, example: true });
  assert.deepEqual(averageYield(rows.filter(row => row.campaignId === 'a'), 'grain'), { value: 3000, count: 1, example: false });
  assert.deepEqual(averageYield([], 'grain'), { value: null, count: 0, example: false });
});

// Loading

test('S22 every order of the plot is read page by page (limit 500) until the total, then stops', async () => {
  const asked = [];
  const rows = Array.from({ length: 1203 }, (_, n) => ({ id: `o${n}` }));
  const all = await readAllPages(async offset => { asked.push(offset); return { data: rows.slice(offset, offset + 500), total: rows.length }; });
  assert.deepEqual(asked, [0, 500, 1000]);
  assert.equal(all.length, 1203);
  // Without a total, a short page is the last one.
  const short = await readAllPages(async offset => ({ data: offset ? [] : [{ id: 'a' }], total: null }));
  assert.equal(short.length, 1);
  await assert.rejects(readAllPages(async () => { throw new Error('La API no responde.'); }), /La API no responde/);
});

test('S22 details are read a few at a time and keep their order; a failed read is the fallback value', async () => {
  let running = 0;
  let peak = 0;
  const out = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async value => {
    running += 1; peak = Math.max(peak, running);
    await new Promise(resolve => setTimeout(resolve, 2));
    running -= 1;
    if (value === 4) throw new Error('fail');
    return value * 10;
  }, () => 'fallback');
  assert.deepEqual(out, [10, 20, 30, 'fallback', 50, 60, 70]);
  assert.ok(peak <= 3);
});

// Menu, banner and help

test('S22 Tablero is pinned right after Cuaderno de campo, with its own icon and help', () => {
  const keys = navigationPinned.map(item => item.key);
  assert.equal(keys[keys.indexOf('field-notebook') + 1], 'dashboard');
  assert.equal(sectionTitle('dashboard'), 'Tablero');
  assert.equal(groupOf('dashboard'), undefined);
  assert.match(read('app/backoffice/icons.jsx'), /\n {2}dashboard: '/);
  assert.match(read('app/backoffice/workspace.jsx'), /key === 'dashboard'/);
  assert.equal(helpKeyFor('dashboard'), 'tablero');
  assert.equal(helpScreens.tablero, 'Tablero');
});

test('S22 the banner says the board mixes real orders with example values', () => {
  assert.equal(dashboardBanner, 'Tablero de demostración: combina datos reales de las órdenes con valores de ejemplo donde todavía no hay registros. '
    + 'Sirve para mostrar qué análisis se pueden hacer.');
});

test('S22 tablero.md follows the help format, explains the period rule and the units, and the README and index list it', () => {
  const file = path.join(helpDir, 'tablero.md');
  assert.ok(existsSync(file));
  const { meta, body } = parseFrontMatter(readFileSync(file, 'utf8'));
  assert.equal(meta.screen, 'tablero');
  assert.equal(meta.title, 'Tablero');
  assert.equal(meta.reviewed, '2026-12-17');
  for (const words of ['dato de ejemplo', '1 de julio', '30 de junio', 'Período A', 'Período B', 'Otros', 'Ver datos', 'L', 'kg']) assert.ok(body.includes(words), words);
  assert.match(readFileSync(path.join(helpDir, 'README.md'), 'utf8'), /\| `dashboard` \| `tablero` \|/);
  assert.match(readFileSync(path.join(helpDir, 'index.md'), 'utf8'), /\| \[tablero\]\(tablero\.md\) \| Tablero \|/);
});

test('S22 the charts draw with theme colours, defined for the light and the dark theme', () => {
  const brand = read('app/backoffice/brand.css');
  const [light, dark] = brand.split('[data-theme=dark]');
  for (const name of ['--brand-chart-1', '--brand-chart-6', '--brand-chart-other', '--brand-chart-a', '--brand-chart-b', '--brand-chart-grain', '--brand-chart-forage']) {
    assert.ok(light.includes(`${name}:`), `light ${name}`);
    assert.ok(dark.includes(`${name}:`), `dark ${name}`);
  }
  assert.ok(!/#[0-9a-f]{3,6}\b/i.test(read('app/backoffice/dashboard.css')), 'dashboard.css names no colour of its own');
  assert.match(read('app/backoffice/shell.jsx'), /import '\.\/dashboard\.css';/);
});
