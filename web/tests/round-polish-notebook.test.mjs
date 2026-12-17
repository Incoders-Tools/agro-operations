// odd/tasks/round-polish-delete-notebook.md, T6 (S7): the notebook's compact plot header, the collapsible explorer, the
// sheet views (Dos columnas, Ancho completo, Lista), the Q26 engineer note and the informative message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { engineerQuestions, noteKeyPattern, questionText } from '../app/backoffice/engineer-questions.mjs';
import {
  explorerChoice, explorerCollapsed, explorerLabels, notebookExplorerSection, notebookListRows, notebookNotice, notebookTimeline, noticeStorageKey,
  readNoticeDismissed, sheetViewChoices, sheetViewClass, sheetViewOf, sheetViewOptions, sheetViewSections, writeNoticeDismissed,
} from '../app/backoffice/field-notebook.mjs';
import { createLayoutPreference, layoutSectionPattern, readLayout, sectionLayout, viewModes } from '../app/backoffice/layout-preference.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');
const css = read('app/backoffice/field-notebook.css');
const jsx = read('app/backoffice/field-notebook.jsx');

const memoryStorage = () => {
  const map = new Map();
  return { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key), map };
};

// S7 b: the explorer

test('S7b the explorer is expanded by default and its collapse is the panel choice of section notebook-explorer', () => {
  assert.equal(notebookExplorerSection, 'notebook-explorer');
  assert.match(notebookExplorerSection, layoutSectionPattern);
  const empty = sectionLayout({ panels: {}, views: {} }, notebookExplorerSection);
  assert.equal(explorerCollapsed(empty.panel), false);
  assert.equal(explorerCollapsed('pinned'), false);
  assert.equal(explorerCollapsed('hidden'), true);
  assert.equal(explorerChoice(true), 'hidden');
  assert.equal(explorerChoice(false), 'pinned');
  assert.deepEqual(explorerLabels, { hide: 'Ocultar explorador', show: 'Mostrar explorador' });
});

test('S7b the collapsed explorer is stored with a value the API accepts (panel shown or hidden)', async () => {
  const saved = [];
  const store = createLayoutPreference({ schedule: (run) => { run(); return 1; }, cancel: () => {} });
  store.connect({ local: null, cache: () => {}, load: () => new Promise(() => {}), save: async choice => { saved.push(choice); return {}; } });
  store.choose(notebookExplorerSection, { panel: explorerChoice(true) });
  await Promise.resolve();
  assert.deepEqual(saved, [{ section: 'notebook-explorer', panel: 'hidden' }]);
  store.choose(notebookExplorerSection, { panel: explorerChoice(false) });
  await Promise.resolve();
  assert.deepEqual(saved[1], { section: 'notebook-explorer', panel: 'shown' });
  assert.equal(explorerCollapsed(sectionLayout(readLayout({ panels: { 'notebook-explorer': 'shown' } }), notebookExplorerSection).panel), false);
});

// S7 c: the sheet views and their storage

test('S7c the sheet has three views, Dos columnas first (the default)', () => {
  assert.deepEqual(sheetViewOptions, [
    { value: 'columns', label: 'Dos columnas' }, { value: 'wide', label: 'Ancho completo' }, { value: 'list', label: 'Lista' },
  ]);
  assert.equal(sheetViewOf({}), 'columns');
  assert.equal(sheetViewOf(sectionLayoutPair({ panels: {}, views: {} })), 'columns');
});

function sectionLayoutPair(layout) {
  return {
    dense: sectionLayout(layout, sheetViewSections.dense, { view: 'cards' }).view,
    width: sectionLayout(layout, sheetViewSections.width, { view: 'cards' }).view,
  };
}

