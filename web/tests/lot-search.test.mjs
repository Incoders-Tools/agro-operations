import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rootDestination } from '../app/deployment.mjs';
import { helpKeyFor, helpScreens } from '../app/backoffice/help.mjs';
import { parseFrontMatter } from '../app/backoffice/markdown.mjs';
import { landingFor, landingSection, navigationPinned, sectionTitle } from '../app/backoffice/navigation.mjs';
import {
  orderCandidates, ordersWithPlot, orderSearchTerm, plotAreaLabel, plotCropLines, plotSearchIndex, searchPlots, searchLimit, soilHighlights,
} from '../app/backoffice/plot-search.mjs';

// odd/tasks/fit-screens-lot-search.md, T2 (S8): the mobile "Buscar lote" screen at /lotes and the root redirect.

const webDir = fileURLToPath(new URL('../', import.meta.url));
const helpDir = fileURLToPath(new URL('../../docs/help/', import.meta.url));

const clients = [{ id: 'c1', name: 'Agropecuaria Ñandú' }, { id: 'c2', name: 'Cliente Ejemplo' }];
const fields = [{ id: 'f1', clientId: 'c1', name: 'Campo Norte' }, { id: 'f2', clientId: 'c2', name: 'La Esperanza' }];
const plots = [
  { id: 'p1', fieldId: 'f1', code: 'CEJ-NORTE-03', name: 'Lote del Molino', areaHectares: 52.5 },
  { id: 'p2', fieldId: 'f1', code: 'CEJ-NORTE-01', name: 'Bajo', areaHectares: 1234.25 },
  { id: 'p3', fieldId: 'f2', code: null, name: 'Potrero Sur', areaHectares: 10 },
];
const index = plotSearchIndex({ clients, fields, plots });
const ids = result => result.results.map(entry => entry.plot.id);

test('S8 the search matches plot code, plot name, field name and client name', () => {
  assert.deepEqual(ids(searchPlots(index, 'norte-03')), ['p1']);
  assert.deepEqual(ids(searchPlots(index, 'molino')), ['p1']);
  assert.deepEqual(ids(searchPlots(index, 'esperanza')), ['p3']);
  assert.deepEqual(ids(searchPlots(index, 'ejemplo')), ['p3']);
  assert.deepEqual(ids(searchPlots(index, 'campo norte')), ['p2', 'p1']);
  assert.deepEqual(ids(searchPlots(index, 'nada que ver')), []);
});

test('S8 the search ignores accents and case, in the term and in the data', () => {
  assert.deepEqual(ids(searchPlots(index, 'NANDU')), ['p2', 'p1']);
  assert.deepEqual(ids(searchPlots(index, 'ñandú')), ['p2', 'p1']);
  assert.deepEqual(ids(searchPlots(index, 'POTRERO súr')), ['p3']);
  assert.deepEqual(ids(searchPlots(index, '  cej-norte-01 ')), ['p2']);
});

test('S8 every word must match somewhere; an exact code comes first, then by client, field and code', () => {
  assert.deepEqual(ids(searchPlots(index, 'norte bajo')), ['p2']);
  assert.deepEqual(ids(searchPlots(index, 'cej-norte-03')), ['p1']);
  const extra = plotSearchIndex({ clients, fields, plots: [...plots, { id: 'p4', fieldId: 'f1', code: 'CEJ-NORTE-03B', name: 'Alto', areaHectares: 1 }] });
  assert.deepEqual(ids(searchPlots(extra, 'cej-norte-03')), ['p1', 'p4']);
  assert.deepEqual(ids(searchPlots(index, '')), ['p2', 'p1', 'p3']);
});

test('S8 the results stop at the limit and say how many matched', () => {
  assert.equal(searchLimit, 50);
  const many = Array.from({ length: 60 }, (_, n) => ({ id: `x${n}`, fieldId: 'f1', code: `L-${String(n).padStart(2, '0')}`, name: 'Lote', areaHectares: 1 }));
  const big = plotSearchIndex({ clients, fields, plots: many });
  const result = searchPlots(big, 'lote');
  assert.equal(result.results.length, 50);
  assert.equal(result.total, 60);
  assert.equal(result.more, true);
  assert.equal(searchPlots(big, 'l-05').more, false);
  assert.equal(searchPlots(big, 'lote', 5).results.length, 5);
});

