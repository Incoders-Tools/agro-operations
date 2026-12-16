// odd/tasks/round-density-notes-dashboard.md, T2: equal plot cards (S1), aligned forms with one-line labels (S3, S11),
// the provider form and its CUIT, email and phone checks (S4), the sticky form bar (S6), whole picker values (S7, S8,
// S12), attached combobox lists (S9), the closable form notice (S10) and no "PostgreSQL local" description (S13).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorMessage } from '../app/backoffice/api.mjs';
import { sectionDescriptions } from '../app/backoffice/descriptions.mjs';
import { duplicateTaxId, providerChecks, taxIdDuplicateMessage, taxIdTakenMessage } from '../app/backoffice/providers.mjs';
import { entities, entityPickerWidth, fieldWidth } from '../app/backoffice/schema.mjs';
import {
  emailMessage, fieldError, formErrorsIdle, formErrorsReducer, isPhone, liveError, phoneInput, phoneMessage, showsSummary, summaryMessage,
} from '../app/backoffice/validation.mjs';

const webDir = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(path.join(webDir, file), 'utf8');
const style = read('app/backoffice/style.css');
const field = (entity, key) => entities[entity].fields.find(item => item.key === key);

// S4d: phones

test('S4d a phone keeps only digits, spaces, "+", "-", "(" and ")" as it is typed or pasted', () => {
  assert.equal(phoneInput('+54 (11) 4555-1234'), '+54 (11) 4555-1234');
  assert.equal(phoneInput('11a4555.1234 / int#2'), '1145551234  2');
  assert.equal(phoneInput('tel: 0351'), ' 0351');
  assert.equal(phoneInput(''), '');
  assert.equal(phoneInput(null), '');
});

test('S4d a phone needs at least 6 digits and only the allowed characters', () => {
  for (const value of ['123456', '+54 9 11 4555-1234', '(0351) 455-1234', ' 011 4555 1234 ']) assert.equal(isPhone(value), true, value);
  for (const value of ['12345', '12 34 5', '1234567a', '11.4555.1234', '', '+-() ']) assert.equal(isPhone(value), false, value);
});

test('S4d a short or malformed phone shows the phone message; an empty optional phone passes', () => {
  assert.equal(phoneMessage, 'Escribe un teléfono válido: al menos 6 números; también admite espacios y + - ( ).');
  assert.equal(fieldError({ label: 'Teléfono', kind: 'tel' }, { value: '12345' }), phoneMessage);
  assert.equal(fieldError({ label: 'Celular', kind: 'tel' }, { value: '11 4555-1234' }), null);
  assert.equal(fieldError({ label: 'Teléfono', kind: 'tel' }, { value: '' }), null);
  assert.equal(fieldError({ label: 'Teléfono', kind: 'tel', required: true }, { value: '' }), 'Indica el teléfono.');
});

test('S4d the API answer "Invalid phone" reads as the phone message', () => {
  assert.equal(errorMessage(400, { error: 'Invalid phone' }), phoneMessage);
});

test('S4d every phone of the schema is a tel input with the phone keyboard, and the control filters what is typed', () => {
  for (const [entity, key] of [['clients', 'phone'], ['contractors', 'phone'], ['providers', 'phone'], ['provider-contacts', 'phone'], ['staff', 'phone']]) {
    assert.equal(field(entity, key).type, 'tel', `${entity}.${key}`);
    assert.equal(field(entity, key).inputMode, 'tel', `${entity}.${key}`);
  }
  const source = read('app/backoffice/field.jsx');
  assert.match(source, /field\.type === 'tel' \? phoneInput/);
  assert.match(read('app/backoffice/form-validation.jsx'), /'tel'/);
});

// S4b: live email

