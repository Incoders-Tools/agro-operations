// Pure work order (OT) helpers: form state, request payloads and the live totals shown before the server stores them.

import { isInactive, pickerLabel } from './lifecycle.mjs';
import { fold, laborGroups, optionLabel, rowLabel } from './schema.mjs';

export const statuses = [
  { value: 'emitida', label: 'Emitida' },
  { value: 'realizada', label: 'Realizada' },
  { value: 'cancelada', label: 'Cancelada' },
  { value: 'importada', label: 'Importada' },
];

/** The status filter of the list, one plural option per status. */
export const statusFilters = [
  { value: 'emitida', label: 'Emitidas' },
  { value: 'realizada', label: 'Realizadas' },
  { value: 'cancelada', label: 'Canceladas' },
  { value: 'importada', label: 'Importadas' },
];

/**
 * import-historical-orders S3: an importada order comes from the workbook's Registros sheet. It is read-only like a
 * completed one, never pending, and shows this badge until someone verifies it.
 */
export const importedBadge = 'Importada, sin verificar';
export const isImported = status => status === 'importada';

/**
 * round-density S2, round-polish S10: the one status pill of an order wherever it shows (list, cards, detail, Buscar lote,
 * notebook): an imported order shows only "Importada, sin verificar" (its status says the same), any other status its
 * own label.
 */
export const orderStatusPill = status => isImported(status) ? { label: importedBadge, className: 'bo-imported-badge' }
  : { label: optionLabel(statuses, status), className: `bo-status bo-status-${status}` };
/** Only an emitida order can be edited, completed or cancelled; the API answers 409 for any other. */
export const editableOrder = status => status === 'emitida';

let lineKey = 0;
export const newLine = () => ({ key: ++lineKey, inputId: '', dose: '' });

const pad = number => String(number).padStart(2, '0');
// Local calendar date, so an order created late in the evening is not dated tomorrow.
export const todayIso = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function emptyOrder(today = todayIso()) {
  return {
    clientId: '', firmId: '', issuedOn: today, laborTypeId: '', stageId: '', contractorId: '', plots: [],
    campaignId: '', cropId: '', variety: '', observations: '', responsibleEngineer: '', responsibleStaffId: '', lines: [newLine()],
  };
}

const text = value => value == null ? '' : String(value);

/**
 * Form state of a stored order. `engineers` are the active engineers: a responsible staff member who is no longer one
 * starts unselected, since the API accepts only an active engineer (see responsibleNote).
 */
export function orderFromRecord(record, { engineers } = {}) {
  const header = ['firmId', 'issuedOn', 'laborTypeId', 'stageId', 'contractorId', 'campaignId', 'cropId', 'variety',
    'observations', 'responsibleEngineer', 'responsibleStaffId'];
  const staffId = text(record.responsibleStaffId);
  return {
    ...Object.fromEntries(header.map(key => [key, text(record[key])])),
    responsibleStaffId: engineers && staffId && !engineers.some(row => row.id === staffId) ? '' : staffId,
    plots: record.plots.map(plot => ({ plotId: plot.plotId, worked: text(plot.workedAreaHectares) })),
    lines: record.lines.length ? record.lines.map(line => ({ ...newLine(), inputId: line.inputId, dose: text(line.dosePerHectare) })) : [newLine()],
  };
}

const optional = value => {
  const trimmed = text(value).trim();
  return trimmed === '' ? null : trimmed;
};

