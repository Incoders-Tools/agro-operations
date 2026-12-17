// odd/tasks/round-polish-delete-notebook.md, T3: deactivate, reactivate and delete from the forms (S8 web) and the paged
// Procedencia (S12 web), plus the notebook's own import records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorMessage } from '../app/backoffice/api.mjs';
import {
  confirmation, createSessionToggle, deactivatableEntities, deleteOnlyEntities, inactiveBadge, isInactive, lifecycleNotice, lifecycleRequest,
  pickable, pickerLabel, plotImportsPath, provenanceEntityTypes, provenancePageSize, provenanceQuery, recordActions, showInactiveLabel, visibleRows,
} from '../app/backoffice/lifecycle.mjs';
import { fieldMoveGroups, formFor, payloadFor } from '../app/backoffice/schema.mjs';
import { staffDetail } from '../app/backoffice/staff.mjs';
import { orderPagesIdle, orderPagesReducer, orderPagesView } from '../app/backoffice/work-orders.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');

// S8: which actions each form offers

test('S8 every master and catalog record can be deactivated and deleted; dependent records only deleted; orders neither', () => {
  assert.deepEqual([...deactivatableEntities].sort(), [
    'campaigns', 'clients', 'commercial-firms', 'contractors', 'crops', 'fields', 'inputs', 'labor-types', 'plots', 'provider-contacts', 'providers',
    'recipes', 'staff', 'stages',
  ]);
  assert.deepEqual([...deleteOnlyEntities].sort(), [
    'plot-campaign-areas', 'plot-crops', 'quote-comparisons', 'quotes', 'recipe-lines', 'seed-analyses', 'soil-analyses',
  ]);
  const active = { id: 'a', revision: 3, active: true };
  for (const entity of deactivatableEntities) {
    assert.deepEqual(recordActions(entity, active).map(item => item.action), ['deactivate', 'delete'], entity);
    assert.deepEqual(recordActions(entity, { ...active, active: false }).map(item => item.action), ['reactivate', 'delete'], entity);
  }
  for (const entity of deleteOnlyEntities) assert.deepEqual(recordActions(entity, { id: 'a', revision: 1 }).map(item => item.action), ['delete'], entity);
  assert.deepEqual(recordActions('work-orders', active), [], 'orders keep their cancel flow');
  assert.deepEqual(recordActions('provider-prices', active), []);
  assert.deepEqual(recordActions('clients', null), [], 'a new record has nothing to deactivate or delete');
  assert.deepEqual(recordActions('clients', active).map(item => item.label), ['Dar de baja', 'Eliminar']);
  assert.deepEqual(recordActions('clients', { ...active, active: false }).map(item => item.label), ['Reactivar', 'Eliminar']);
  assert.equal(recordActions('clients', active).find(item => item.action === 'delete').danger, true);
});

test('S8 each action asks first with its own words; reactivating says it is offered again', () => {
  assert.deepEqual(confirmation('delete', 'Campo Norte'), {
    title: '¿Eliminar Campo Norte?', text: 'Esta acción no se puede deshacer.', confirm: 'Eliminar', cancel: 'Cancelar', danger: true,
  });
  assert.deepEqual(confirmation('deactivate', 'Soja'), {
    title: '¿Dar de baja Soja?', text: 'Dejará de ofrecerse al cargar datos nuevos; su historia se conserva.', confirm: 'Dar de baja',
    cancel: 'Cancelar', danger: false,
  });
  assert.deepEqual(confirmation('reactivate', 'Soja'), {
    title: '¿Reactivar Soja?', text: 'Volverá a ofrecerse al cargar datos nuevos.', confirm: 'Reactivar', cancel: 'Cancelar', danger: false,
  });
});

test('S8 the requests: PUT .../active with the flag and revision, DELETE with the revision in the query', () => {
  const record = { id: 'r 1', revision: 7, active: true };
  assert.deepEqual(lifecycleRequest('labor-types', record, 'deactivate'),
    { path: 'labor-types/r%201/active', method: 'PUT', body: { active: false, revision: 7 } });
  assert.deepEqual(lifecycleRequest('labor-types', { ...record, active: false }, 'reactivate'),
    { path: 'labor-types/r%201/active', method: 'PUT', body: { active: true, revision: 7 } });
  assert.deepEqual(lifecycleRequest('quotes', record, 'delete'), { path: 'quotes/r%201?revision=7', method: 'DELETE', body: undefined });
});

test('S8 the status message after each action', () => {
  assert.equal(lifecycleNotice('delete', 'Campo Norte'), 'Se eliminó Campo Norte.');
  assert.equal(lifecycleNotice('deactivate', 'Soja'), 'Se dio de baja Soja.');
  assert.equal(lifecycleNotice('reactivate', 'Soja'), 'Se reactivó Soja.');
});

