// odd/tasks/soil-section-provider-email.md: the Análisis de suelo section (S1), the business document as the company's
// reference (S2), select widths and the provider form order (S3) and the shared email rule (S4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorMessage } from '../app/backoffice/api.mjs';
import {
  filterSoilRows, soilFilterOptions, soilFiltersAfter, soilPlotOptions, soilRows,
} from '../app/backoffice/analyses.mjs';
import { helpKeyFor } from '../app/backoffice/help.mjs';
import { parseFrontMatter } from '../app/backoffice/markdown.mjs';
import { groupOf, navigationGroups, sectionTitle } from '../app/backoffice/navigation.mjs';
import { entities, fieldWidth } from '../app/backoffice/schema.mjs';
import { emailMessage, fieldError, isEmail } from '../app/backoffice/validation.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');

// S4: email

const valid = ['admin@empresa.com.ar', 'a.b+c@sub.dominio.com', 'ana@example.test', '  nombre@empresa.com  '];
const invalid = ['a@b', 'a@b.', 'a b@c.com', 'a@@b.com', '@b.com', 'a@.com', 'a@b.c', 'a@b.c0m', 'a@b@c.com', 'nombre@empresa .com'];

test('S4 an email needs a local part, one @ and a domain with a dot and a top-level part of two or more letters', () => {
  for (const value of valid) assert.equal(isEmail(value), true, value);
  for (const value of invalid) assert.equal(isEmail(value), false, value);
});

test('S4 every email field shows the same message for a malformed address and none for a valid one', () => {
  assert.equal(emailMessage, 'Escribe un email válido, por ejemplo nombre@empresa.com.ar.');
  for (const value of invalid) assert.equal(fieldError({ label: 'Email', kind: 'email' }, { value }), emailMessage, value);
  for (const value of valid) assert.equal(fieldError({ label: 'Email', kind: 'email' }, { value }), null, value);
  assert.equal(fieldError({ label: 'Email', kind: 'email', required: true }, { value: '' }), 'Indica el email.');
  assert.equal(fieldError({ label: 'Email', kind: 'email' }, { value: '' }), null);
});

test('S4 the API answer "Invalid email" reads as the field message', () => {
  assert.equal(errorMessage(400, { error: 'Invalid email' }), emailMessage);
  assert.equal(errorMessage(400, { error: 'Invalid email' }, { path: 'accounts' }), emailMessage);
});

test('S4 every email input of the backoffice is type="email", so the form validation applies the rule', () => {
  assert.equal(entities.clients.fields.find(field => field.key === 'email').type, 'email');
  for (const entity of ['contractors', 'providers', 'provider-contacts', 'staff']) {
    assert.equal(entities[entity].fields.find(field => field.key === 'email').type, 'email', entity);
  }
  assert.match(read('app/backoffice/users.jsx'), /id="bo-account-email" type="email"/);
  assert.match(read('app/backoffice/workspace.jsx'), /id="bo-email" type="email"/);
});

// S1: the soil analyses section

const refs = {
  clients: [{ id: 'c1', name: 'Cliente Ejemplo' }, { id: 'c2', name: 'Agro Este' }],
  fields: [{ id: 'f1', clientId: 'c1', name: 'Campo Norte' }, { id: 'f2', clientId: 'c1', name: 'Campo Sur' }, { id: 'f3', clientId: 'c2', name: 'La Loma' }],
  plots: [
    { id: 'p1', fieldId: 'f1', code: 'CE-N-1', name: 'Lote 1' }, { id: 'p2', fieldId: 'f2', code: null, name: 'Bajo' },
    { id: 'p3', fieldId: 'f3', code: 'AE-L-2', name: 'Lote 2' },
  ],
  campaigns: [{ id: 'k1', name: '2025-26' }, { id: 'k2', name: '2026-27' }],
  labs: [{ id: 'l1', name: 'Laboratorio Pampa' }],
};
const analyses = [
  { id: 'a1', plotId: 'p1', campaignId: 'k1', sampledOn: '2025-06-01', analyzedOn: null, laboratoryId: 'l1', samplingMethod: 'promedio', results: [{}, {}] },
  { id: 'a2', plotId: 'p3', campaignId: 'k2', sampledOn: '2026-06-10', analyzedOn: '2026-06-20', laboratoryId: null, samplingMethod: 'estaciones', results: [{}] },
  { id: 'a3', plotId: 'p2', campaignId: 'k2', sampledOn: '2026-05-20', laboratoryId: 'gone', samplingMethod: 'promedio', results: [] },
  { id: 'a4', plotId: 'missing', campaignId: 'missing', sampledOn: '2024-05-01', samplingMethod: 'promedio' },
];

