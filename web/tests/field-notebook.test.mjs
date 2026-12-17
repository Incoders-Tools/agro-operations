import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { helpKeyFor, helpScreens } from '../app/backoffice/help.mjs';
import { parseFrontMatter } from '../app/backoffice/markdown.mjs';
import { landingFor, landingSection, navigationPinned, sectionTitle } from '../app/backoffice/navigation.mjs';
import {
  currentState, entryTypes, importedRotations, nextOrderBatch, notebookTimeline, orderBatchSize, plotIdFromSearch, searchWithPlot, seasonYears,
} from '../app/backoffice/field-notebook.mjs';

// odd/tasks/field-notebook.md, T1 (S1-S4): the "Cuaderno de campo" at /cuaderno with real data.

const webDir = fileURLToPath(new URL('../', import.meta.url));
const helpDir = fileURLToPath(new URL('../../docs/help/', import.meta.url));

const campaigns = [{ id: 'k22', name: '2022/23' }, { id: 'k24', name: '2024/25' }, { id: 'k23', name: '2023/24' }, { id: 'kx', name: 'Sin año' }];
const crops = [{ id: 'trigo', name: 'Trigo' }, { id: 'soja', name: 'Soja' }, { id: 'maiz', name: 'Maíz' }];
const refs = {
  campaigns, crops,
  firms: [{ id: 'firm', name: 'Firma Ejemplo' }],
  labors: [{ id: 'pulv', name: 'Pulverización', abbreviation: 'PULV' }, { id: 'siem', name: 'Siembra', abbreviation: null }],
  stages: [{ id: 'pre', name: 'Presiembra' }],
  contractors: [{ id: 'con', name: 'Contratista Uno' }],
  inputs: [{ id: 'gli', commercialName: 'Glifosato', formulation: 'SL', mixOrder: 2, unit: 'l' }, { id: 'sem', commercialName: 'Semilla', unit: 'kg' }],
  labs: [{ id: 'lab', name: 'Laboratorio Sur' }],
};

const order = (id, issuedOn, status, extra = {}) => ({
  id, firmId: 'firm', number: Number(id.slice(1)), issuedOn, status, laborTypeId: 'pulv', stageId: 'pre', contractorId: 'con',
  plots: [{ plotId: 'p1', workedAreaHectares: 10 }, { plotId: 'p2', workedAreaHectares: 5 }],
  lines: [{ id: `${id}-l1`, inputId: 'gli', dosePerHectare: 2.5, unit: 'l', total: 37.5 }], ...extra,
});

const importRecord = (payload, extra = {}) => ({
  id: 'ir1', entityType: 'plot', entityId: 'p1', sourceReference: 'BASEDATOS!12', verified: false, rawPayloadJson: JSON.stringify(payload), ...extra,
});

test('S3 season years come from "CAMPAÑA 22-23" headers and campaign names, two-digit years in the 2000s', () => {
  assert.deepEqual(seasonYears('CAMPAÑA 22-23'), { start: 2022, end: 2023 });
  assert.deepEqual(seasonYears('Campaña 2023/2024'), { start: 2023, end: 2024 });
  assert.deepEqual(seasonYears('2025/26'), { start: 2025, end: 2026 });
  assert.deepEqual(seasonYears('CAMPANA 19 - 20'), { start: 2019, end: 2020 });
  assert.deepEqual(seasonYears('Campaña 2024'), { start: 2024, end: 2024 });
  assert.equal(seasonYears('CAMPAÑA'), null);
  assert.equal(seasonYears(null), null);
});