test('S7c the three views map onto two list/cards section keys the API accepts, and read back the same', () => {
  assert.deepEqual(sheetViewSections, { dense: 'notebook-sheet-dense', width: 'notebook-sheet-width' });
  for (const key of Object.values(sheetViewSections)) assert.match(key, layoutSectionPattern);
  for (const mode of ['columns', 'wide', 'list']) {
    const choices = sheetViewChoices(mode);
    for (const choice of choices) {
      assert.ok(Object.values(sheetViewSections).includes(choice.section), choice.section);
      assert.ok(viewModes.includes(choice.view), choice.view);
    }
    let layout = { panels: {}, views: {} };
    for (const choice of choices) layout = { ...layout, views: { ...layout.views, [choice.section]: choice.view } };
    assert.equal(sheetViewOf(sectionLayoutPair(layout)), mode, mode);
  }
  assert.deepEqual(sheetViewChoices('list'), [{ section: 'notebook-sheet-dense', view: 'list' }]);
  assert.deepEqual(sheetViewChoices('wide'), [{ section: 'notebook-sheet-dense', view: 'cards' }, { section: 'notebook-sheet-width', view: 'list' }]);
  assert.deepEqual(sheetViewChoices('columns'), [{ section: 'notebook-sheet-dense', view: 'cards' }, { section: 'notebook-sheet-width', view: 'cards' }]);
  assert.deepEqual(sheetViewChoices('other'), []);
});

test('S7c leaving Lista returns to the width chosen before it; an unknown stored pair is Dos columnas', () => {
  assert.equal(sheetViewOf({ dense: 'list', width: 'list' }), 'list');
  assert.equal(sheetViewOf({ dense: 'cards', width: 'list' }), 'wide');
  assert.equal(sheetViewOf({ dense: 'cards', width: 'cards' }), 'columns');
  assert.equal(sheetViewOf({ dense: 'nope', width: 'nope' }), 'columns');
});

test('S7c each view sets one class on the plot sheet', () => {
  assert.equal(sheetViewClass('columns'), 'bo-nb-page bo-nb-sheet-columns');
  assert.equal(sheetViewClass('wide'), 'bo-nb-page bo-nb-sheet-wide');
  assert.equal(sheetViewClass('list'), 'bo-nb-page bo-nb-sheet-list');
  assert.equal(sheetViewClass('other'), 'bo-nb-page bo-nb-sheet-columns');
});

// S7 c: the list rows

const refs = {
  firms: [{ id: 'f1', name: 'REF' }], labors: [{ id: 'l1', name: 'Pulverización' }], stages: [{ id: 's1', name: 'Barbecho' }],
  contractors: [{ id: 'c1', name: 'Juan' }], inputs: [{ id: 'i1', commercialName: 'Glifosato' }, { id: 'i2', commercialName: 'Atrazina' },
    { id: 'i3', commercialName: '2,4-D' }],
  campaigns: [{ id: 'k1', name: '2025/26' }], crops: [{ id: 'cr1', name: 'SOJA' }], labs: [{ id: 'lab1', name: 'Lab Sur' }],
};
const order = (id, number, issuedOn, status, lines = []) => ({
  id, number, issuedOn, status, firmId: 'f1', laborTypeId: 'l1', stageId: 's1', contractorId: 'c1',
  plots: [{ plotId: 'p1', workedAreaHectares: 10 }], lines,
});
const timeline = () => notebookTimeline({
  plotId: 'p1', refs,
  orders: [
    order('o1', 7, '2026-03-01', 'realizada', [
      { id: 'a', inputId: 'i1', dosePerHectare: 2, unit: 'l', total: 20 }, { id: 'b', inputId: 'i2', dosePerHectare: 1, unit: 'kg', total: 10 },
      { id: 'c', inputId: 'i3', dosePerHectare: 0.5, unit: 'l', total: 5 }]),
    order('o2', 9, '2026-05-10', 'emitida'),
    order('o3', 3, '2024-01-02', 'importada'),
  ],
  plotCrops: [{ id: 'pc1', campaignId: 'k1', cropId: 'cr1', position: 1, role: 'renta', variety: 'DM 46' }],
  soilAnalyses: [{ id: 'sa1', sampledOn: '2025-09-15', laboratoryId: 'lab1', samplingMethod: 'compuesta', results: [] }],
  rotations: [{ id: 'r1', season: '22-23', text: 'TRIGO/SOJA', years: { start: 2022, end: 2023 }, verified: false, source: '12' }],
});