test('S1 the plot choices read "code · plot" with "field · client", sorted by client, field and plot', () => {
  assert.deepEqual(soilPlotOptions(refs), [
    { value: 'p3', label: 'AE-L-2 · Lote 2', detail: 'La Loma · Agro Este' },
    { value: 'p1', label: 'CE-N-1 · Lote 1', detail: 'Campo Norte · Cliente Ejemplo' },
    { value: 'p2', label: 'Bajo', detail: 'Campo Sur · Cliente Ejemplo' },
  ]);
});

test('S1 the list rows resolve client, field, plot, campaign and laboratory, newest sampling first', () => {
  const rows = soilRows(analyses, refs);
  assert.deepEqual(rows.map(row => row.id), ['a2', 'a3', 'a1', 'a4']);
  assert.deepEqual(rows[0], {
    id: 'a2', plotId: 'p3', fieldId: 'f3', clientId: 'c2', campaignId: 'k2', client: 'Agro Este', field: 'La Loma', plot: 'AE-L-2 · Lote 2',
    campaign: '2026-27', sampledOn: '2026-06-10', laboratory: null, method: 'Estaciones de muestreo', results: 1,
  });
  assert.equal(rows[1].laboratory, 'Sin referencia');
  assert.equal(rows[1].results, 0);
  assert.equal(rows[2].laboratory, 'Laboratorio Pampa');
  assert.equal(rows[2].method, 'Promedio del lote');
  assert.deepEqual([rows[3].client, rows[3].field, rows[3].plot, rows[3].campaign, rows[3].results], ['Sin referencia', 'Sin referencia', 'Sin referencia', 'Sin referencia', 0]);
  assert.deepEqual(analyses.map(row => row.id), ['a1', 'a2', 'a3', 'a4']);
});

test('S1 the filters narrow by client, field, plot and campaign, and the search reads every name', () => {
  const rows = soilRows(analyses, refs);
  const none = { clientId: '', fieldId: '', plotId: '', campaignId: '' };
  const ids = (filters, term = '') => filterSoilRows(rows, { ...none, ...filters }, term).map(row => row.id);
  assert.deepEqual(ids({}), ['a2', 'a3', 'a1', 'a4']);
  assert.deepEqual(ids({ clientId: 'c1' }), ['a3', 'a1']);
  assert.deepEqual(ids({ clientId: 'c1', fieldId: 'f2' }), ['a3']);
  assert.deepEqual(ids({ plotId: 'p1' }), ['a1']);
  assert.deepEqual(ids({ campaignId: 'k2' }), ['a2', 'a3']);
  assert.deepEqual(ids({ clientId: 'c1', campaignId: 'k2' }), ['a3']);
  assert.deepEqual(ids({}, ' pampa '), ['a1']);
  assert.deepEqual(ids({}, 'LOMA'), ['a2']);
  assert.deepEqual(ids({}, 'ce-n-1'), ['a1']);
  assert.deepEqual(ids({}, '2026-27'), ['a2', 'a3']);
  assert.deepEqual(ids({ clientId: 'c2' }, 'pampa'), []);
});

test('S1 the field and plot choices cascade from the chosen client and field', () => {
  const all = soilFilterOptions(refs, { clientId: '', fieldId: '' });
  assert.deepEqual(all.clients.map(option => option.value), ['c2', 'c1']);
  assert.deepEqual(all.fields.map(option => [option.value, option.detail]), [['f3', 'Agro Este'], ['f1', 'Cliente Ejemplo'], ['f2', 'Cliente Ejemplo']]);
  assert.deepEqual(all.plots.map(option => option.value), ['p3', 'p1', 'p2']);
  assert.deepEqual(all.campaigns.map(option => option.label), ['2026-27', '2025-26']);
  const client = soilFilterOptions(refs, { clientId: 'c1', fieldId: '' });
  assert.deepEqual(client.fields.map(option => option.value), ['f1', 'f2']);
  assert.deepEqual(client.plots.map(option => option.value), ['p1', 'p2']);
  const field = soilFilterOptions(refs, { clientId: 'c1', fieldId: 'f2' });
  assert.deepEqual(field.plots.map(option => option.value), ['p2']);
});

test('S1 changing a filter keeps the others consistent: a new client clears another client\'s field and plot, a plot sets its field and client', () => {
  const start = { clientId: 'c1', fieldId: 'f1', plotId: 'p1', campaignId: 'k1' };
  assert.deepEqual(soilFiltersAfter(start, { clientId: 'c2' }, refs), { clientId: 'c2', fieldId: '', plotId: '', campaignId: 'k1' });
  assert.deepEqual(soilFiltersAfter(start, { clientId: '' }, refs), { clientId: '', fieldId: '', plotId: '', campaignId: 'k1' });
  assert.deepEqual(soilFiltersAfter(start, { fieldId: 'f2' }, refs), { clientId: 'c1', fieldId: 'f2', plotId: '', campaignId: 'k1' });
  assert.deepEqual(soilFiltersAfter(start, { fieldId: '' }, refs), { clientId: 'c1', fieldId: '', plotId: '', campaignId: 'k1' });
  const empty = { clientId: '', fieldId: '', plotId: '', campaignId: '' };
  assert.deepEqual(soilFiltersAfter(empty, { plotId: 'p3' }, refs), { clientId: 'c2', fieldId: 'f3', plotId: 'p3', campaignId: '' });
  assert.deepEqual(soilFiltersAfter(empty, { fieldId: 'f2' }, refs), { clientId: 'c1', fieldId: 'f2', plotId: '', campaignId: '' });
  assert.deepEqual(soilFiltersAfter(start, { plotId: '' }, refs), { ...start, plotId: '' });
  assert.deepEqual(soilFiltersAfter(start, { campaignId: 'k2' }, refs), { ...start, campaignId: 'k2' });
});

