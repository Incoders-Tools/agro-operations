// Entity definitions shared by the forms and the request payloads. Field keys match the API JSON (camelCase).

import { pickerLabel } from './lifecycle.mjs';
import { producersSummary } from './producers.mjs';
import { displayUnit } from './units.mjs';

export const tenures = [
  { value: 'propio', label: 'Propio' },
  { value: 'alquiler_fijo', label: 'Alquiler fijo' },
  { value: 'alquiler_porcentaje', label: 'Alquiler a porcentaje' },
];
export const roles = [{ value: 'renta', label: 'Renta' }, { value: 'servicio', label: 'Servicio' }];
export const categories = [
  ['fertilizante', 'Fertilizante'], ['herbicida', 'Herbicida'], ['insecticida', 'Insecticida'], ['fungicida', 'Fungicida'],
  ['coadyuvante', 'Coadyuvante'], ['curasemilla', 'Curasemilla'], ['bioestimulante', 'Bioestimulante'],
  ['terapico', 'Terápico de semillas'], ['inoculante', 'Inoculante'],
].map(([value, label]) => ({ value, label }));
// Labor groups in the order of the engineers' domain reference.
export const laborCategories = [
  ['aplicacion', 'Aplicación'], ['labranza', 'Labranza y preparación'], ['siembra', 'Siembra e implantación'],
  ['cosecha', 'Cosecha y poscosecha'], ['forrajes', 'Forrajes y ganadería'], ['infraestructura', 'Mantenimiento de infraestructura'],
].map(([value, label]) => ({ value, label }));

// Providers (S3, S4): input suppliers and service providers; contractors stay their own catalog.
export const providerKinds = [
  { value: 'insumos', label: 'Insumos' },
  { value: 'laboratorio_suelos', label: 'Laboratorio de suelos' },
  { value: 'laboratorio_semillas', label: 'Laboratorio de semillas' },
  { value: 'plataforma_virtual', label: 'Plataforma virtual' },
  { value: 'otro', label: 'Otro' },
];
export const contactRoles = [{ value: 'ventas', label: 'Ventas' }, { value: 'tecnico', label: 'Técnico' }, { value: 'otro', label: 'Otro' }];
// Company staff (S3, L2): the active engineers are the responsible engineers an OT can name.
export const staffRoles = [{ value: 'ingeniero', label: 'Ingeniero' }, { value: 'administrativo', label: 'Administrativo' }, { value: 'otro', label: 'Otro' }];
// A recipe's cycle stage is its own fixed list, sent in lowercase as the API stores it.
export const recipeStages = [
  { value: 'presiembra', label: 'Presiembra' }, { value: 'preemergencia', label: 'Preemergencia' }, { value: 'postemergencia', label: 'Postemergencia' },
];

export const optionLabel = (options, value) => options.find(option => option.value === value)?.label ?? value;

// `width` is the field's cell in the CRUD form grid (fieldWidth): long text wide or the full row, short values narrow (S3). A
// fixed select whose longest option has more than 16 characters is wide, so every option reads whole at 1440 px.
const name = { key: 'name', label: 'Nombre', type: 'text', maxLength: 200, width: 'wide' };
const taxId = { key: 'taxId', label: 'CUIT', type: 'text', optional: true, inputMode: 'numeric', hint: '11 dígitos, con o sin guiones.' };
const email = { key: 'email', label: 'Email', type: 'email', optional: true };
// round-density S4d: the control keeps digits, spaces and + - ( ) only and opens the phone keyboard.
const phone = { key: 'phone', label: 'Teléfono', type: 'tel', inputMode: 'tel', optional: true };
const website = { key: 'website', label: 'Sitio web', type: 'text', inputMode: 'url', optional: true, maxLength: 200, hint: 'Ej. www.ejemplo.com.ar', width: 'wide' };
const notes = { key: 'notes', label: 'Notas', type: 'textarea', optional: true };
const yieldKg = { type: 'number', optional: true, min: '0', max: '9999999999.99', step: '0.01' };
const dose = { type: 'number', optional: true, min: '0.0001', step: '0.0001' };
const joined = parts => parts.filter(Boolean).join(' · ');

