import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage } from '../app/backoffice/api.mjs';
import { formFor, payloadFor } from '../app/backoffice/schema.mjs';
import {
  clientFirms, cropLabel, displayDate, documentTitle, doseRange, emptyOrder, exceedsPlot, fieldNames, lineTotal, orderFromRecord, orderLabel,
  formatAmount, orderPayload, orderQuery, plotCropPrefill, plotGroups, productLabel, todayIso, workedTotal,
  applyLotPrefill, campaignArea, latestCampaignCrop, lotOptions, withLot, withoutLot,
} from '../app/backoffice/work-orders.mjs';
import { plotSearchIndex } from '../app/backoffice/plot-search.mjs';

const generic = 'Revisa los datos e intenta de nuevo.';

const form = {
  ...emptyOrder('2026-11-23'),
  clientId: 'cl1', firmId: 'f1', laborTypeId: 'l1', stageId: '', contractorId: 'c1', campaignId: '', cropId: 'cr1',
  variety: '  Variedad ficticia 2 ', observations: ' ', responsibleEngineer: ' Ing. Demo ',
  plots: [{ plotId: 'p1', worked: '10.5' }, { plotId: 'p2', worked: '4' }],
  lines: [{ key: 1, inputId: 'i1', dose: '1.25', term: 'gli' }, { key: 2, inputId: '', dose: '', term: '' }],
};