// S8: error mapping

test('S8 "In use" suggests deactivating; a client also names its commercial firms; a dependent record only says it is in use', () => {
  assert.equal(errorMessage(409, { error: 'In use' }, { path: 'crops/c1?revision=2' }),
    'No se puede eliminar porque está en uso. Puedes darlo de baja.');
  assert.equal(errorMessage(409, { error: 'In use' }, { path: 'clients/c1?revision=2' }),
    'No se puede eliminar porque está en uso. Puedes darlo de baja. Primero elimina sus firmas comerciales o dalo de baja.');
  assert.equal(errorMessage(409, { error: 'In use' }, { path: 'quote-comparisons/q1?revision=2' }), 'No se puede eliminar porque está en uso.');
  assert.equal(errorMessage(400, { error: 'Inactive reference' }, { path: 'work-orders' }), 'Elegiste un registro dado de baja. Reactívalo o elige otro.');
  assert.equal(errorMessage(409, { error: 'Comparison is not open' }, { path: 'quotes/q1?revision=1' }),
    'Esta comparación ya está decidida. Reábrela para cambiarla.');
  assert.equal(errorMessage(409, { error: 'Stale revision' }, { path: 'crops/c1/active' }), 'Otra persona modificó este registro. Actualiza antes de guardar.');
  assert.equal(errorMessage(400, { error: 'Revision is required' }), 'Actualiza la vista e intenta de nuevo.');
  assert.equal(errorMessage(400, { error: 'Invalid page' }), 'La página pedida no es válida. Actualiza la vista.');
});

// S8: inactive records in lists and pickers

test('S8 lists hide inactive records unless "Mostrar dados de baja" is on; the pill reads "De baja"', () => {
  const rows = [{ id: 'a', active: true }, { id: 'b', active: false }, { id: 'c' }];
  assert.deepEqual(visibleRows(rows, false).map(row => row.id), ['a', 'c'], 'a record without the flag counts as active');
  assert.deepEqual(visibleRows(rows, true).map(row => row.id), ['a', 'b', 'c']);
  assert.equal(isInactive(rows[1]), true);
  assert.equal(isInactive(rows[2]), false);
  assert.equal(inactiveBadge, 'De baja');
  assert.equal(showInactiveLabel, 'Mostrar dados de baja');
});

test('S8 pickers offer active records only, but keep the current reference of an edit, labelled "(de baja)"', () => {
  const rows = [{ id: 'a', name: 'A', active: true }, { id: 'b', name: 'B', active: false }, { id: 'c', name: 'C', active: false }];
  assert.deepEqual(pickable(rows).map(row => row.id), ['a']);
  assert.deepEqual(pickable(rows, 'b').map(row => row.id), ['a', 'b']);
  assert.deepEqual(pickable(rows, ['c', '', null]).map(row => row.id), ['a', 'c']);
  assert.equal(pickerLabel('B', rows[1]), 'B (de baja)');
  assert.equal(pickerLabel('A', rows[0]), 'A');
  const clients = [{ id: 'k1', name: 'Uno', active: true }];
  const fields = [{ id: 'f1', name: 'Norte', clientId: 'k1', active: false }, { id: 'f2', name: 'Sur', clientId: 'k1' }];
  assert.deepEqual(fieldMoveGroups(clients, fields), [
    { label: 'Uno', options: [{ value: 'f1', label: 'Norte (de baja)' }, { value: 'f2', label: 'Sur' }] },
  ]);
});

test('S8 "Mostrar dados de baja" lives only in the session, per list', () => {
  const store = new Map();
  const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  const toggle = createSessionToggle(storage);
  assert.equal(toggle.get('crops'), false);
  let calls = 0;
  const stop = toggle.subscribe(() => { calls += 1; });
  toggle.set('crops', true);
  assert.equal(toggle.get('crops'), true);
  assert.equal(toggle.get('inputs'), false, 'each list keeps its own');
  assert.equal(calls, 1);
  stop();
  assert.equal(createSessionToggle(storage).get('crops'), true, 'another screen of the same session reads it');
  assert.equal(createSessionToggle(null).get('crops'), false, 'without storage it starts off');
});

test('S8 staff: the form has no "Activo" box, but a save keeps the stored flag, and the row no longer repeats "Inactivo"', () => {
  const form = formFor('staff', { fullName: 'Ana', role: 'otro', active: false, revision: 2 });
  assert.equal(payloadFor('staff', form, { revision: 2 }).active, false);
  assert.match(read('app/backoffice/records.jsx'), /!field\.hidden/);
  assert.equal(staffDetail({ role: 'otro', active: false }), 'Otro');
  assert.doesNotMatch(read('app/backoffice/staff.jsx'), /bo-staff-filter-active/);
});