export const entities = {
  clients: {
    title: 'Clientes', singular: 'cliente', search: ['name', 'taxId'],
    fields: [
      name, taxId, email, { ...phone, label: 'Celular' },
      { key: 'address', label: 'Dirección', type: 'text', optional: true, width: 'full' },
      // round-density S21: chips stored one per line in the same text; `note` shows the Q25 engineer note under the field.
      {
        key: 'producers', label: 'Productores', type: 'chips', optional: true, width: 'full', note: 'client-producers',
        hint: 'Escribe un nombre y pulsa Enter o coma para agregarlo.',
      },
    ],
    detail: row => joined([row.taxId && `CUIT ${row.taxId}`, row.email, row.phone, producersSummary(row.producers)]),
  },
  'commercial-firms': {
    title: 'Firmas comerciales', singular: 'firma comercial', feminine: true, parent: 'clientId',
    fields: [
      name, taxId,
      {
        key: 'nextWorkOrderNumber', label: 'Próximo Nº de orden', type: 'integer', optional: true, editOnly: true, min: '1', step: '1', width: 'wide',
        hint: 'Continúa la numeración de la planilla. Debe ser mayor que la última orden emitida; vacío mantiene el actual.',
      },
    ],
    detail: row => joined([row.taxId ? `CUIT ${row.taxId}` : 'Sin CUIT', row.nextWorkOrderNumber && `Próxima orden Nº ${row.nextWorkOrderNumber}`]),
  },
  fields: {
    title: 'Campos', singular: 'campo', parent: 'clientId',
    fields: [
      name,
      { key: 'tenure', label: 'Tenencia', type: 'select', optional: true, options: tenures, placeholder: 'Sin indicar', width: 'wide' },
      { key: 'locality', label: 'Localidad', type: 'text', optional: true, width: 'wide' },
      {
        key: 'clientId', label: 'Mover a otro cliente', type: 'select', options: 'clients', editOnly: true, move: true, width: 'wide',
        hint: 'Elige otro cliente solo si el campo cambió de productor. Las órdenes ya emitidas no cambian.',
      },
    ],
    detail: row => joined([row.tenure && optionLabel(tenures, row.tenure), row.locality]),
  },
  plots: {
    title: 'Lotes', singular: 'lote', parent: 'fieldId',
    fields: [
      { key: 'code', label: 'Código', type: 'text', optional: true, maxLength: 40, hint: 'Identificador corto cliente-campo-lote.' },
      name,
      { key: 'areaHectares', label: 'Superficie (ha)', type: 'number', min: '0.0001', max: '99999999.9999', step: '0.0001' },
      {
        key: 'fieldId', label: 'Mover a otro campo', type: 'select', options: 'fieldsByClient', editOnly: true, move: true, width: 'wide',
        hint: 'Elige otro campo, también de otro cliente, solo si el lote cambió de campo. Las órdenes ya emitidas no cambian.',
      },
    ],
    label: row => row.code ? `${row.code} · ${row.name}` : row.name,
    detail: row => `${row.areaHectares} ha`,
  },
  'plot-crops': {
    title: 'Cultivos por campaña', singular: 'cultivo de campaña', parent: 'plotId',
    // round-density S3: the yields take two columns so their labels read on one line; a narrow field before each wide one
    // keeps the three-column rows full (Campaña, Posición; Cultivo, Variedad; Uso, Rendimiento; Biomasa).
    fields: [
      { key: 'campaignId', label: 'Campaña', type: 'select', options: 'campaigns', createOnly: true, placeholder: 'Campaña' },
      {
        key: 'position', label: 'Posición', type: 'select', integer: true, createOnly: true, initial: '1',
        options: [{ value: '1', label: '1 · primer cultivo' }, { value: '2', label: '2 · segundo cultivo' }],
        hint: 'Un lote admite hasta dos cultivos por campaña.', width: 'wide',
      },
      { key: 'cropId', label: 'Cultivo', type: 'select', options: 'crops', placeholder: 'Cultivo' },
      { key: 'variety', label: 'Variedad o híbrido', type: 'text', optional: true, width: 'wide' },
      { key: 'role', label: 'Uso', type: 'select', options: roles, initial: 'renta', hint: 'Renta o servicio en esta campaña.' },
      { key: 'grainYieldKgHa', label: 'Rendimiento de grano (kg/ha)', ...yieldKg, hint: 'Rendimiento promedio de cosecha.', width: 'wide' },
      { key: 'forageBiomassKgHa', label: 'Biomasa de forraje (kg/ha)', ...yieldKg, width: 'wide' },
    ],
  },
  contractors: {
    // round-density S20: the form shows the Q23 engineer note at its top.
    title: 'Contratistas', singular: 'contratista', search: ['name', 'taxId'], note: 'contractor-labors',
    fields: [
      name, taxId, email, phone, website,
      { key: 'ownEquipment', label: 'Equipo propio', type: 'checkbox', hint: 'Maquinaria del propio cliente (PROPIO en la planilla).' },
      notes,
    ],
    detail: row => joined([row.ownEquipment && 'Equipo propio', row.taxId && `CUIT ${row.taxId}`, row.phone, row.email]),
  },
  providers: {
    title: 'Proveedores', singular: 'proveedor', search: ['name', 'taxId', 'email', row => optionLabel(providerKinds, row.kind)],
    // round-density S4a: in three columns the rows read Nombre; Tipo and CUIT; Teléfono, Email and Sitio web (Email and
    // Sitio web share a row at two, three and four columns).
    fields: [
      { ...name, width: 'full' }, { key: 'kind', label: 'Tipo', type: 'select', options: providerKinds, initial: 'insumos', width: 'wide' },
      taxId, phone, { ...email, width: 'narrow' }, { ...website, width: 'narrow' }, notes,
    ],
    detail: row => joined([optionLabel(providerKinds, row.kind), row.taxId && `CUIT ${row.taxId}`, row.phone, row.email]),
  },
  'provider-contacts': {
    title: 'Contactos', singular: 'contacto', parent: 'providerId',
    fields: [name, { key: 'role', label: 'Rol', type: 'select', options: contactRoles, initial: 'ventas' }, phone, email, notes],
    detail: row => joined([optionLabel(contactRoles, row.role), row.phone, row.email]),
  },
  inputs: {
    title: 'Insumos', singular: 'insumo', search: ['commercialName', 'activeIngredient'],
    fields: [
      { key: 'commercialName', label: 'Nombre comercial', type: 'text', maxLength: 200, width: 'wide' },
      { key: 'formulation', label: 'Formulación', type: 'text', optional: true, hint: 'Abreviatura, ej. SC.' },
      { key: 'activeIngredient', label: 'Principio activo', type: 'text', optional: true, width: 'wide' },
      { key: 'concentration', label: 'Concentración', type: 'text', optional: true, hint: 'Ej. 48 %' },
      { key: 'mixOrder', label: 'Orden de mezcla', type: 'integer', optional: true, min: '1', max: '20', step: '1', hint: 'De 1 a 20.' },
      { key: 'category', label: 'Categoría', type: 'select', optional: true, options: categories, placeholder: 'Sin indicar', width: 'wide' },
      { key: 'unit', label: 'Unidad', type: 'text', hint: 'Ej. l, kg, cc.' },
      // round-density S11: short labels so "(opcional)" fits one line; the messages keep the full name.
      { key: 'doseMin', label: 'Dosis mín./ha', noun: 'la dosis mínima por ha', ...dose },
      { key: 'doseMax', label: 'Dosis máx./ha', noun: 'la dosis máxima por ha', ...dose },
      { key: 'referenceCost', label: 'Costo de referencia', type: 'number', optional: true, min: '0', step: '0.0001', width: 'wide' },
      { key: 'hollowCone', label: 'Requiere cono hueco', type: 'checkbox' },
    ],
    label: row => row.commercialName,
    detail: row => joined([
      row.activeIngredient, row.category && optionLabel(categories, row.category),
      (row.doseMin != null || row.doseMax != null) ? `${row.doseMin ?? '…'}–${row.doseMax ?? '…'} ${displayUnit(`${row.unit}/ha`)}` : displayUnit(row.unit),
      row.hollowCone && 'Cono hueco',
    ]),
  },
  'labor-types': {
    title: 'Labores', singular: 'labor', feminine: true,
    search: ['name', 'abbreviation', row => optionLabel(laborCategories, row.category), 'description'],
    fields: [
      name, { key: 'abbreviation', label: 'Abreviatura', type: 'text', optional: true, maxLength: 12, hint: 'Ej. PULV-TE' },
      { key: 'category', label: 'Categoría', type: 'select', optional: true, options: laborCategories, placeholder: 'Sin categoría', width: 'wide' },
      { key: 'description', label: 'Descripción', type: 'textarea', optional: true, maxLength: 300, hint: 'Aclaración de la labor, ej. equipo o cultivos.' },
    ],
    detail: row => joined([row.category ? optionLabel(laborCategories, row.category) : 'Sin categoría', row.abbreviation, row.description]),
    sort: rows => laborGroups(rows).flatMap(group => group.labors),
  },
  stages: {
    title: 'Etapas', singular: 'etapa', feminine: true,
    fields: [name, { key: 'sortOrder', label: 'Orden', type: 'integer', step: '1', hint: 'Posición de la etapa en el ciclo del cultivo.' }],
    detail: row => `Orden ${row.sortOrder}`,
  },
  staff: {
    title: 'Personal', singular: 'persona', feminine: true, search: ['fullName', 'title', 'licenseNumber', 'email'],
    fields: [
      { key: 'fullName', label: 'Nombre completo', type: 'text', maxLength: 200, hint: 'Como debe salir en la orden de trabajo.', width: 'wide' },
      { key: 'role', label: 'Rol', type: 'select', options: staffRoles, initial: 'ingeniero', hint: 'Solo los ingenieros activos pueden ser responsables de una OT.' },
      { key: 'title', label: 'Título', type: 'text', optional: true, maxLength: 100, suggestions: ['Ingeniero agrónomo'], width: 'wide' },
      { key: 'licenseNumber', label: 'Matrícula', type: 'text', optional: true, maxLength: 50, hint: 'Sale en la orden de trabajo impresa.' },
      email, { ...phone, hint: 'Sale en la orden impresa como contacto.' },
      // round-polish S8: no box in the form ("Dar de baja" / "Reactivar" set it); a save sends the stored flag unchanged.
      { key: 'active', label: 'Activo', type: 'checkbox', initial: true, hidden: true },
      notes,
    ],
    label: row => row.fullName,
  },
  crops: { title: 'Cultivos', singular: 'cultivo', fields: [name] },
  campaigns: { title: 'Campañas', singular: 'campaña', feminine: true, fields: [name] },
};