test('S7c the list rows are every entry, newest first, typed, with Nº, labor, stage, contractor, area and one pill', () => {
  const rows = notebookListRows(timeline());
  // A crop sorts at the end of its harvest year (30 June 2026), above the orders of its campaign.
  assert.deepEqual(rows.map(row => `${row.type}:${row.id}`), ['crop:pc1', 'order:o2', 'order:o1', 'soil:sa1', 'order:o3', 'rotation:r1']);
  assert.deepEqual(rows.map(row => row.typeLabel), ['Cultivo', 'OT', 'OT', 'Análisis', 'OT', 'Rotación']);
  const [crop, pending, done, soil, imported, rotation] = rows;
  assert.equal(pending.date, '10/05/2026');
  assert.equal(pending.number, 'Nº 9');
  assert.equal(pending.numberTitle, 'REF Nº 9');
  assert.equal(pending.labor, 'Pulverización');
  assert.equal(pending.stage, 'Barbecho');
  assert.equal(pending.contractor, 'Juan');
  assert.equal(pending.area, '10 ha');
  assert.equal(pending.inputs, 'Sin insumos');
  assert.deepEqual(pending.pill, { label: 'Emitida', className: 'bo-status bo-status-emitida' });
  assert.equal(pending.printId, 'o2');
  assert.match(done.inputs, /^Glifosato .+ · Atrazina .+ \+1$/);
  assert.match(done.inputsTitle, /2,4-D/);
  assert.deepEqual(imported.pill, { label: 'Importada, sin verificar', className: 'bo-imported-badge' });
  assert.equal(crop.date, 'Campaña 2025/26');
  assert.equal(crop.labor, 'SOJA');
  assert.equal(crop.laborLabel, 'Cultivo');
  assert.equal(crop.number, '—');
  assert.equal(crop.pill, null);
  assert.equal(crop.printId, null);
  assert.equal(soil.date, '15/09/2025');
  assert.equal(soil.labor, 'Lab Sur');
  assert.equal(soil.laborLabel, 'Laboratorio');
  assert.equal(rotation.labor, 'TRIGO/SOJA');
  assert.deepEqual(rotation.pill, { label: 'Importado, sin verificar', className: 'bo-nb-unverified' });
  assert.equal(rotation.inputs, 'Texto de la planilla · fila 12');
  assert.equal(pending.laborLabel, 'Labor');
});

test('S7c the list sorts by date descending whatever the input order; entries without a date go last', () => {
  const entries = timeline();
  const shuffled = [entries[3], entries[5], entries[0], entries[4], entries[1], entries[2]];
  assert.deepEqual(notebookListRows(shuffled).map(row => row.id), notebookListRows(entries).map(row => row.id));
  const undated = { ...entries[0], id: 'x', when: '' };
  assert.equal(notebookListRows([undated, ...entries]).at(-1).id, 'x');
  assert.deepEqual(notebookListRows([]), []);
  const verified = notebookListRows([{ ...entries.find(entry => entry.type === 'rotation'), verified: true }]);
  assert.equal(verified[0].pill, null);
});

// S7 d, e: the note and the message

test('S7d Q26 notebook-filters is a registered question with its exact text, listed in docs/engineer-questions.md', () => {
  assert.match('notebook-filters', noteKeyPattern);
  assert.equal(engineerQuestions['notebook-filters'].id, 'Q26');
  assert.equal(questionText('notebook-filters'),
    '¿Hace falta filtrar el cuaderno por fecha y por campaña? ¿Está bien que el historial se ordene por fecha descendente (lo más reciente primero)?');
  const doc = read('../docs/engineer-questions.md');
  assert.match(doc, /- \[ \] Q26\. [\s\S]*`notebook-filters`/);
  assert.match(jsx, /<EngineerNote questionKey="notebook-filters"/);
});

test('S7e the informative message is exact and dismissed for the browser session only', () => {
  assert.equal(notebookNotice,
    'Esta herramienta, como tantas otras, se trabajará en detalle con ustedes hasta encontrar la forma que mejor se ajuste a la operación.');
  const storage = memoryStorage();
  assert.equal(readNoticeDismissed(storage), false);
  writeNoticeDismissed(storage);
  assert.equal(readNoticeDismissed(storage), true);
  assert.equal(storage.map.get(noticeStorageKey), 'dismissed');
  assert.equal(readNoticeDismissed(undefined), false);
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.equal(readNoticeDismissed(broken), false);
  assert.doesNotThrow(() => writeNoticeDismissed(broken));
  assert.match(jsx, /sessionStorage/);
  assert.match(jsx, /aria-label="Cerrar mensaje"/);
});

// S7 a-e: the screen and its styles