test('S8 a card shows the field and client of its plot and the area with es-AR decimals', () => {
  const [entry] = searchPlots(index, 'bajo').results;
  assert.equal(entry.field.name, 'Campo Norte');
  assert.equal(entry.client.name, 'Agropecuaria Ñandú');
  assert.equal(plotAreaLabel(entry.plot.areaHectares), '1.234,25 ha');
  assert.equal(plotAreaLabel('52.5'), '52,5 ha');
  assert.equal(plotAreaLabel(null), 'Sin superficie');
  // A plot whose field is missing still shows.
  const orphan = plotSearchIndex({ clients, fields, plots: [{ id: 'o', fieldId: 'gone', code: 'X', name: 'Huérfano', areaHectares: 1 }] });
  assert.equal(searchPlots(orphan, 'huerfano').results[0].field, null);
});

test('S8 crops per campaign: newest campaign first, then position, with use, variety and yields', () => {
  const campaigns = [{ id: 'k1', name: '2023/24' }, { id: 'k2', name: '2024/25' }];
  const crops = [{ id: 'r1', name: 'Soja' }, { id: 'r2', name: 'Trigo' }];
  const rows = [
    { id: 'a', campaignId: 'k1', cropId: 'r1', position: 1, role: 'renta', variety: 'DM 46', grainYieldKgHa: 3200.5, forageBiomassKgHa: null },
    { id: 'b', campaignId: 'k2', cropId: 'r1', position: 2, role: 'servicio', variety: null, grainYieldKgHa: 0, forageBiomassKgHa: null },
    { id: 'c', campaignId: 'k2', cropId: 'r2', position: 1, role: 'renta', variety: null, grainYieldKgHa: null, forageBiomassKgHa: 1500 },
  ];
  assert.deepEqual(plotCropLines(rows, campaigns, crops), [
    { id: 'c', campaign: '2024/25', position: 1, crop: 'Trigo', role: 'Renta', variety: null, yields: ['Biomasa 1.500 kg/ha'] },
    { id: 'b', campaign: '2024/25', position: 2, crop: 'Soja', role: 'Servicio', variety: null, yields: ['Grano 0 kg/ha'] },
    { id: 'a', campaign: '2023/24', position: 1, crop: 'Soja', role: 'Renta', variety: 'DM 46', yields: ['Grano 3.200,5 kg/ha'] },
  ]);
});

test('S8 soil highlights: the first parameters of an analysis with value and unit, plot averages before stations', () => {
  const analysis = { results: [
    { parameter: 'pH', value: 6.25, unit: null, station: 'E1' },
    { parameter: 'Materia orgánica', value: 2.5, unit: '%', station: null },
    { parameter: 'Fósforo', value: 18, unit: 'ppm', station: null },
    { parameter: 'Nitratos', value: 12.1234, unit: 'ppm', station: null },
    { parameter: 'Sodio', value: 1, unit: 'cmol/kg', station: null },
  ] };
  assert.deepEqual(soilHighlights(analysis), ['Materia orgánica 2,5 %', 'Fósforo 18 ppm', 'Nitratos 12,12 ppm', 'Sodio 1 cmol/kg']);
  assert.deepEqual(soilHighlights(analysis, 2), ['Materia orgánica 2,5 %', 'Fósforo 18 ppm']);
  assert.deepEqual(soilHighlights({ results: [{ parameter: 'pH', value: 6.2, unit: '', station: 'E1' }] }), ['pH 6,2 (E1)']);
  assert.deepEqual(soilHighlights({}), []);
});

test('S8 recent orders: searched by the plot code (else its name), narrowed to the client and field, bounded, then confirmed by plot', () => {
  assert.equal(orderSearchTerm({ code: ' CEJ-NORTE-03 ', name: 'Molino' }), 'CEJ-NORTE-03');
  assert.equal(orderSearchTerm({ code: null, name: 'Potrero Sur' }), 'Potrero Sur');
  const summaries = [
    { id: 'w1', firmId: 'firm-a', fieldIds: ['f1'] },
    { id: 'w2', firmId: 'other', fieldIds: ['f1'] },
    { id: 'w3', firmId: 'firm-a', fieldIds: ['f2'] },
    { id: 'w4', firmId: 'firm-b', fieldIds: ['f2', 'f1'] },
    { id: 'w5', firmId: 'firm-a', fieldIds: ['f1'] },
  ];
  const candidates = orderCandidates(summaries, { firmIds: ['firm-a', 'firm-b'], fieldId: 'f1' });
  assert.deepEqual(candidates.map(row => row.id), ['w1', 'w4', 'w5']);
  assert.deepEqual(orderCandidates(summaries, { firmIds: ['firm-a', 'firm-b'], fieldId: 'f1' }, 2).map(row => row.id), ['w1', 'w4']);
  const details = [{ id: 'w1', plots: [{ plotId: 'p2' }] }, { id: 'w4', plots: [{ plotId: 'p1' }, { plotId: 'p9' }] }, null];
  assert.deepEqual(ordersWithPlot(details, 'p1').map(row => row.id), ['w4']);
});