test('S4b an email is checked while typing from the first character and on blur, never empty', () => {
  const rules = { label: 'Email', kind: 'email' };
  assert.equal(liveError(rules, { value: 'a' }, 'input'), emailMessage);
  assert.equal(liveError(rules, { value: 'ana@empresa' }, 'input'), emailMessage);
  assert.equal(liveError(rules, { value: 'ana@empresa.com.ar' }, 'input'), null);
  assert.equal(liveError(rules, { value: 'a@b' }, 'blur'), emailMessage);
  assert.equal(liveError(rules, { value: '' }, 'input'), null);
  // A required email that is still empty waits for the submit, which names it.
  assert.equal(liveError({ ...rules, required: true }, { value: '' }, 'blur'), null);
});

test('S4b a phone is checked on blur; while typing its message only updates once shown', () => {
  const rules = { label: 'Teléfono', kind: 'tel' };
  assert.equal(liveError(rules, { value: '12' }, 'input'), null);
  assert.equal(liveError(rules, { value: '12' }, 'blur'), phoneMessage);
  assert.equal(liveError(rules, { value: '123' }, 'input', phoneMessage), phoneMessage);
  assert.equal(liveError(rules, { value: '123456' }, 'input', phoneMessage), null);
});

test('S4b any other control clears its message when it changes and keeps it on blur', () => {
  const rules = { label: 'Nombre', kind: 'text', required: true };
  assert.equal(liveError(rules, { value: 'A' }, 'input', 'Indica el nombre.'), null);
  assert.equal(liveError(rules, { value: '' }, 'blur', 'Indica el nombre.'), 'Indica el nombre.');
  assert.equal(liveError(rules, { value: '' }, 'blur'), null);
});

test('S4b the form keeps a live message per control and a submit message stays until the value changes', () => {
  const email = { label: 'Email', kind: 'email' };
  const typed = formErrorsReducer(formErrorsIdle, { type: 'live', id: 'mail', rules: email, input: { value: 'ana@' }, trigger: 'input' });
  assert.deepEqual(typed, { errors: { mail: emailMessage }, summary: false });
  const fixed = formErrorsReducer(typed, { type: 'live', id: 'mail', rules: email, input: { value: 'ana@empresa.com' }, trigger: 'input' });
  assert.deepEqual(fixed.errors, {});
  const name = { label: 'Nombre', kind: 'text', required: true };
  const failed = formErrorsReducer(formErrorsIdle, { type: 'submit', errors: { name: 'Indica el nombre.' } });
  assert.equal(formErrorsReducer(failed, { type: 'live', id: 'name', rules: name, input: { value: '' }, trigger: 'blur' }), failed);
  assert.deepEqual(formErrorsReducer(failed, { type: 'live', id: 'name', rules: name, input: { value: 'A' }, trigger: 'input' }).errors, {});
});

test('S4b every email input of the backoffice is checked live by the form (login, users and schema forms)', () => {
  const form = read('app/backoffice/form-validation.jsx');
  assert.match(form, /onBlur=/);
  assert.match(form, /type: 'live'/);
  assert.match(read('app/backoffice/workspace.jsx'), /id="bo-email" type="email"/);
  assert.match(read('app/backoffice/users.jsx'), /id="bo-account-email" type="email"/);
});

// S10: closing the form notice

test('S10 the summary shows after a failed submit and says how many fields to check', () => {
  assert.equal(summaryMessage(1), 'Revisa el campo marcado antes de guardar.');
  assert.equal(summaryMessage(3), 'Revisa los 3 campos marcados antes de guardar.');
  const failed = formErrorsReducer(formErrorsIdle, { type: 'submit', errors: { a: 'Indica el nombre.', b: emailMessage } });
  assert.deepEqual(failed, { errors: { a: 'Indica el nombre.', b: emailMessage }, summary: true });
  assert.equal(showsSummary(failed), true);
  assert.equal(showsSummary(formErrorsReducer(formErrorsIdle, { type: 'submit', errors: {} })), false);
});