test('S3 imported rotations: the plot\'s "CAMPA…" cells, newest season first, unverified, parsed safely', () => {
  const records = [
    importRecord({ CODIGO: 'L-1', 'CAMPAÑA 21-22': ' MAIZ ', 'CAMPAÑA 23-24': 'TRIGO/SOJA', 'CAMPAÑA 22-23': '', 'CAMPAÑA 20-21': null, SUP: '10' }),
    importRecord({ 'CAMPAÑA 23-24': 'OTRO LOTE' }, { id: 'ir2', entityId: 'p2' }),
    importRecord({ 'CAMPAÑA 23-24': 'CAMPO' }, { id: 'ir3', entityType: 'field' }),
  ];
  assert.deepEqual(importedRotations(records, 'p1'), [
    { id: 'ir1:CAMPAÑA 23-24', season: '23-24', label: 'CAMPAÑA 23-24', text: 'TRIGO/SOJA', years: { start: 2023, end: 2024 }, verified: false, source: 'BASEDATOS!12' },
    { id: 'ir1:CAMPAÑA 21-22', season: '21-22', label: 'CAMPAÑA 21-22', text: 'MAIZ', years: { start: 2021, end: 2022 }, verified: false, source: 'BASEDATOS!12' },
  ]);
  // A broken or non-object payload is skipped, never thrown.
  for (const raw of ['not json', '[1]', 'null', '"text"', undefined]) assert.deepEqual(importedRotations([importRecord({}, { rawPayloadJson: raw })], 'p1'), [], String(raw));
  // An already parsed payload is accepted too.
  assert.equal(importedRotations([importRecord({}, { rawPayloadJson: { 'CAMPAÑA 24-25': 'SOJA' } })], 'p1')[0].text, 'SOJA');
  assert.deepEqual(importedRotations(undefined, 'p1'), []);
});

test('S3 the timeline merges orders, crops, soil analyses and imported rotations, newest first, with typed entries', () => {
  const plotCrops = [
    { id: 'c1', campaignId: 'k24', cropId: 'trigo', position: 1, role: 'renta', variety: 'Baguette', grainYieldKgHa: 4200, forageBiomassKgHa: null },
    { id: 'c2', campaignId: 'k24', cropId: 'soja', position: 2, role: 'renta', variety: null, grainYieldKgHa: null, forageBiomassKgHa: null },
  ];
  const soilAnalyses = [{ id: 's1', campaignId: 'k23', sampledOn: '2023-08-10', laboratoryId: 'lab', samplingMethod: 'promedio',
    results: [{ parameter: 'pH', value: 6.1, unit: null, station: null }] }];
  const orders = [order('w7', '2024-11-02', 'realizada'), order('w9', '2025-01-15', 'emitida', { stageId: null, laborTypeId: 'siem' })];
  const rotations = importedRotations([importRecord({ 'CAMPAÑA 22-23': 'MAIZ' })], 'p1');
  const timeline = notebookTimeline({ plotId: 'p1', orders, plotCrops, soilAnalyses, rotations, refs });
  assert.deepEqual(timeline.map(entry => `${entry.type}:${entry.id}`),
    ['crop:c2', 'crop:c1', 'order:w9', 'order:w7', 'soil:s1', 'rotation:ir1:CAMPAÑA 22-23']);
  assert.deepEqual(entryTypes.map(type => [type.key, type.label]), [
    ['order', 'Orden de trabajo'], ['crop', 'Cultivo'], ['soil', 'Análisis de suelo'], ['rotation', 'Rotación importada']]);

  const [second, first, issued, done, soil, rotation] = timeline;
  assert.deepEqual(first, { type: 'crop', id: 'c1', when: '2025-06-30', title: 'Trigo', season: 'Campaña 2024/25',
    details: ['1.º cultivo', 'Renta', 'Baguette'], yields: ['Grano 4.200 kg/ha'] });
  assert.equal(second.title, 'Soja');
  assert.deepEqual(done, {
    type: 'order', id: 'w7', when: '2024-11-02', date: '02/11/2024', number: 7, title: 'Firma Ejemplo Nº 7', status: 'realizada', statusLabel: 'Realizada', badge: null,
    labor: 'Pulverización (PULV)', stage: 'Presiembra', contractor: 'Contratista Uno', worked: '10 ha', plotCount: 2,
    products: [{ id: 'w7-l1', name: 'Glifosato SL · orden de mezcla 2', dose: '2,5 L/ha', total: '25 L', orderTotal: '37,5 L' }],
  });
  assert.equal(issued.labor, 'Siembra');
  assert.equal(issued.stage, null);
  assert.deepEqual(soil, { type: 'soil', id: 's1', when: '2023-08-10', date: '10/08/2023', title: 'Laboratorio Sur', season: 'Campaña 2023/24',
    method: 'Promedio del lote', results: ['pH 6,1'] });
  assert.deepEqual(rotation, { type: 'rotation', id: 'ir1:CAMPAÑA 22-23', when: '2023-06-30', title: 'MAIZ', season: 'Campaña 22-23', source: 'BASEDATOS!12',
    verified: false });
});