test('S7a the plot header is compact: no 70 px hero padding, a smaller name and tighter facts', () => {
  assert.doesNotMatch(css, /\.bo-nb-hero\{[^}]*padding:70px/);
  assert.doesNotMatch(css, /\.bo-nb-hero h2\{[^}]*clamp\(48px,7vw,105px\)/);
  assert.doesNotMatch(css, /\.bo-nb-facts>div\{padding:25px/);
  assert.match(css, /\.bo-nb-hero h2\{[^}]*font-size:clamp\(28px,3vw,44px\)/);
  assert.match(jsx, /className="bo-nb-hero-line"/);
});

test('S7b the explorer has a hide button, a rail with the plot code, and slides only without reduced motion', () => {
  for (const words of ['id="bo-nb-explorer-hide"', 'id="bo-nb-explorer-show"', 'className="bo-nb-rail"', 'bo-nb-rail-code',
    'useSectionLayout(notebookExplorerSection']) assert.ok(jsx.includes(words), words);
  assert.match(css, /\.bo-nb\.bo-nb-explorer-collapsed\{grid-template-columns:3\.5rem minmax\(0,1fr\)\}/);
  assert.match(css, /\.bo-nb-rail\{display:none/);
  assert.match(css, /@media\(prefers-reduced-motion:no-preference\) and \(min-width:950px\)\{[^@]*\.bo-nb\.bo-nb-motion\{transition:grid-template-columns/);
  // Phones keep the index flow: the rail and the hide button only show from 950 px.
  assert.match(css, /@media\(min-width:950px\)\{[\s\S]*\.bo-nb-explorer-collapsed \.bo-nb-rail\{display:flex/);
  assert.match(css, /\.bo-nb-explorer-hide\{display:none/);
});

test('S7c the sheet view switch and the three layouts are on screen and styled', () => {
  for (const words of ['label="Vista de la ficha"', 'id="bo-view-notebook-sheet"', 'id="bo-nb-list-table"', 'data-label=']) {
    assert.ok(jsx.includes(words), words);
  }
  assert.match(css, /container:nb-sheet\/inline-size/);
  assert.match(css, /\.bo-nb-sheet-wide \.bo-nb-orders-body\{[^}]*grid-template-columns:repeat\(auto-fit/);
  assert.match(css, /@container nb-sheet \(min-width:1000px\)\{[^@]*\.bo-nb-sheet-wide \.bo-nb-timeline\{[^}]*grid-template-columns:repeat\(2/);
  assert.match(css, /@container nb-sheet \(max-width:819px\)\{[^@]*\.bo-nb-table td::before\{content:attr\(data-label\)/);
  const controls = read('app/backoffice/layout-controls.jsx');
  assert.match(controls, /export function ViewToggle\(\{ id, view, onChange, label = 'Vista', options = viewOptions \}\)/);
  // Every other List/Cards switch keeps its icons: an option without its own `icon` uses the List and Cards ones.
  assert.match(controls, /const viewIcons = \{ list: 'view-list', cards: 'view-cards' \};/);
  assert.match(controls, /const iconOf = option => \('icon' in option \? option\.icon : viewIcons\[option\.value\]\);/);
  assert.match(jsx, /sheetViewOptions\.map\(option => \(\{ \.\.\.option, icon: null \}\)\)/);
});

test('S7d S7e the note sits behind a closed toggle at the top of the sheet; the message is a calm info banner', () => {
  assert.ok(jsx.includes('id="bo-nb-note-toggle"'));
  assert.match(jsx, /aria-expanded=\{note\.open\}/);
  assert.match(jsx, /const \[noteOpen, setNoteOpen\] = useState\(false\)/);
  assert.match(css, /\.bo-nb-info\{/);
  assert.ok(jsx.includes('id="bo-nb-info"'));
});

test('S7f the help of the notebook explains the explorer, the views, Q26 and the message (reviewed 2026-12-17)', () => {
  const help = read('../docs/help/cuaderno-de-campo.md');
  for (const words of ['reviewed: 2026-12-17', 'Ocultar explorador', 'Mostrar explorador', 'Vista de la ficha', 'Dos columnas', 'Ancho completo',
    '**Lista**', 'Q26', 'notebook-explorer', 'notebook-sheet-dense', 'notebook-sheet-width']) assert.ok(help.includes(words), words);
});