test('S10 a live message alone never shows the summary', () => {
  const live = formErrorsReducer(formErrorsIdle, { type: 'set', id: 'email', message: emailMessage });
  assert.deepEqual(live.errors, { email: emailMessage });
  assert.equal(showsSummary(live), false);
  assert.deepEqual(formErrorsReducer(live, { type: 'set', id: 'email', message: null }).errors, {});
  assert.equal(formErrorsReducer(live, { type: 'clear', id: 'other' }), live);
});

test('S10 closing the notice removes it and every field message of the form', () => {
  const failed = formErrorsReducer(formErrorsIdle, { type: 'submit', errors: { a: 'Indica el nombre.', b: emailMessage } });
  const closed = formErrorsReducer(failed, { type: 'close' });
  assert.deepEqual(closed, { errors: {}, summary: false });
  assert.equal(showsSummary(closed), false);
  const source = read('app/backoffice/form-validation.jsx');
  assert.match(source, /aria-label="Cerrar aviso"/);
  assert.match(source, /type: 'close'/);
});

// S4c: provider CUIT duplicate

const providers = [
  { id: 'p1', name: 'Agro Norte', taxId: '30-11111111-8' },
  { id: 'p2', name: 'Laboratorio Sur', taxId: null },
  { id: 'p3', name: 'Semillas Lab', taxId: '30222222229' },
];

test('S4c a CUIT with the digits of another provider is a duplicate; the edited provider and empty CUITs are not', () => {
  assert.equal(duplicateTaxId(providers, '30111111118')?.id, 'p1');
  assert.equal(duplicateTaxId(providers, '30-11111111-8')?.id, 'p1');
  assert.equal(duplicateTaxId(providers, '30 1111 1111 8', 'p3')?.id, 'p1');
  assert.equal(duplicateTaxId(providers, '30111111118', 'p1'), null);
  assert.equal(duplicateTaxId(providers, '3011'), null);
  assert.equal(duplicateTaxId(providers, ''), null);
  assert.equal(duplicateTaxId(providers, '---'), null);
  assert.equal(duplicateTaxId(providers, '30333333330'), null);
});

test('S4c the provider form warns while typing and names the provider that has the CUIT', () => {
  assert.equal(taxIdDuplicateMessage({ name: 'Agro Norte' }), 'Ya existe un proveedor con este CUIT: Agro Norte.');
  assert.deepEqual(providerChecks(providers, { taxId: '30111111118' }), { taxId: 'Ya existe un proveedor con este CUIT: Agro Norte.' });
  assert.deepEqual(providerChecks(providers, { taxId: '30111111118' }, { id: 'p1' }), {});
  assert.deepEqual(providerChecks(providers, { taxId: '' }), {});
});

test('S4c a screen-computed message waits for the other rules, and the other conflicts keep their messages', () => {
  const rules = { label: 'CUIT', kind: 'text', maxLength: 13, custom: 'Ya existe un proveedor con este CUIT: Agro Norte.' };
  assert.equal(fieldError(rules, { value: '30-11111111-8-0' }), 'El CUIT no puede superar los 13 caracteres.');
  assert.equal(fieldError(rules, { value: '30-11111111-8' }), rules.custom);
  assert.equal(fieldError({ ...rules, custom: undefined }, { value: '30-11111111-8' }), null);
  assert.equal(errorMessage(409, { error: 'Duplicate name' }), 'Ya existe un registro con ese nombre.');
  assert.equal(errorMessage(409, { error: 'Something else' }), 'Otra persona modificó este registro. Actualiza antes de guardar.');
  assert.equal(errorMessage(400, { error: 'Invalid email' }), emailMessage);
});

test('S4c the API conflict "Provider tax id already exists" reads as the CUIT message', () => {
  assert.equal(taxIdTakenMessage, 'Ya existe un proveedor con este CUIT.');
  assert.equal(errorMessage(409, { error: 'Provider tax id already exists' }), taxIdTakenMessage);
  const providersView = read('app/backoffice/providers.jsx');
  assert.match(providersView, /checks=/);
  const records = read('app/backoffice/records.jsx');
  assert.match(records, /Provider tax id already exists/);
});