test('an empty order starts today with no plots and one blank input line', () => {
  const order = emptyOrder('2026-11-23');
  assert.equal(order.issuedOn, '2026-11-23');
  assert.deepEqual(order.plots, []);
  assert.equal(order.lines.length, 1);
  assert.equal(order.lines[0].inputId, '');
  assert.equal(order.firmId, '');
  assert.equal(order.clientId, '');
  assert.equal('fieldId' in order, false);
  assert.equal(todayIso(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
});

test('create payload carries the firm, never a field or the client, trims text, nulls empty optionals and skips blank lines', () => {
  assert.deepEqual(orderPayload(form), {
    firmId: 'f1', issuedOn: '2026-11-23', laborTypeId: 'l1', stageId: null, contractorId: 'c1',
    campaignId: null, cropId: 'cr1', variety: 'Variedad ficticia 2', observations: null, responsibleStaffId: null, responsibleEngineer: 'Ing. Demo',
    plots: [{ plotId: 'p1', workedAreaHectares: 10.5 }, { plotId: 'p2', workedAreaHectares: 4 }],
    lines: [{ inputId: 'i1', dosePerHectare: 1.25 }],
  });
});

test('update payload sends the revision and never the firm or number', () => {
  const payload = orderPayload({ ...form, issuedOn: '' }, { revision: 3 });
  assert.equal(payload.revision, 3);
  assert.equal('firmId' in payload, false);
  assert.equal('number' in payload, false);
  assert.equal('fieldId' in payload, false);
  assert.equal('clientId' in payload, false);
  assert.equal(payload.issuedOn, null);
});

test('form state from a stored order keeps plots, worked areas and lines in order', () => {
  const record = {
    id: 'w1', firmId: 'f1', number: 12, issuedOn: '2026-10-01', laborTypeId: 'l1', stageId: null, contractorId: 'c1',
    campaignId: 'k1', cropId: null, variety: null, observations: 'Obs', responsibleEngineer: null, status: 'emitida', revision: 2,
    plots: [{ plotId: 'p1', fieldId: 'fd1', areaHectares: 10, workedAreaHectares: 9.5, workedAreaExceedsPlot: false }],
    lines: [{ id: 'x', position: 1, inputId: 'i1', dosePerHectare: 0.8, unit: 'l', total: 7.6, doseOutOfRange: false }],
  };
  const state = orderFromRecord(record);
  assert.equal(state.firmId, 'f1');
  assert.equal('fieldId' in state, false);
  assert.equal(state.stageId, '');
  assert.equal(state.campaignId, 'k1');
  assert.equal(state.observations, 'Obs');
  assert.deepEqual(state.plots, [{ plotId: 'p1', worked: '9.5' }]);
  assert.equal(state.lines.length, 1);
  assert.equal(state.lines[0].inputId, 'i1');
  assert.equal(state.lines[0].dose, '0.8');
});

test('worked total sums the ha a trabajar exactly and ignores blank or invalid entries', () => {
  assert.equal(workedTotal([{ worked: '0.1' }, { worked: '0.2' }]), '0.3');
  assert.equal(workedTotal([{ worked: '10.5' }, { worked: '' }, { worked: 'x' }, { worked: '4' }]), '14.5');
  assert.equal(workedTotal([]), '0');
});

test('line total is dose times total worked area rounded half away from zero to 4 decimals', () => {
  assert.equal(lineTotal('1.25', '14.5'), '18.125');
  assert.equal(lineTotal('0.3333', '0.5'), '0.1667'); // 0.16665 rounds up
  assert.equal(lineTotal('0.1', '0.3'), '0.03');
  assert.equal(lineTotal('2', '10'), '20');
  assert.equal(lineTotal('0.00005', '1'), null); // more than 4 decimals is not a valid dose
  assert.equal(lineTotal('', '10'), null);
  assert.equal(lineTotal('1', '0'), null);
  assert.equal(lineTotal('-1', '10'), null);
});

test('dose range check warns below the minimum or above the maximum, never changes the dose', () => {
  const input = { doseMin: 0.5, doseMax: 2 };
  assert.equal(doseRange('0.4', input), 'below');
  assert.equal(doseRange('0.5', input), null);
  assert.equal(doseRange('2', input), null);
  assert.equal(doseRange('2.01', input), 'above');
  assert.equal(doseRange('5', { doseMin: null, doseMax: null }), null);
  assert.equal(doseRange('0.1', { doseMin: 1, doseMax: null }), 'below');
  assert.equal(doseRange('', input), null);
  assert.equal(doseRange('1', undefined), null);
});

test('crop prefill takes position 1 of the chosen campaign', () => {
  const crops = [
    { campaignId: 'k1', position: 2, cropId: 'r2', variety: 'B' },
    { campaignId: 'k1', position: 1, cropId: 'r1', variety: null },
    { campaignId: 'k2', position: 1, cropId: 'r3', variety: 'C' },
  ];
  assert.deepEqual(plotCropPrefill(crops, 'k1'), { cropId: 'r1', variety: '' });
  assert.deepEqual(plotCropPrefill(crops, 'k2'), { cropId: 'r3', variety: 'C' });
  assert.equal(plotCropPrefill(crops, 'k9'), null);
  assert.equal(plotCropPrefill(crops, ''), null);
});

test('order label shows the firm name and the server number', () => {
  assert.equal(orderLabel({ name: 'Firma Demo' }, 17), 'Firma Demo Nº 17');
  assert.equal(orderLabel(undefined, 3), 'Nº 3');
  assert.equal(displayDate('2026-11-03'), '03/11/2026');
});

test('worked area beyond the plot area is flagged, equal is not', () => {
  assert.equal(exceedsPlot('10.0001', 10), true);
  assert.equal(exceedsPlot('10', 10), false);
  assert.equal(exceedsPlot('', 10), false);
});

test('work order API messages map to Spanish', () => {
  assert.equal(errorMessage(409, { error: 'Work order is not editable' }), 'Esta orden ya no se puede editar.');
  assert.equal(errorMessage(400, { error: 'At least one plot is required' }), 'Selecciona al menos un lote.');
  assert.equal(errorMessage(400, { error: 'Each plot can appear only once' }), 'Cada lote puede aparecer una sola vez.');
  assert.equal(errorMessage(400, { error: 'Worked area must be positive and fit numeric(12,4)' }),
    'Las ha a trabajar deben ser mayores que cero y tener hasta 4 decimales.');
  assert.equal(errorMessage(400, { error: 'Dose must be positive and fit numeric(12,4)' }), 'La dosis debe ser mayor que cero y tener hasta 4 decimales.');
  assert.equal(errorMessage(400, { error: 'Line total must be positive and fit numeric(14,4)' }),
    'El total de cada insumo debe ser mayor que cero y tener hasta 4 decimales.');
  assert.equal(errorMessage(400, { error: 'Reason is required' }), 'Indica el motivo de la cancelación.');
  assert.equal(errorMessage(400, { error: 'Issued on is required' }), 'La fecha es obligatoria.');
  assert.equal(errorMessage(400, { error: "Every plot must belong to the firm's client" }), 'Todos los lotes deben ser de campos del cliente de la firma.');
  assert.equal(errorMessage(400, { error: 'Status must be one of: emitida, realizada, cancelada' }), 'Elige un estado válido.');
  assert.equal(errorMessage(400, { error: 'Next number must be greater than 41' }), 'El próximo número debe ser mayor que 41.');
  assert.equal(errorMessage(400, { error: 'Next number must be greater than x' }), generic);
  assert.equal(errorMessage(400, { error: 'Work order is not editable' }), generic);
});

test('firm next work order number is sent only on edit, empty keeps the stored one', () => {
  const firm = { name: ' Firma ', taxId: '', nextWorkOrderNumber: '42' };
  assert.deepEqual(payloadFor('commercial-firms', firm, { parent: { clientId: 'c1' } }), { clientId: 'c1', name: 'Firma', taxId: null });
  assert.deepEqual(payloadFor('commercial-firms', firm, { revision: 3 }), { name: 'Firma', taxId: null, nextWorkOrderNumber: 42, revision: 3 });
  assert.deepEqual(payloadFor('commercial-firms', { ...firm, nextWorkOrderNumber: ' ' }, { revision: 3 }),
    { name: 'Firma', taxId: null, nextWorkOrderNumber: null, revision: 3 });
  assert.equal(formFor('commercial-firms', { name: 'F', taxId: null, nextWorkOrderNumber: 7, revision: 1 }).nextWorkOrderNumber, '7');
});

const fields = [
  { id: 'fb', clientId: 'cl1', name: 'San Benito' },
  { id: 'fa', clientId: 'cl1', name: 'El Álamo' },
  { id: 'fc', clientId: 'cl1', name: 'Vacío' },
];
const plots = [
  { id: 'p3', fieldId: 'fb', code: 'SB-02', name: 'Bajo', areaHectares: 20 },
  { id: 'p1', fieldId: 'fa', code: 'EA-01', name: 'Norte', areaHectares: 40 },
  { id: 'p2', fieldId: 'fa', code: null, name: 'Sur', areaHectares: 35.5 },
  { id: 'p4', fieldId: 'fb', code: 'SB-01', name: 'Loma', areaHectares: 12 },
];
const shape = groups => groups.map(group => [group.field.id, group.plots.map(plot => plot.id)]);

test('plots are grouped by field in field name order, with every field of the client', () => {
  assert.deepEqual(shape(plotGroups(fields, plots, '')), [['fa', ['p1', 'p2']], ['fb', ['p4', 'p3']], ['fc', []]]);
});

test('the plot filter matches field name or plot name or code, ignoring case and accents', () => {
  assert.deepEqual(shape(plotGroups(fields, plots, 'alamo')), [['fa', ['p1', 'p2']]]);
  assert.deepEqual(shape(plotGroups(fields, plots, 'sb-01')), [['fb', ['p4']]]);
  assert.deepEqual(shape(plotGroups(fields, plots, 'SUR')), [['fa', ['p2']]]);
  assert.deepEqual(plotGroups(fields, plots, 'nada'), []);
  assert.equal(plotGroups(fields, plots, '   ').length, 3);
});

test('the total worked area adds plots of different fields', () => {
  const chosen = [{ plotId: 'p1', worked: '40' }, { plotId: 'p3', worked: '19.75' }, { plotId: 'p4', worked: '0.25' }];
  assert.equal(workedTotal(chosen), '60');
  assert.equal(lineTotal('1.5', workedTotal(chosen)), '90');
});

test('a client offers only its firms and preselects the only one', () => {
  const firms = [{ id: 'f1', clientId: 'cl1' }, { id: 'f2', clientId: 'cl2' }, { id: 'f3', clientId: 'cl2' }];
  assert.deepEqual(clientFirms(firms, 'cl1'), { firms: [firms[0]], preselected: 'f1' });
  assert.deepEqual(clientFirms(firms, 'cl2'), { firms: [firms[1], firms[2]], preselected: '' });
  assert.deepEqual(clientFirms(firms, 'cl9'), { firms: [], preselected: '' });
  assert.deepEqual(clientFirms(firms, ''), { firms: [], preselected: '' });
});

test('the list query sends the search with the firm and status filters', () => {
  assert.equal(orderQuery({ firmId: '', status: '', q: '' }), 'work-orders');
  assert.equal(orderQuery({ firmId: 'f1', status: 'emitida', q: '' }), 'work-orders?firmId=f1&status=emitida');
  assert.equal(orderQuery({ firmId: '', status: '', q: '  lote norte ' }), 'work-orders?q=lote+norte');
  assert.equal(orderQuery({ firmId: 'f1', status: '', q: '12' }), 'work-orders?firmId=f1&q=12');
  assert.equal(orderQuery({ firmId: '', status: '', q: 'a&b' }), 'work-orders?q=a%26b');
});

test('list rows name the fields of the order from its field ids', () => {
  assert.equal(fieldNames(fields, ['fa', 'fb']), 'El Álamo, San Benito');
  assert.equal(fieldNames(fields, ['fa', 'gone']), 'El Álamo, Sin referencia');
  assert.equal(fieldNames(fields, []), 'Sin campos');
  assert.equal(fieldNames(fields, undefined), 'Sin campos');
});

test('the print title is the document file name, so Guardar como PDF proposes it', () => {
  assert.equal(documentTitle({ fileName: 'FIRMA DEMO_ORDEN_12_EL ALAMO_(Norte)_PULV-TE_3-nov', number: 12 }),
    'FIRMA DEMO_ORDEN_12_EL ALAMO_(Norte)_PULV-TE_3-nov');
  assert.equal(documentTitle({ fileName: '  ', number: 12 }), 'ORDEN_12');
  assert.equal(documentTitle(null), 'Orden de trabajo');
});

test('print labels join crop and variety, and product, formulation and mix order', () => {
  assert.equal(cropLabel({ cropName: 'Soja', variety: 'Variedad ficticia' }), 'Soja · Variedad ficticia');
  assert.equal(cropLabel({ cropName: 'Soja', variety: null }), 'Soja');
  assert.equal(cropLabel({ cropName: null, variety: null }), 'Sin indicar');
  assert.equal(productLabel({ inputName: 'Producto Uno', formulation: 'SC', mixOrder: 2 }), 'Producto Uno SC · orden de mezcla 2');
  assert.equal(productLabel({ inputName: 'Producto Dos', formulation: null, mixOrder: null }), 'Producto Dos');
  assert.equal(productLabel({ inputName: 'Producto Tres 20% (7 SL)', formulation: 'SL', mixOrder: 7 }), 'Producto Tres 20% (7 SL)');
});

test('print amounts use the Argentine decimal comma like the issued orders', () => {
  assert.equal(formatAmount(0.3), '0,3');
  assert.equal(formatAmount(2), '2');
  assert.equal(formatAmount(1234.5), '1.234,5');
  assert.equal(formatAmount(11.4375), '11,4375');
  assert.equal(formatAmount(null), '');
});

// odd/tasks/ot-lot-first.md: the sheet starts from the lot.
const lotRefs = {
  clients: [{ id: 'c1', name: 'Estancia Norte' }, { id: 'c2', name: 'Agro Sur' }],
  fields: [{ id: 'f1', clientId: 'c1', name: 'La Loma' }, { id: 'f2', clientId: 'c2', name: 'El Bajo' }],
  plots: [
    { id: 'p1', fieldId: 'f1', code: 'L1', name: 'Uno', areaHectares: 40 },
    { id: 'p2', fieldId: 'f1', code: 'L2', name: 'Dos', areaHectares: 25.5, active: false },
    { id: 'p3', fieldId: 'f2', code: 'B7', name: 'Siete', areaHectares: 1234.5 },
    { id: 'p4', fieldId: 'missing', code: 'X', name: 'Huérfano', areaHectares: 1 },
  ],
};
const lotIndex = plotSearchIndex(lotRefs);
const entryOf = id => lotIndex.find(entry => entry.plot.id === id);

test('ot-lot-first S1 the lot search offers every active lot with its field, client and area', () => {
  assert.deepEqual(lotOptions(lotIndex), [
    { value: 'p3', label: 'B7 · Siete', detail: 'El Bajo · Agro Sur · 1.234,5 ha' },
    { value: 'p1', label: 'L1 · Uno', detail: 'La Loma · Estancia Norte · 40 ha' },
  ]);
});

test('ot-lot-first S3 after the first lot only the lots of its client are offered, never the chosen ones', () => {
  assert.deepEqual(lotOptions(lotIndex, { clientId: 'c1' }).map(option => option.value), ['p1']);
  assert.deepEqual(lotOptions(lotIndex, { clientId: 'c1', chosen: ['p1'] }), []);
  // An edited order keeps its inactive lot, marked "(de baja)".
  assert.deepEqual(lotOptions(lotIndex, { clientId: 'c1', keep: ['p2'] }).map(option => option.label), ['L1 · Uno', 'L2 · Dos (de baja)']);
});

test('ot-lot-first S1 S3 the first lot sets the client and its only firm; later lots keep them', () => {
  const firms = [{ id: 'm1', clientId: 'c1' }, { id: 'm2', clientId: 'c2' }, { id: 'm3', clientId: 'c2' }];
  const first = withLot(emptyOrder('2026-12-25'), entryOf('p1'), { firms, worked: '40' });
  assert.equal(first.clientId, 'c1');
  assert.equal(first.firmId, 'm1');
  assert.deepEqual(first.plots, [{ plotId: 'p1', worked: '40' }]);
  // A client with several firms leaves the firm to the user.
  assert.equal(withLot(emptyOrder('2026-12-25'), entryOf('p3'), { firms, worked: '1' }).firmId, '');
  const again = withLot({ ...first, firmId: 'm1' }, entryOf('p2'), { firms, worked: '25.5' });
  assert.deepEqual(again.plots.map(row => row.plotId), ['p1', 'p2']);
  assert.equal(again.firmId, 'm1');
  assert.equal(withLot(again, entryOf('p1'), { firms, worked: '9' }), again, 'a chosen lot is not added twice');
  // In edit mode the client and firm come from the stored order and never change.
  const edited = withLot({ ...emptyOrder('2026-12-25'), firmId: 'm2' }, entryOf('p3'), { firms, worked: '5', fixedClient: true });
  assert.equal(edited.clientId, '');
  assert.equal(edited.firmId, 'm2');
});

test('ot-lot-first S3 removing every lot frees the search, except in edit mode', () => {
  const form = { ...emptyOrder('2026-12-25'), clientId: 'c1', firmId: 'm1', plots: [{ plotId: 'p1', worked: '40' }, { plotId: 'p2', worked: '1' }] };
  const one = withoutLot(form, 'p2');
  assert.deepEqual([one.clientId, one.firmId, one.plots.length], ['c1', 'm1', 1]);
  const none = withoutLot(one, 'p1');
  assert.deepEqual([none.clientId, none.firmId, none.plots], ['', '', []]);
  const kept = withoutLot({ ...one, clientId: '' }, 'p1', { fixedClient: true });
  assert.deepEqual([kept.firmId, kept.plots], ['m1', []]);
});

test('ot-lot-first S4 the latest campaign with a crop record gives the campaign, its first crop and its variety', () => {
  const campaigns = [{ id: 'k23', name: '2023-24' }, { id: 'k25', name: '2025-26' }, { id: 'k24', name: '2024-25' }];
  const rows = [
    { plotId: 'p1', campaignId: 'k24', cropId: 'soja', position: 1, variety: 'DM 46' },
    { plotId: 'p1', campaignId: 'k25', cropId: 'trigo', position: 2, variety: null },
    { plotId: 'p1', campaignId: 'k25', cropId: 'maiz', position: 1, variety: 'DK 72' },
    { plotId: 'p1', campaignId: 'gone', cropId: 'sorgo', position: 1, variety: '' },
  ];
  assert.deepEqual(latestCampaignCrop(rows, campaigns), { campaignId: 'k25', cropId: 'maiz', variety: 'DK 72' });
  assert.deepEqual(latestCampaignCrop(rows.slice(1, 2), campaigns), { campaignId: 'k25', cropId: 'trigo', variety: '' });
  assert.equal(latestCampaignCrop([], campaigns), null);
  assert.equal(latestCampaignCrop(rows.slice(3), campaigns), null, 'a campaign the picker does not offer is skipped');
});

test('ot-lot-first S4 the ha a trabajar are the campaign area when recorded, else the plot area', () => {
  const areas = [{ plotId: 'p1', campaignId: 'k25', areaHectares: 38.25 }, { plotId: 'p3', campaignId: 'k25', areaHectares: 1 }];
  const plot = lotRefs.plots[0];
  assert.equal(campaignArea(areas, plot, 'k25'), '38.25');
  assert.equal(campaignArea(areas, plot, 'k24'), '40');
  assert.equal(campaignArea(areas, plot, ''), '40');
  assert.equal(campaignArea([], plot, 'k25'), '40');
});

test('ot-lot-first S4 a campaign name without a season year never counts as the latest one', () => {
  const campaigns = [{ id: 'test', name: 'Testing Campaña 23/11' }, { id: 'k26', name: '2026-27' }, { id: 'k9', name: '2009/10' }];
  const rows = [
    { plotId: 'p1', campaignId: 'test', cropId: 'a', position: 1, variety: '' },
    { plotId: 'p1', campaignId: 'k9', cropId: 'b', position: 1, variety: '' },
    { plotId: 'p1', campaignId: 'k26', cropId: 'c', position: 1, variety: '' },
  ];
  assert.equal(latestCampaignCrop(rows, campaigns).campaignId, 'k26');
  assert.equal(latestCampaignCrop(rows.slice(0, 2), campaigns).campaignId, 'k9');
  assert.equal(latestCampaignCrop(rows.slice(0, 1), campaigns).campaignId, 'test');
});

test('ot-lot-first S1 S3 a new order never offers lots of an inactive client or field; an edited order keeps its own', () => {
  const index = plotSearchIndex({
    clients: [{ id: 'c1', name: 'Activo' }, { id: 'c2', name: 'De baja', active: false }],
    fields: [{ id: 'f1', clientId: 'c1', name: 'Uno' }, { id: 'f2', clientId: 'c1', name: 'Viejo', active: false }, { id: 'f3', clientId: 'c2', name: 'Otro' }],
    plots: [{ id: 'p1', fieldId: 'f1', code: 'A', name: 'a', areaHectares: 1 }, { id: 'p2', fieldId: 'f2', code: 'B', name: 'b', areaHectares: 1 },
      { id: 'p3', fieldId: 'f3', code: 'C', name: 'c', areaHectares: 1 }],
  });
  assert.deepEqual(lotOptions(index).map(option => option.value), ['p1']);
  assert.deepEqual(lotOptions(index, { keep: ['p2'] }).map(option => option.value).sort(), ['p1', 'p2']);
});

test('ot-lot-first S4 the ranking takes the year from any part of the name and positions given as text', () => {
  const campaigns = [{ id: 'a', name: '2024-25' }, { id: 'c', name: 'Campaña 2009/10' }, { id: 'd', name: 'Prueba' }];
  const row = (campaignId, cropId, position) => ({ campaignId, cropId, position, variety: null });
  assert.equal(latestCampaignCrop([row('c', 'x', 1), row('a', 'y', 1)], campaigns).campaignId, 'a');
  assert.equal(latestCampaignCrop([row('d', 'x', 1), row('c', 'y', 1)], campaigns).campaignId, 'c');
  assert.deepEqual(latestCampaignCrop([row('a', 'second', '2'), row('a', 'first', '1')], campaigns), { campaignId: 'a', cropId: 'first', variety: '' });
});

test('ot-lot-first S4 a lot without an area starts with empty ha and its option shows no area', () => {
  assert.equal(campaignArea([], { id: 'p', areaHectares: null }, ''), '');
  const index = plotSearchIndex({ clients: [{ id: 'c', name: 'C' }], fields: [{ id: 'f', clientId: 'c', name: 'F' }],
    plots: [{ id: 'p', fieldId: 'f', code: 'X', name: 'x', areaHectares: null }] });
  assert.equal(lotOptions(index)[0].detail, 'F · C');
});

test('ot-lot-first S3 an edited order of an inactive client offers only its own lots, marked "(de baja)"', () => {
  const index = plotSearchIndex({ clients: [{ id: 'c', name: 'C', active: false }], fields: [{ id: 'f', clientId: 'c', name: 'F' }],
    plots: [{ id: 'p', fieldId: 'f', code: 'A', name: 'a', areaHectares: 1 }, { id: 'q', fieldId: 'f', code: 'B', name: 'b', areaHectares: 1 }] });
  assert.deepEqual(lotOptions(index, { clientId: 'c', keep: ['p'] }).map(o => [o.value, o.label]), [['p', 'A · a (de baja)']]);
  assert.deepEqual(lotOptions(index, { clientId: 'c', keep: ['p'], chosen: ['p'] }), []);
});

test('ot-lot-first S1 a zero-area lot still shows 0 ha', () => {
  const index = plotSearchIndex({ clients: [{ id: 'c', name: 'C' }], fields: [{ id: 'f', clientId: 'c', name: 'F' }],
    plots: [{ id: 'p', fieldId: 'f', code: 'X', name: 'x', areaHectares: 0 }] });
  assert.equal(lotOptions(index)[0].detail, 'F · C · 0 ha');
});

test('ot-lot-first S4 the late prefill fills an untouched sheet and never overwrites what the user changed meanwhile', () => {
  const plot = { id: 'p1', areaHectares: 40 };
  const areas = [{ plotId: 'p1', campaignId: 'k25', areaHectares: 38.25 }];
  const crop = { campaignId: 'k25', cropId: 'maiz', variety: 'DK 72' };
  const picked = { ...emptyOrder('2026-12-25'), clientId: 'c1', plots: [{ plotId: 'p1', worked: '40' }] };
  const before = { campaignId: '', cropId: '', variety: '' };
  const filled = applyLotPrefill(picked, { plot, before, crop, areas });
  assert.deepEqual([filled.campaignId, filled.cropId, filled.variety, filled.plots[0].worked], ['k25', 'maiz', 'DK 72', '38.25']);
  // Typed ha are kept.
  assert.equal(applyLotPrefill({ ...picked, plots: [{ plotId: 'p1', worked: '12' }] }, { plot, before, crop, areas }).plots[0].worked, '12');
  // A campaign, crop or variety changed before the answer, another lot, or a second lot: nothing changes.
  for (const changed of [{ campaignId: 'k24' }, { cropId: 'soja' }, { variety: 'propia' }, { plots: [{ plotId: 'p2', worked: '1' }] },
    { plots: [{ plotId: 'p1', worked: '40' }, { plotId: 'p2', worked: '1' }] }]) {
    const current = { ...picked, ...changed };
    assert.equal(applyLotPrefill(current, { plot, before, crop, areas }), current, JSON.stringify(changed));
  }
  assert.equal(applyLotPrefill(picked, { plot, before, crop: null, areas }), picked);
});