export const rowLabel = (entity, row) => entities[entity].label?.(row) ?? row.name;

// round-density S12: an entity picker is as wide as the longest typical label of its entity: plots ("REF - CANUTA - 1 · 1"
// over "field · client"), clients, fields, providers, inputs, labors, contractors, recipes and people take two columns;
// campaigns ("2025-26"), crops and stages read whole in one.
const pickerWidths = { campaigns: 'narrow', crops: 'narrow', stages: 'narrow' };

/** The form cell of a picker of the named option set or entity ('plots', 'fieldsByClient', 'campaigns'...). */
export const entityPickerWidth = entity => pickerWidths[entity] ?? 'wide';

/**
 * A field's cell in the CRUD form grid (S3): its own `width`, else by type: a textarea takes the row ('full'), an email
 * two columns ('wide'), an entity picker its entity's width (entityPickerWidth), anything else one column ('narrow':
 * CUIT, phone, numbers, units, dates and fixed selects).
 */
export function fieldWidth(field) {
  if (field.width) return field.width;
  if (field.type === 'select' && typeof field.options === 'string') return entityPickerWidth(field.options);
  if (field.type === 'textarea') return 'full';
  if (field.type === 'email') return 'wide';
  return 'narrow';
}

/** The class of a width on the field wrapper (style.css lays them out from 1200 px). */
export const widthClass = width => `bo-width-${width}`;