// S4a, S11: the CRUD form grid. A cell is at least 170 px (the form panel at 1200 px and up); a wide cell spans two.

const spans = { narrow: 1, wide: 2 };
/** The row of each field when the form packs its fields into `columns` columns, in order and without reordering. */
function rowsOf(fields, columns) {
  const rows = {};
  let row = 0;
  let used = 0;
  for (const item of fields) {
    const cells = Math.min(spans[fieldWidth(item)] ?? columns, columns);
    if (used + cells > columns) { row += 1; used = 0; }
    rows[item.key] = row;
    used += cells;
    if (used === columns) { row += 1; used = 0; }
  }
  return rows;
}

test('S4a the provider form puts Email and Sitio web on one row at two, three and four columns', () => {
  for (const columns of [2, 3, 4]) {
    const rows = rowsOf(entities.providers.fields, columns);
    assert.equal(rows.email, rows.website, `${columns} columns`);
  }
});

// Measured at 13 px bold (Bahnschrift) plus "(opcional)": a label of up to 26 characters fits one 170 px cell, and up
// to 54 fit two.
const labelLength = item => item.label.length + (item.optional && item.type !== 'checkbox' ? ' (opcional)'.length : 0);

test('S11 every schema label, with "(opcional)", fits its cell on one line', () => {
  for (const [entity, meta] of Object.entries(entities)) {
    for (const item of meta.fields.filter(entry => entry.type !== 'textarea')) {
      const width = fieldWidth(item);
      const limit = width === 'narrow' ? 26 : width === 'wide' ? 54 : Infinity;
      assert.ok(labelLength(item) <= limit, `${entity}.${item.key} "${item.label}" (${labelLength(item)} characters) in a ${width} cell`);
    }
  }
});

test('S11 long labels were widened or shortened, keeping their meaning in the validation message', () => {
  for (const [entity, key] of [['plot-crops', 'grainYieldKgHa'], ['plot-crops', 'forageBiomassKgHa'], ['inputs', 'referenceCost'],
    ['commercial-firms', 'nextWorkOrderNumber']]) {
    assert.equal(fieldWidth(field(entity, key)), 'wide', `${entity}.${key}`);
  }
  assert.equal(field('inputs', 'doseMin').label, 'Dosis mín./ha');
  assert.equal(field('inputs', 'doseMax').label, 'Dosis máx./ha');
  assert.equal(fieldError({ label: 'Dosis mín./ha', noun: field('inputs', 'doseMin').noun, kind: 'number', min: '0.0001', step: '0.0001' }, { value: '0' }),
    'La dosis mínima por ha debe ser mayor que 0.');
});

test('S11 S3 form labels keep one line and a checkbox sits on the line of the inputs', () => {
  assert.match(style, /minmax\(min\(100%,170px\),1fr\)/);
  assert.match(style, /\.bo-field:not\(\.bo-check\)>label\{[^}]*white-space:nowrap/);
  assert.match(style, />form>\.bo-check\{[^}]*padding-top:/);
});

// S12: entity pickers

test('S12 every entity picker takes the width of its longest typical label', () => {
  for (const key of ['plots', 'fieldsByClient', 'clients', 'fields', 'providers', 'inputs', 'labor-types', 'contractors', 'recipes', 'staff']) {
    assert.equal(entityPickerWidth(key), 'wide', key);
  }
  for (const key of ['campaigns', 'crops', 'stages']) assert.equal(entityPickerWidth(key), 'narrow', key);
  for (const [entity, meta] of Object.entries(entities)) {
    for (const item of meta.fields.filter(entry => entry.type === 'select' && typeof entry.options === 'string')) {
      assert.equal(fieldWidth(item), entityPickerWidth(item.options), `${entity}.${item.key}`);
    }
  }
  assert.match(read('app/backoffice/generic.jsx'), /entityPickerWidth\(parent\.group\)/);
});