test('S3 orders without this plot are left out; unknown references and undated entries still show, last', () => {
  const orders = [order('w1', '2024-01-01', 'realizada', { plots: [{ plotId: 'p2', workedAreaHectares: 5 }] }),
    order('w2', '2024-02-01', 'cancelada', { firmId: 'gone', laborTypeId: 'gone', contractorId: 'gone', lines: [], plots: [{ plotId: 'p1', workedAreaHectares: 3 }] })];
  const plotCrops = [{ id: 'c9', campaignId: 'kx', cropId: 'gone', position: 1, role: 'servicio', variety: null }];
  const timeline = notebookTimeline({ plotId: 'p1', orders, plotCrops, soilAnalyses: [], rotations: [], refs });
  assert.deepEqual(timeline.map(entry => entry.id), ['w2', 'c9']);
  assert.equal(timeline[0].title, 'Nº 2');
  assert.equal(timeline[0].labor, 'Sin referencia');
  assert.equal(timeline[0].contractor, 'Sin referencia');
  assert.deepEqual(timeline[0].products, []);
  assert.equal(timeline[0].plotCount, 1);
  assert.equal(timeline[1].title, 'Sin referencia');
  assert.equal(timeline[1].when, '');
  assert.deepEqual(notebookTimeline({ plotId: 'p1', refs }), []);
});

test('S2 current state: latest campaign crops, last completed order, issued orders and latest soil analysis', () => {
  const plotCrops = [
    { id: 'old', campaignId: 'k22', cropId: 'maiz', position: 1, role: 'renta' },
    { id: 'b', campaignId: 'k24', cropId: 'soja', position: 2, role: 'renta' },
    { id: 'a', campaignId: 'k24', cropId: 'trigo', position: 1, role: 'renta', variety: 'Baguette' },
  ];
  const orders = [order('w1', '2024-03-01', 'realizada'), order('w2', '2024-05-01', 'realizada'), order('w3', '2024-06-01', 'emitida'),
    order('w4', '2024-07-01', 'cancelada'), order('w5', '2024-04-01', 'emitida'), order('w6', '2024-09-01', 'realizada', { plots: [{ plotId: 'p2', workedAreaHectares: 1 }] })];
  const soilAnalyses = [{ id: 's1', sampledOn: '2022-05-01' }, { id: 's2', sampledOn: '2024-02-01' }];
  const rotations = importedRotations([importRecord({ 'CAMPAÑA 23-24': 'TRIGO/SOJA' })], 'p1');
  const state = currentState({ plotId: 'p1', plotCrops, campaigns, crops, rotations, orders, soilAnalyses });
  assert.deepEqual(state.crop, { source: 'recorded', season: 'Campaña 2024/25', crops: ['Trigo', 'Soja'], details: ['Baguette'] });
  assert.equal(state.lastDone.id, 'w2');
  assert.deepEqual(state.pending.map(row => row.id), ['w3', 'w5']);
  assert.equal(state.soil.id, 's2');
});

test('S2 current state: the imported rotation stands in when it is newer than every recorded crop, marked unverified', () => {
  const rotations = importedRotations([importRecord({ 'CAMPAÑA 23-24': 'TRIGO/SOJA', 'CAMPAÑA 22-23': 'MAIZ' })], 'p1');
  const older = [{ id: 'old', campaignId: 'k22', cropId: 'maiz', position: 1, role: 'renta' }];
  assert.deepEqual(currentState({ plotId: 'p1', plotCrops: older, campaigns, crops, rotations }).crop,
    { source: 'imported', season: 'Campaña 23-24', crops: ['TRIGO/SOJA'], details: [], verified: false });
  // Same season: the recorded crop wins over the workbook.
  const same = [{ id: 'same', campaignId: 'k23', cropId: 'soja', position: 1, role: 'renta' }];
  assert.equal(currentState({ plotId: 'p1', plotCrops: same, campaigns, crops, rotations }).crop.source, 'recorded');
  assert.equal(currentState({ plotId: 'p1', plotCrops: [], campaigns, crops, rotations }).crop.source, 'imported');
  assert.deepEqual(currentState({ plotId: 'p1' }), { crop: null, lastDone: null, pending: [], soil: null });
});