function value(field, raw) {
  if (field.type === 'checkbox') return Boolean(raw);
  const text = typeof raw === 'string' ? raw.trim() : raw == null ? '' : String(raw);
  if (field.type === 'number' || field.type === 'integer' || field.integer) return text === '' ? null : Number(text);
  return text === '' && field.optional ? null : text;
}

// Shown and sent only where it applies: create-only fields identify a record, edit-only ones exist after creation.
export const fieldApplies = (field, editing) => editing ? !field.createOnly : !field.editOnly;

// Creating sends the parent key and every field; editing sends the revision and omits create-only fields.
// A move field (new parent) is sent only when it differs from the edited record, so omitting it keeps the parent.
export function payloadFor(entity, form, { revision, parent, record } = {}) {
  const { fields, parent: parentKey } = entities[entity];
  const editing = revision !== undefined;
  const payload = !editing && parentKey ? { [parentKey]: parent?.[parentKey] } : {};
  for (const field of fields) {
    if (!fieldApplies(field, editing)) continue;
    const next = value(field, form[field.key]);
    if (field.move && (!next || next === record?.[field.key])) continue;
    payload[field.key] = next;
  }
  if (editing) payload.revision = revision;
  return payload;
}

export function formFor(entity, record) {
  return Object.fromEntries(entities[entity].fields.map(field => {
    const raw = record?.[field.key];
    if (field.type === 'checkbox') return [field.key, raw == null ? Boolean(field.initial) : Boolean(raw)];
    return [field.key, raw == null ? field.initial ?? '' : String(raw)];
  }));
}