test('S8 the forms wire the actions: RecordForm, the generic editor and the analysis and quote forms', () => {
  const records = read('app/backoffice/records.jsx');
  assert.match(records, /<RecordActions /);
  assert.match(records, /showInactiveLabel/);
  for (const file of ['generic.jsx', 'soil-analyses.jsx', 'seed-analyses.jsx', 'quotes.jsx']) {
    assert.match(read(`app/backoffice/${file}`), /<RecordActions /, file);
  }
  for (const file of ['catalogs.jsx', 'clients.jsx', 'providers.jsx', 'staff.jsx']) assert.match(read(`app/backoffice/${file}`), /onLifecycle=/, file);
  const dialog = read('app/backoffice/record-actions.jsx');
  assert.match(dialog, /role="alertdialog"/);
  assert.match(dialog, /aria-modal="true"/);
  assert.match(dialog, /Escape/);
  assert.match(dialog, /Más acciones/);
});

// S12: Procedencia

test('S12 the provenance page request: limit 100, offset, a trimmed search and an optional entity type', () => {
  assert.equal(provenancePageSize, 100);
  assert.equal(provenanceQuery({ offset: 0 }), 'import-records?limit=100&offset=0');
  assert.equal(provenanceQuery({ q: '  hoja 3 ', entityType: 'plot', offset: 200 }), 'import-records?limit=100&offset=200&q=hoja+3&entityType=plot');
  assert.equal(provenanceQuery({ q: '   ', entityType: '', offset: 100 }), 'import-records?limit=100&offset=100');
  assert.deepEqual(provenanceEntityTypes.map(type => type.value), ['client', 'field', 'plot', 'contractor', 'input', 'work_order']);
  assert.deepEqual(provenanceEntityTypes.map(type => type.label), ['Cliente', 'Campo', 'Lote', 'Contratista', 'Insumo', 'Orden de trabajo']);
});

test('S12 the pages read like the OT list: "Mostrando N de T" and "Cargar más" while more remain', () => {
  let state = orderPagesReducer(orderPagesIdle, { type: 'load' });
  state = orderPagesReducer(state, { type: 'page', rows: Array.from({ length: 100 }, (_, n) => ({ id: `r${n}` })), total: 6670, offset: 0 });
  assert.equal(orderPagesView(state).label, 'Mostrando 100 de 6670');
  assert.equal(orderPagesView(state).hasMore, true);
  assert.equal(orderPagesView(state).nextOffset, 100);
  const failed = orderPagesReducer(orderPagesReducer(state, { type: 'more' }), { type: 'failed' });
  assert.equal(failed.more, false, 'a failed page never leaves the loader spinning');
});

test('S12 Procedencia is its own full-width section with search, entity filter and paging', () => {
  const source = read('app/backoffice/provenance.jsx');
  assert.match(source, /provenanceQuery/);
  assert.match(source, /Cargar más/);
  assert.match(source, /setTimeout\(.+, 300\);/);
  assert.match(source, /bo-provenance/);
  assert.match(read('app/backoffice/workspace.jsx'), /ProvenanceSection/);
  assert.doesNotMatch(read('app/backoffice/generic.jsx'), /'import-records'/);
});

test('S12 Procedencia uses the whole main area with the compact header of the CRUD screens', () => {
  const style = read('app/backoffice/style.css');
  assert.match(style, /@media\(min-width:951px\)\{\.bo-main:is\(:has\(>\.bo-provenance\),:has\(\.bo-wo-list\)\)\{padding:16px 24px 20px\}\}/);
  // The same compact header rules (no kicker, 30 px title, two-line description) as the list-and-form sections.
  const compact = '.bo-main:is(:has(>.bo-busy-zone>.bo-columns),:has(>.bo-provenance),:has(.bo-wo-list))>header';
  for (const rule of ['{padding-bottom:10px;margin-bottom:12px;align-items:center}', ' .bo-kicker{display:none}', ' h1{font-size:30px}', ' p:last-child{margin-top:4px;font-size:13px']) {
    assert.ok(style.includes(compact + rule), rule);
  }
});

// Notebook import records

test('the notebook reads only the open plot\'s import records', () => {
  assert.equal(plotImportsPath('p 1'), 'import-records?entityType=plot&entityId=p%201');
  const notebook = read('app/backoffice/field-notebook.jsx');
  assert.match(notebook, /plotImportsPath\(plotId\)/);
  assert.doesNotMatch(notebook, /api\('import-records'\)/);
});