test('S3 orders load in bounded batches of 20 with "Ver más"', () => {
  assert.equal(orderBatchSize, 20);
  const candidates = Array.from({ length: 45 }, (_, n) => ({ id: `w${n}` }));
  assert.deepEqual(nextOrderBatch(candidates, 0).map(row => row.id), candidates.slice(0, 20).map(row => row.id));
  assert.equal(nextOrderBatch(candidates, 40).length, 5);
  assert.deepEqual(nextOrderBatch(candidates, 45), []);
  assert.equal(nextOrderBatch(candidates, 0, 3).length, 3);
});

test('S4 the lote query param: read, set and cleared, keeping the other params', () => {
  assert.equal(plotIdFromSearch('?lote=abc-1'), 'abc-1');
  assert.equal(plotIdFromSearch('?x=1&lote=%20abc%20'), 'abc');
  assert.equal(plotIdFromSearch('?lote='), null);
  assert.equal(plotIdFromSearch(''), null);
  assert.equal(plotIdFromSearch(undefined), null);
  assert.equal(searchWithPlot('', 'abc'), '?lote=abc');
  assert.equal(searchWithPlot('?x=1&lote=old', 'new id'), '?x=1&lote=new+id');
  assert.equal(searchWithPlot('?x=1&lote=old', null), '?x=1');
  assert.equal(searchWithPlot('?lote=old', null), '');
});

test('S1 "Cuaderno de campo" is pinned right after Buscar lote, with an icon and its own help', () => {
  assert.deepEqual(navigationPinned.slice(0, 3).map(item => item.key), ['work-orders', 'plot-search', 'field-notebook']);
  assert.equal(sectionTitle('field-notebook'), 'Cuaderno de campo');
  assert.equal(helpKeyFor('field-notebook'), 'cuaderno-de-campo');
  assert.equal(helpScreens['cuaderno-de-campo'], 'Cuaderno de campo');
  const icons = readFileSync(path.join(webDir, 'app/backoffice/icons.jsx'), 'utf8');
  assert.match(icons, /'field-notebook':\s*'M/);
  const workspace = readFileSync(path.join(webDir, 'app/backoffice/workspace.jsx'), 'utf8');
  assert.match(workspace, /key === 'field-notebook'/);
});

test('S1 /cuaderno starts on the notebook, also after logging in; /lotes and /backoffice keep theirs', () => {
  assert.equal(landingFor('cuaderno'), 'field-notebook');
  assert.equal(landingFor('lotes'), 'plot-search');
  assert.equal(landingFor('backoffice'), landingSection);
  const page = readFileSync(path.join(webDir, 'app/cuaderno/page.jsx'), 'utf8');
  assert.match(page, /backofficeEnabled\(process\.env\)/);
  assert.match(page, /entry="cuaderno"/);
  assert.match(page, /notFound\(\)/);
});

test('S1 cuaderno-de-campo.md follows the help format and the README and index list it', () => {
  const file = path.join(helpDir, 'cuaderno-de-campo.md');
  assert.ok(existsSync(file));
  const { meta, body } = parseFrontMatter(readFileSync(file, 'utf8'));
  assert.equal(meta.screen, 'cuaderno-de-campo');
  assert.equal(meta.title, 'Cuaderno de campo');
  assert.ok(meta.summary && meta.reviewed);
  for (const words of ['/cuaderno', '?lote=', 'Estado actual', 'Historial', 'Importado, sin verificar', 'Rotación importada', 'Ver más', 'Imprimir / PDF']) {
    assert.ok(body.includes(words), words);
  }
  const readme = readFileSync(path.join(helpDir, 'README.md'), 'utf8');
  const listing = readFileSync(path.join(helpDir, 'index.md'), 'utf8');
  assert.match(readme, /\| `field-notebook` \(`\/cuaderno`\) \| `cuaderno-de-campo` \|/);
  assert.match(listing, /\| \[cuaderno-de-campo\]\(cuaderno-de-campo\.md\) \| Cuaderno de campo \|/);
});