test('S1 "Análisis de suelo" sits right before "Análisis de semillas" in Catálogos, with its icon and help', () => {
  const items = navigationGroups.find(group => group.key === 'catalogs').items.map(item => item.key);
  assert.equal(items.indexOf('soil-analyses') + 1, items.indexOf('seed-analyses'));
  assert.equal(groupOf('soil-analyses'), 'catalogs');
  assert.equal(sectionTitle('soil-analyses'), 'Análisis de suelo');
  assert.equal(helpKeyFor('soil-analyses'), 'analisis-de-suelo');
  assert.match(read('app/backoffice/icons.jsx'), /'soil-analyses': '/);
  assert.match(read('app/backoffice/workspace.jsx'), /key === 'soil-analyses'/);
  const readme = readFileSync(path.join(webDir, '..', 'docs', 'help', 'README.md'), 'utf8');
  assert.match(readme, /\| `soil-analyses`[^|]*\| `analisis-de-suelo` \|/);
  const help = readFileSync(path.join(webDir, '..', 'docs', 'help', 'analisis-de-suelo.md'), 'utf8');
  // Reviewed again by round-polish T3 (Eliminar) on 2026-12-17.
  assert.match(parseFrontMatter(help).meta.reviewed, /^2026-12-(1[6-9]|2\d|3[01])$/);
  assert.match(help, /Catálogos → Análisis de suelo/);
});

// S3: select widths and the provider form

const formEntities = Object.keys(entities);
// A CRUD form cell is about 180 px at 1440x900 (three columns): a select whose longest option has more than 16
// characters does not read whole there.
const longest = field => Math.max(...field.options.flatMap(option => option.options ?? [option]).map(option => option.label.length));

test('S3 every select with a long option takes two columns; short ones stay in one', () => {
  for (const entity of formEntities) {
    for (const field of entities[entity].fields.filter(field => field.type === 'select' && Array.isArray(field.options))) {
      const expected = longest(field) > 16 ? 'wide' : 'narrow';
      assert.equal(fieldWidth(field), expected, `${entity}.${field.key} (${longest(field)} characters)`);
    }
  }
  for (const [entity, key] of [['providers', 'kind'], ['inputs', 'category'], ['labor-types', 'category'], ['fields', 'tenure'], ['plot-crops', 'position']]) {
    assert.equal(fieldWidth(entities[entity].fields.find(field => field.key === key)), 'wide', `${entity}.${key}`);
  }
});

test('S3 the provider form reads Nombre, Tipo, CUIT, Teléfono, Email, Sitio web, Notas and fills its three-column rows', () => {
  const fields = entities.providers.fields;
  assert.deepEqual(fields.map(field => field.label), ['Nombre', 'Tipo', 'CUIT', 'Teléfono', 'Email', 'Sitio web', 'Notas']);
  const span = { narrow: 1, wide: 2, full: 3 };
  let column = 0;
  for (const field of fields) {
    const cells = span[fieldWidth(field)];
    assert.ok(column === 0 || column + cells <= 3, `${field.key} leaves a hole`);
    column = (column + cells) % 3;
  }
  assert.equal(column, 0);
});

// S2: the business document

test('S2 the business document reads as the company\'s reference, with its version and review date', () => {
  const text = readFileSync(path.join(webDir, '..', 'docs', 'business', 'operacion-del-negocio.md'), 'utf8');
  const { meta, body } = parseFrontMatter(text);
  assert.equal(meta.version, '2');
  assert.equal(meta.reviewed, '2026-12-16');
  assert.equal(meta.source, undefined);
  for (const phrase of [/referencia de los ingenieros/i, /versión editada/i, /descriptivos/i, /agrupadas como/i, /ortografía corregida/i, /Google Docs/i]) {
    assert.doesNotMatch(body, phrase);
  }
  for (const kept of ['**Lista principal**', 'Maíz pisingallo', 'Mantenimiento de alambrados y cortafuegos', '| Verdeo |', 'Laboratorios de suelos y de semillas.']) {
    assert.ok(body.includes(kept), kept);
  }
});