test('S8 "Buscar lote" is pinned right after Órdenes de trabajo and has its own help', () => {
  assert.deepEqual(navigationPinned.slice(0, 2).map(item => item.key), ['work-orders', 'plot-search']);
  assert.equal(sectionTitle('plot-search'), 'Buscar lote');
  assert.equal(helpKeyFor('plot-search'), 'buscar-lote');
  assert.equal(helpScreens['buscar-lote'], 'Buscar lote');
  const icons = readFileSync(path.join(webDir, 'app/backoffice/icons.jsx'), 'utf8');
  assert.match(icons, /'plot-search':\s*'M/);
});

test('S8 /lotes starts on Buscar lote, also after logging in; /backoffice keeps Órdenes de trabajo', () => {
  assert.equal(landingFor('lotes'), 'plot-search');
  assert.equal(landingFor('backoffice'), 'work-orders');
  assert.equal(landingFor(undefined), landingSection);
  assert.equal(landingSection, 'work-orders');
  const page = readFileSync(path.join(webDir, 'app/lotes/page.jsx'), 'utf8');
  assert.match(page, /backofficeEnabled\(process\.env\)/);
  assert.match(page, /entry="lotes"/);
  const workspace = readFileSync(path.join(webDir, 'app/backoffice/workspace.jsx'), 'utf8');
  assert.ok(!/set(Section)\(landingSection\)/.test(workspace), 'login, logout and the password change land on the entry section');
});

test('S8 / redirects to /backoffice wherever the demo notebook is off; the local preview keeps the demo', () => {
  assert.equal(rootDestination({ NODE_ENV: 'development', LOCAL_PREVIEW: '1' }), null);
  assert.equal(rootDestination({ NODE_ENV: 'production', AGRO_BACKOFFICE: '1' }), '/backoffice');
  assert.equal(rootDestination({ AGRO_BACKOFFICE: '1' }), '/backoffice');
  // Without the backoffice there is nothing to send the visitor to: / stays not found.
  assert.equal(rootDestination({ NODE_ENV: 'production' }), null);
  const page = readFileSync(path.join(webDir, 'app/page.jsx'), 'utf8');
  assert.match(page, /rootDestination\(process\.env\)/);
  assert.match(page, /redirect\(/);
});

test('S8 /lotes goes through the proxy as a page, with its own CSP nonce', () => {
  const proxy = readFileSync(path.join(webDir, 'proxy.js'), 'utf8');
  const [, matcher] = /matcher:\s*\['([^']+)'\]/.exec(proxy);
  const pattern = new RegExp(`^${matcher}$`);
  assert.ok(pattern.test('/lotes'));
  assert.ok(pattern.test('/backoffice'));
  assert.ok(!pattern.test('/_next/static/chunk.js'));
});

test('S8 buscar-lote.md follows the help format and the README and index list it', () => {
  const file = path.join(helpDir, 'buscar-lote.md');
  assert.ok(existsSync(file));
  const { meta, body } = parseFrontMatter(readFileSync(file, 'utf8'));
  assert.equal(meta.screen, 'buscar-lote');
  assert.equal(meta.title, 'Buscar lote');
  assert.ok(meta.summary && meta.reviewed);
  for (const words of ['/lotes', 'Ver en Clientes', 'Imprimir / PDF']) assert.ok(body.includes(words), words);
  const readme = readFileSync(path.join(helpDir, 'README.md'), 'utf8');
  const listing = readFileSync(path.join(helpDir, 'index.md'), 'utf8');
  assert.match(readme, /\| `plot-search` \(`\/lotes`\) \| `buscar-lote` \|/);
  assert.match(listing, /\| \[buscar-lote\]\(buscar-lote\.md\) \| Buscar lote \|/);
});