test('S7 S8 the soil form shows the plot and the sampling method whole', () => {
  const soil = read('app/backoffice/soil-analyses.jsx');
  assert.match(soil, /id="bo-soil-plot"[^>]*width="wide"/);
  assert.match(soil, /id="bo-soil-method"[^>]*width="wide"/);
  assert.match(style, /\.bo-soil-editor \.bo-pair>\.bo-width-wide\{grid-column:span 2\}/);
});

test('S9 an open list lines up with both edges of its field and the focus ring stays inside the field', () => {
  assert.match(style, /\.bo-combobox-popup\{[^}]*left:0;right:0/);
  assert.match(style, /:is\(select,\.bo-combobox>input\[role=combobox\]\):focus-visible\{outline:2px solid var\(--brand-accent\);outline-offset:-2px\}/);
  assert.doesNotMatch(read('app/backoffice/orders.css'), /width:max\(100%,340px\)/);
  assert.match(style, /li\[role=option\]\{[^}]*overflow-wrap:break-word/);
});

// S6: the sticky form bar

test('S6 a scrolling form keeps its bar at the true top of its scroller, opaque and above the fields', () => {
  assert.match(style, /\.bo-columns>\.bo-editor\{padding-top:0\}/);
  assert.match(style, /\.bo-columns>\.bo-stack \.bo-form-topbar,\.bo-side \.bo-form-topbar\{top:-3px\}/);
  assert.match(style, /\.bo-form-topbar\{[^}]*background:var\(--brand-surface\)/);
});

// S4e: filters inside the list panel

test('S4e the filters sit inside the list panel, so the list and the form start at the same top', () => {
  assert.match(read('app/backoffice/records.jsx'), /\{filters\}/);
  assert.match(read('app/backoffice/providers.jsx'), /filters=\{<div className="bo-filters/);
  assert.match(read('app/backoffice/staff.jsx'), /filters=\{<div className="bo-filters/);
  for (const file of ['users.jsx', 'soil-analyses.jsx']) {
    const source = read(`app/backoffice/${file}`);
    const list = source.lastIndexOf('<section className="bo-list"');
    const filters = source.lastIndexOf('<div className="bo-filters');
    assert.ok(list !== -1 && filters > list, file);
  }
});

// S1: Buscar lote cards

test('S1 every plot card has the same size; long names end in an ellipsis with the whole text as a tooltip', () => {
  assert.match(style, /\.bo-lot-results\{[^}]*grid-auto-rows:1fr/);
  assert.match(style, /\.bo-lot-card\{[^}]*height:100%/);
  assert.match(style, /\.bo-lot-card-title>span\{[^}]*text-overflow:ellipsis/);
  assert.match(style, /\.bo-lot-area\{[^}]*text-align:right/);
  const search = read('app/backoffice/plot-search.jsx');
  assert.match(search, /className="bo-lot-card-title" title=/);
  assert.match(search, /<small title=/);
});

// S13: section descriptions

test('S13 no screen says "PostgreSQL local"; the sections that used it describe what they hold in one line', () => {
  const dir = path.join(webDir, 'app', 'backoffice');
  for (const file of readdirSync(dir).filter(name => /\.(jsx|mjs)$/.test(name))) {
    assert.doesNotMatch(read(`app/backoffice/${file}`), /PostgreSQL/, file);
  }
  for (const key of ['crops', 'campaigns', 'plot-campaign-areas', 'recipes', 'recipe-lines', 'import-records']) {
    const text = sectionDescriptions[key];
    assert.ok(text && text.length <= 110, `${key}: ${text}`);
    assert.doesNotMatch(text, /local|PostgreSQL|datos guardados/i, key);
  }
  assert.match(read('app/backoffice/generic.jsx'), /sectionDescriptions\[group\]/);
  assert.match(read('app/backoffice/catalogs.jsx'), /sectionDescriptions\[entity\]/);
});