// Create sends the firm (the server takes the number from it); update sends the revision and never the firm.
// The client only narrows the form and there is no field: each plot belongs to its own field. A chosen staff member
// replaces the free-text responsible (the API stores its name); without one, an older order keeps its text.
export function orderPayload(form, { revision } = {}) {
  const payload = revision === undefined ? { firmId: form.firmId } : {};
  Object.assign(payload, {
    issuedOn: optional(form.issuedOn), laborTypeId: form.laborTypeId, stageId: optional(form.stageId), contractorId: form.contractorId,
    campaignId: optional(form.campaignId), cropId: optional(form.cropId), variety: optional(form.variety),
    observations: optional(form.observations), responsibleStaffId: optional(form.responsibleStaffId),
    responsibleEngineer: optional(form.responsibleStaffId) ? null : optional(form.responsibleEngineer),
    plots: form.plots.map(plot => ({ plotId: plot.plotId, workedAreaHectares: Number(text(plot.worked).trim()) })),
    lines: form.lines.filter(line => line.inputId).map(line => ({ inputId: line.inputId, dosePerHectare: Number(text(line.dose).trim()) })),
  });
  if (revision !== undefined) payload.revision = revision;
  return payload;
}

// Exact decimal arithmetic at the API's 4 decimals: values are BigInt ten-thousandths, so 0.1 + 0.2 is 0.3.
const scale = 10000n;
function parse(value) {
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(text(value).trim());
  if (!match) return null;
  return BigInt(match[1]) * scale + BigInt((match[2] ?? '').padEnd(4, '0'));
}
function format(units) {
  const whole = units / scale;
  const fraction = (units % scale).toString().padStart(4, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}
// Shared with the quote line totals (providers.mjs).
export { parse as parseDecimal, format as formatDecimal, scale as decimalScale };

/** Sum of the ha a trabajar; blank or invalid entries count as zero (the form flags them). */
export const workedTotal = plots => format(plots.reduce((sum, plot) => sum + (parse(plot.worked) ?? 0n), 0n));

// a × b of two ten-thousandths values, rounded half away from zero to 4 decimals (both are never negative).
const multiply = (a, b) => (a * b + scale / 2n) / scale;

/** dose × total worked area, rounded half away from zero to 4 decimals as the server does; null when not computable. */
export function lineTotal(dose, worked) {
  const d = parse(dose);
  const area = parse(worked);
  if (!d || !area) return null;
  return format(multiply(d, area));
}

/**
 * S5 "Chequeos": the dose against the input's range, inclusive at both ends: 'below', 'within' or 'above'; 'none' when
 * the input has neither a minimum nor a maximum; null without an input or a valid dose.
 */
export function doseState(dose, input) {
  if (!input || parse(dose) === null) return null;
  if (input.doseMin == null && input.doseMax == null) return 'none';
  return doseRange(dose, input) ?? 'within';
}

/**
 * S5 estimated cost of one line from the input's reference cost (currency per Q19): `perHectare` = dose × cost and
 * `total` = line total × cost, both at 4 decimals; each null while not computable. Null when the input has no
 * reference cost ("Sin costo de referencia"); a zero cost is a cost.
 */
export function lineCost(dose, worked, input) {
  const cost = input?.referenceCost == null ? null : parse(input.referenceCost);
  if (cost === null) return null;
  const d = parse(dose);
  const total = lineTotal(dose, worked);
  return { perHectare: d ? format(multiply(d, cost)) : null, total: total === null ? null : format(multiply(parse(total), cost)) };
}

/** Sum of the lineCost results that have an amount (null when none has); `missing` counts the lines without a cost. */
export function costTotals(costs) {
  const sum = key => {
    const amounts = costs.filter(cost => cost?.[key] != null);
    return amounts.length ? format(amounts.reduce((total, cost) => total + parse(cost[key]), 0n)) : null;
  };
  return { perHectare: sum('perHectare'), total: sum('total'), missing: costs.filter(cost => cost === null).length };
}

/** 'below' or 'above' when the dose leaves the input's reference range; the dose itself is never changed. */
export function doseRange(dose, input) {
  const value = parse(dose);
  if (value === null || !input) return null;
  const min = input.doseMin == null ? null : parse(input.doseMin);
  const max = input.doseMax == null ? null : parse(input.doseMax);
  if (min !== null && value < min) return 'below';
  if (max !== null && value > max) return 'above';
  return null;
}

/** True when the worked area is larger than the plot's area. */
export function exceedsPlot(worked, area) {
  const value = parse(worked);
  const limit = parse(area);
  return value !== null && limit !== null && value > limit;
}

/** The OT crop comes from the plot's first crop of the chosen campaign. */
export function plotCropPrefill(plotCrops, campaignId) {
  if (!campaignId) return null;
  const first = plotCrops.find(row => row.campaignId === campaignId && Number(row.position) === 1);
  return first ? { cropId: first.cropId, variety: text(first.variety) } : null;
}

/**
 * ot-lot-first S1, S3: the Lote search of the sheet, from the plotSearchIndex entries (client, field, code order). It
 * offers the active lots of an active field and client (round-polish S8), plus `keep` (an edited order's lots, marked
 * "(de baja)" when inactive), without the `chosen` ones; with `clientId` (the first lot's client), only that client's lots. The detail
 * carries the field, the client and the area, so typing any of them finds the lot.
 */
export function lotOptions(index, { clientId = '', chosen = [], keep = [] } = {}) {
  const taken = new Set(chosen);
  const kept = new Set(keep);
  const inactive = ({ plot, field, client }) => [plot, field, client].some(isInactive);
  return index.filter(entry => entry.field && entry.client && !taken.has(entry.plot.id) && (kept.has(entry.plot.id) || !inactive(entry))
    && (!clientId || entry.client.id === clientId))
    .map(entry => {
      const { plot, field, client } = entry;
      const area = formatAmount(plot.areaHectares);
      // A kept lot of an inactive plot, field or client reads "(de baja)".
      return { value: plot.id, label: pickerLabel(rowLabel('plots', plot), { active: !inactive(entry) }),
        detail: [field.name, client.name, area && `${area} ha`].filter(Boolean).join(' · ') };
    });
}

/**
 * ot-lot-first S1, S3: the form with one more lot. The first lot of a new order sets the client and, when the client has
 * a single firm, that firm; later lots and an edited order (`fixedClient`) keep both. A lot already chosen is not added.
 */
export function withLot(form, entry, { firms = [], worked, fixedClient = false } = {}) {
  if (form.plots.some(row => row.plotId === entry.plot.id)) return form;
  const plots = [...form.plots, { plotId: entry.plot.id, worked: text(worked) }];
  if (fixedClient || form.clientId) return { ...form, plots };
  const clientId = entry.client?.id ?? '';
  return { ...form, plots, clientId, firmId: clientFirms(firms, clientId).preselected };
}

/** ot-lot-first S3: the form without a lot; without any lot left, a new order frees the client and its firm. */
export function withoutLot(form, plotId, { fixedClient = false } = {}) {
  const plots = form.plots.filter(row => row.plotId !== plotId);
  return plots.length || fixedClient ? { ...form, plots } : { ...form, plots, clientId: '', firmId: '' };
}

// The season's first year in a campaign name ("2025-26", "2009/10"); null for a name without one.
const seasonYear = name => { const match = /(?:^|\D)((?:19|20)\d{2})(?!\d)/.exec(text(name)); return match ? Number(match[1]) : null; };
const byNameDesc = (a, b) => text(b.name).localeCompare(text(a.name), 'es', { sensitivity: 'base', numeric: true });
// Newest season first; names without a season year go last, so a test campaign never counts as the latest one.
const bySeasonDesc = (a, b) => (seasonYear(b.name) ?? -1) - (seasonYear(a.name) ?? -1) || byNameDesc(a, b);

/**
 * ot-lot-first S4: the lot's latest campaign (by the season year in its name, "2025-26" first; names without one last)
 * among `campaigns` (the ones the picker offers) that has a crop record, with its lowest-position crop and its variety.
 * Null without one.
 */
export function latestCampaignCrop(plotCrops, campaigns) {
  const order = [...campaigns].sort(bySeasonDesc).map(campaign => campaign.id);
  const rank = row => order.indexOf(row.campaignId);
  const [first] = plotCrops.filter(row => rank(row) >= 0).sort((a, b) => rank(a) - rank(b) || Number(a.position) - Number(b.position));
  return first ? { campaignId: first.campaignId, cropId: first.cropId, variety: text(first.variety) } : null;
}

/**
 * ot-lot-first S4: the form once the first lot's crops arrive. `before` holds the campaign, crop and variety when the lot
 * was picked. The crop (from latestCampaignCrop) applies only while that lot is still the only one and none of the three
 * changed meanwhile, so nothing typed by hand is overwritten. The ha move to the campaign area unless they were typed
 * over. Returns `current` itself when nothing applies.
 */
export function applyLotPrefill(current, { plot, before, crop, areas }) {
  const untouched = ['campaignId', 'cropId', 'variety'].every(key => text(current[key]) === text(before[key]));
  if (!crop || !untouched || current.plots.length !== 1 || current.plots[0].plotId !== plot.id) return current;
  const [row] = current.plots;
  const worked = row.worked === campaignArea(areas, plot, current.campaignId) ? campaignArea(areas, plot, crop.campaignId) : row.worked;
  return { ...current, ...crop, plots: [{ ...row, worked }] };
}

/** ot-lot-first S4: the ha a trabajar of a lot: its Superficie por campaña of the campaign when recorded, else its area. */
export function campaignArea(areas, plot, campaignId) {
  const row = campaignId ? areas.find(item => item.plotId === plot.id && item.campaignId === campaignId) : null;
  return text(row ? row.areaHectares : plot.areaHectares);
}

export const laborLabel = labor => labor ? (labor.abbreviation ? `${labor.name} (${labor.abbreviation})` : labor.name) : 'Sin referencia';

/** OT labor combobox: one group per category in reference order, "Otras" last; options show the abbreviation. */
export const laborOptionGroups = labors => laborGroups(labors).map(group => ({
  label: group.label, options: group.labors.map(labor => ({ value: labor.id, label: laborLabel(labor) })),
}));

/**
 * What the form tells about a stored order's responsible: `legacy` is the free text of an order written before staff
 * existed; `inactive` the stored name of a staff member who is no longer an active engineer. Both null otherwise.
 */
export function responsibleNote(record, engineers) {
  const none = { legacy: null, inactive: null };
  if (!record) return none;
  const name = optional(record.responsibleEngineer);
  if (!record.responsibleStaffId) return { ...none, legacy: name };
  return engineers.some(row => row.id === record.responsibleStaffId) ? none : { ...none, inactive: name ?? 'Sin nombre' };
}

/** "Name · title · Matrícula n" of a staff member; without one, the stored text (or null). */
export function responsibleLabel(staff, fallback) {
  if (!staff) return optional(fallback);
  return [staff.fullName, staff.title, staff.licenseNumber && `Matrícula ${staff.licenseNumber}`].filter(Boolean).join(' · ');
}

/** The printed responsible: name, title and licence under the signature line, and name and phone after "llamar:". */
export function printResponsible(document) {
  const staff = document.responsible;
  const name = optional(staff?.fullName) ?? optional(document.responsibleEngineer);
  const details = staff ? [optional(staff.title), staff.licenseNumber && `Matrícula ${staff.licenseNumber}`].filter(Boolean) : [];
  const phone = optional(staff?.phone);
  return { name, details, call: name && phone ? `${name} · ${phone}` : name };
}

export const orderLabel = (firm, number) => firm ? `${firm.name} Nº ${number}` : `Nº ${number}`;

/** The firms of a client; with exactly one, it is preselected. */
export function clientFirms(firms, clientId) {
  const own = clientId ? firms.filter(firm => firm.clientId === clientId) : [];
  return { firms: own, preselected: own.length === 1 ? own[0].id : '' };
}

const byName = (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
// Plots without a code go after the coded ones.
const byCode = (a, b) => Number(!a.code) - Number(!b.code) || text(a.code).localeCompare(text(b.code), 'es', { numeric: true }) || byName(a, b);

/**
 * The client's fields in name order, each with its plots in code order. A term keeps the whole field when it matches
 * the field name, otherwise only the plots whose name or code match; fields left without plots are dropped.
 */
export function plotGroups(fields, plots, term) {
  const needle = fold(term).trim();
  const matches = value => fold(value).includes(needle);
  return [...fields].sort(byName).flatMap(field => {
    const own = plots.filter(plot => plot.fieldId === field.id).sort(byCode);
    if (!needle) return [{ field, plots: own }];
    const shown = matches(field.name) ? own : own.filter(plot => matches(plot.name) || matches(plot.code));
    return shown.length ? [{ field, plots: shown }] : [];
  });
}

/** Orders per page of the list (S3); "Cargar más" reads the next one. */
export const orderPageSize = 100;
/** The most summaries one request returns: a plot's orders are read in one request of this size. */
export const plotOrderLimit = 500;

/**
 * round-density S17: the OT list columns that sort, by their API key. Numbers and dates start from the largest (newest),
 * text from A. The default order is the API's own (newest first), which equals the date descending.
 */
export const orderSortColumns = [
  { key: 'number', label: 'Nº' }, { key: 'date', label: 'Fecha' }, { key: 'firm', label: 'Firma' }, { key: 'labor', label: 'Labor' },
  { key: 'field', label: 'Campos' }, { key: 'status', label: 'Estado' },
];
const sortKeys = new Set(orderSortColumns.map(column => column.key));
export const defaultOrderSort = Object.freeze({ key: 'date', dir: 'desc' });
export const firstSortDirection = key => key === 'number' || key === 'date' ? 'desc' : 'asc';

/** The order after a click on the header of `key`: that column in its first direction, or the other one when it is already sorted. */
export function nextOrderSort(current, key) {
  if (current?.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { key, dir: firstSortDirection(key) };
}

/** A header's aria-sort and arrow: only the sorted column has them. */
export function sortState(sort, key) {
  if (sort?.key !== key) return { ariaSort: undefined, arrow: '' };
  return sort.dir === 'asc' ? { ariaSort: 'ascending', arrow: '↑' } : { ariaSort: 'descending', arrow: '↓' };
}

const directionWords = {
  number: ['descendente', 'ascendente'], date: ['más reciente primero', 'más antigua primero'],
};
/** "Ordenar por" of the cards view: every column in both directions, its first direction first; values are "key:dir". */
export const orderSortOptions = orderSortColumns.flatMap(({ key, label }) => {
  const [desc, asc] = directionWords[key] ?? ['Z-A', 'A-Z'];
  const options = { desc: { value: `${key}:desc`, label: `${label} (${desc})` }, asc: { value: `${key}:asc`, label: `${label} (${asc})` } };
  return firstSortDirection(key) === 'desc' ? [options.desc, options.asc] : [options.asc, options.desc];
});

/** The order of a "key:dir" option; the default order for anything else. */
export function readOrderSortOption(value) {
  const [key, dir] = text(value).split(':');
  return sortKeys.has(key) && (dir === 'asc' || dir === 'desc') ? { key, dir } : defaultOrderSort;
}

/**
 * The list request: search text, firm, status, plot, the order (sort, dir: S17) and the page (limit, offset), each only
 * when set. The default order (newest first) and unknown keys send no order.
 */
export function orderQuery({ firmId, status, q, plotId, sort, dir, limit, offset }) {
  const params = new URLSearchParams();
  if (firmId) params.set('firmId', firmId);
  if (status) params.set('status', status);
  if (text(q).trim()) params.set('q', text(q).trim());
  if (plotId) params.set('plotId', plotId);
  const isDefault = sort === defaultOrderSort.key && dir === defaultOrderSort.dir;
  if (sortKeys.has(sort) && (dir === 'asc' || dir === 'desc') && !isDefault) { params.set('sort', sort); params.set('dir', dir); }
  if (Number.isInteger(limit)) params.set('limit', String(limit));
  if (Number.isInteger(offset)) params.set('offset', String(offset));
  const query = params.toString();
  return query ? `work-orders?${query}` : 'work-orders';
}

/** A plot's orders, newest first: the summaries that include it, at most plotOrderLimit. */
export const plotOrdersQuery = plotId => orderQuery({ plotId, limit: plotOrderLimit });

/** The X-Total-Count header as a count; null when absent or not a non-negative integer. */
export function totalCount(value) {
  const trimmed = text(value).trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

/**
 * The paged list (S3). `load` starts again from the first page (filters, search, refresh) and keeps the rows in view
 * until it answers; `more` asks for the next page. `page` replaces the rows (offset 0) or appends the ones not shown yet;
 * `failed` ends either. `fetched` is the offset of the next page; `last` the size of the latest page.
 */
export const orderPagesIdle = { rows: [], total: null, fetched: 0, last: 0, loading: false, more: false };

export function orderPagesReducer(state, action) {
  switch (action.type) {
    case 'load': return { ...state, loading: true, more: false };
    case 'more': return { ...state, more: true };
    case 'page': {
      const first = !action.offset;
      const seen = new Set(first ? [] : state.rows.map(row => row.id));
      const rows = first ? action.rows : [...state.rows, ...action.rows.filter(row => !seen.has(row.id))];
      return { rows, total: action.total ?? null, fetched: (action.offset ?? 0) + action.rows.length, last: action.rows.length, loading: false, more: false };
    }
    case 'failed': return { ...state, loading: false, more: false };
    default: return state;
  }
}

/** What the list shows: "Mostrando N de TOTAL" and whether "Cargar más" has a next page (without a total, after a full page). */
export function orderPagesView(state) {
  const shown = state.rows.length;
  const known = state.total !== null;
  const hasMore = known ? state.fetched < state.total && (state.last > 0 || state.fetched === 0) : state.last === orderPageSize;
  const total = known ? state.total : shown;
  return { shown, total, hasMore, nextOffset: state.fetched, label: known ? `Mostrando ${shown} de ${total}` : `Mostrando ${shown}` };
}

/** Names of a summary's fieldIds, in the order the API gives them. */
export function fieldNames(fields, fieldIds) {
  if (!fieldIds?.length) return 'Sin campos';
  return fieldIds.map(id => fields.find(field => field.id === id)?.name ?? 'Sin referencia').join(', ');
}

/** The browser proposes document.title as the PDF name, so the title is the API's workbook-pattern file name. */
export function documentTitle(document) {
  if (!document) return 'Orden de trabajo';
  return text(document.fileName).trim() || `ORDEN_${document.number}`;
}

export const cropLabel = document => [document.cropName, document.variety].filter(Boolean).join(' · ') || 'Sin indicar';

export function productLabel(line) {
  // Workbook names already carry "(<mix order> <formulation>)"; repeating it would print it twice.
  if (/\(\s*\d+\s+[A-Za-z]+\s*\)\s*$/.test(line.inputName ?? '')) return line.inputName;
  const name = line.formulation ? `${line.inputName} ${line.formulation}` : line.inputName;
  return line.mixOrder ? `${name} · orden de mezcla ${line.mixOrder}` : name;
}

const amountFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 4 });
/** Quantity as printed on the issued orders: decimal comma, dot for thousands, up to 4 decimals. */
export const formatAmount = value => value === null || value === undefined || value === '' ? '' : amountFormat.format(Number(value));

/** ISO date (yyyy-mm-dd) as dd/mm/yyyy. */
export const displayDate = iso => /^\d{4}-\d{2}-\d{2}$/.test(text(iso)) ? iso.split('-').reverse().join('/') : text(iso);