export const fold = text => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function searchRecords(entity, rows, term) {
  const needle = fold(term).trim();
  if (!needle) return rows;
  const keys = entities[entity].search ?? ['name'];
  return rows.filter(row => keys.some(key => fold(typeof key === 'function' ? key(row) : row[key]).includes(needle)));
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** "N campos · M lotes" of one client, from every field and plot. */
export function clientCounts(fields, plots, clientId) {
  const own = new Set(fields.filter(field => field.clientId === clientId).map(field => field.id));
  return `${count(own.size, 'campo', 'campos')} · ${count(plots.filter(plot => own.has(plot.fieldId)).length, 'lote', 'lotes')}`;
}

export const fieldPlotCount = (plots, fieldId) => count(plots.filter(plot => plot.fieldId === fieldId).length, 'lote', 'lotes');

const byName = (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });

/** Labors per category in reference order, each sorted by name; uncategorized ones go last as "Otras". */
export function laborGroups(labors) {
  const known = new Set(laborCategories.map(category => category.value));
  const groups = [...laborCategories.map(({ value, label }) => ({ category: value, label })), { category: null, label: 'Otras' }];
  return groups.map(group => ({
    ...group,
    labors: labors.filter(row => group.category ? row.category === group.category : !known.has(row.category)).sort(byName),
  })).filter(group => group.labors.length);
}

/**
 * Select groups for moving a plot: every field under its client, both by name; clients without fields are left out. An
 * inactive field the caller kept (the plot's own, round-polish S8) reads "(de baja)".
 */
export function fieldMoveGroups(clients, fields) {
  return [...clients].sort(byName).map(client => ({
    label: client.name,
    options: fields.filter(field => field.clientId === client.id).sort(byName).map(field => ({ value: field.id, label: pickerLabel(field.name, field) })),
  })).filter(group => group.options.length);
}

/** Notice after an edit that moved a field to another client or a plot to another field; null when nothing moved. */
export function moveNotice(entity, before, after, { clients, fields }) {
  const name = (rows, id) => rows.find(row => row.id === id)?.name ?? 'Sin referencia';
  if (entity === 'fields' && after.clientId !== before.clientId) return `Se movió el campo a ${name(clients, after.clientId)}.`;
  if (entity === 'plots' && after.fieldId !== before.fieldId) {
    const field = fields.find(row => row.id === after.fieldId);
    return `Se movió el lote a ${name(fields, after.fieldId)} (${name(clients, field?.clientId)}).`;
  }
  return null;
}

/** One plot crop row: use, variety and the recorded yields (zero is a recorded value). */
export const plotCropDetail = row => joined([
  optionLabel(roles, row.role), row.variety,
  row.grainYieldKgHa != null && `Rendimiento de grano (kg/ha): ${row.grainYieldKgHa}`,
  row.forageBiomassKgHa != null && `Biomasa de forraje (kg/ha): ${row.forageBiomassKgHa}`,
]);

/**
 * Notice after creating a client that got no commercial firm: the API creates one with the client's name unless a firm
 * already has that name. Null when the client has a firm.
 */
export const missingFirmNotice = firms => firms.length ? null : 'Ya existe una firma con ese nombre; agrega una firma comercial para este cliente.';

/** Link target for a contractor website: http(s) as stored, a bare address as https, any other scheme not linked. */
export function websiteHref(website) {
  const address = String(website ?? '').trim();
  if (!address) return null;
  if (/^https?:\/\//i.test(address)) return address;
  if (/^[a-z][a-z0-9+.-]*:/i.test(address)) return null;
  return `https://${address}`;
}
