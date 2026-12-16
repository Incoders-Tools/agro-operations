// "Cuaderno de campo" (odd/tasks/field-notebook.md, S1-S4): pure helpers of the plot notebook at /cuaderno. The plot's
// current state and one newest-first history built from its work orders, crops per campaign, soil analyses and the
// season cells the workbook import kept in the plot's provenance record; plus the `lote` query param of the deep link.

import { formatNumber, samplingMethods } from './analyses.mjs';
import { plotAreaLabel, soilHighlights } from './plot-search.mjs';
import { fold, optionLabel, roles } from './schema.mjs';
import { displayUnit } from './units.mjs';
import { displayDate, formatAmount, importedBadge, isImported, laborLabel, lineTotal, orderLabel, productLabel, statuses } from './work-orders.mjs';

const text = value => value == null ? '' : String(value);
const byId = (rows, id) => (rows ?? []).find(row => row.id === id);

/** The history entry types, in the order of the filter chips. */
export const entryTypes = [
  { key: 'order', label: 'Orden de trabajo', plural: 'Órdenes' },
  { key: 'crop', label: 'Cultivo', plural: 'Cultivos' },
  { key: 'soil', label: 'Análisis de suelo', plural: 'Análisis' },
  { key: 'rotation', label: 'Rotación importada', plural: 'Rotaciones importadas' },
];

/** The label of imported data no one has verified yet. */
export const unverifiedLabel = 'Importado, sin verificar';

const fullYear = digits => digits.length === 2 ? 2000 + Number(digits) : Number(digits);

/**
 * The years of a season or campaign label: "CAMPAÑA 22-23" and "2025/26" are { start: 2022, end: 2023 } and
 * { start: 2025, end: 2026 }; a single four-digit year is both ends. Two-digit years are in the 2000s; null without years.
 */
export function seasonYears(label) {
  const value = text(label);
  const pair = /(\d{4}|\d{2})\s*[-/]\s*(\d{4}|\d{2})/.exec(value);
  if (pair) {
    const start = fullYear(pair[1]);
    const end = pair[2].length === 2 ? Math.floor(start / 100) * 100 + Number(pair[2]) : Number(pair[2]);
    return { start, end };
  }
  const single = /\b(\d{4})\b/.exec(value);
  return single ? { start: Number(single[1]), end: Number(single[1]) } : null;
}

// A season sorts by the end of its harvest year (30 June), so the crop shows above the orders of its campaign.
const seasonWhen = years => years ? `${years.end}-06-30` : '';
const newerYears = (a, b) => (b?.end ?? -Infinity) - (a?.end ?? -Infinity) || (b?.start ?? -Infinity) - (a?.start ?? -Infinity);

function payloadOf(raw) {
  let value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch { return null; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

// The first import stored the seasons nested, `campanias: { "22-23": "PASTURA" }`; later imports keep the workbook
// headers, `"CAMPAÑA 22-23": "PASTURA"`. Both give [season, crop text] pairs; only non-blank strings are crop text.
const nestedKey = 'campanias';
const isCampaignHeader = key => fold(key).trim().startsWith('campa');

function seasonCells(payload) {
  const cells = [];
  for (const [key, value] of Object.entries(payload)) {
    if (fold(key).trim() === nestedKey) {
      const nested = payloadOf(value);
      if (nested) for (const [season, crop] of Object.entries(nested)) cells.push([isCampaignHeader(season) ? season.trim().replace(/^\S*\s*/, '') : season, crop]);
    } else if (isCampaignHeader(key)) cells.push([key.trim().replace(/^\S*\s*/, ''), value]);
  }
  return cells.map(([season, crop]) => [season.trim(), typeof crop === 'string' ? crop.trim() : '']).filter(([season, crop]) => season && crop);
}

/**
 * The workbook rotation of the plot, one entry per non-empty season cell of its plot import record ("CAMPAÑA 22-23":
 * "TRIGO/SOJA", or the first import's `campanias: { "22-23": "TRIGO/SOJA" }`), each season once, newest first. A payload
 * that is not a JSON object is skipped, and so is a cell whose value is not text.
 */
export function importedRotations(records, plotId) {
  return (records ?? []).filter(record => record.entityType === 'plot' && record.entityId === plotId).flatMap(record => {
    const payload = payloadOf(record.rawPayloadJson);
    if (!payload) return [];
    const seen = new Set();
    return seasonCells(payload).filter(([season]) => !seen.has(season) && seen.add(season)).map(([season, crop]) => {
      const label = `CAMPAÑA ${season}`;
      return { id: `${record.id}:${label}`, season, label, text: crop, years: seasonYears(season), verified: Boolean(record.verified),
        source: text(record.sourceReference) || null };
    });
  }).sort((a, b) => newerYears(a.years, b.years));
}

const campaignOf = (campaigns, id) => byId(campaigns, id);
const seasonLabel = name => `Campaña ${name}`;

/**
 * One order of the history from its detail; a list summary (no plots or lines, read when its detail is not) gives the same
 * entry without the worked area and products. `badge` marks an imported order no one has verified (S3).
 */
export function orderEntry(order, plotId, refs) {
  const worked = order.plots?.find(row => row.plotId === plotId)?.workedAreaHectares;
  return {
    type: 'order', id: order.id, when: text(order.issuedOn), date: displayDate(order.issuedOn),
    title: orderLabel(byId(refs.firms, order.firmId), order.number), status: order.status, statusLabel: optionLabel(statuses, order.status),
    badge: isImported(order.status) ? importedBadge : null,
    labor: laborLabel(byId(refs.labors, order.laborTypeId)), stage: order.stageId ? byId(refs.stages, order.stageId)?.name ?? 'Sin referencia' : null,
    contractor: byId(refs.contractors, order.contractorId)?.name ?? 'Sin referencia', worked: worked == null ? null : `${formatAmount(worked)} ha`,
    plotCount: order.plots?.length ?? order.plotCount ?? 1,
    products: (order.lines ?? []).map(line => {
      const input = byId(refs.inputs, line.inputId);
      const here = worked == null ? null : lineTotal(line.dosePerHectare, worked);
      return {
        id: line.id, name: input ? productLabel({ inputName: input.commercialName, formulation: input.formulation, mixOrder: input.mixOrder }) : 'Sin referencia',
        dose: `${formatAmount(line.dosePerHectare)} ${displayUnit(`${line.unit}/ha`)}`,
        total: here === null ? null : `${formatAmount(here)} ${displayUnit(line.unit)}`, orderTotal: `${formatAmount(line.total)} ${displayUnit(line.unit)}`,
      };
    }),
  };
}

/** round-density S2: the Nº of an order listing, the number first: "Nº 12 · FIRM" ("Nº 12" without a firm). */
export const orderNumberLabel = (firm, number) => firm?.name ? `Nº ${number} · ${firm.name}` : `Nº ${number}`;

/**
 * round-density S2: the one status pill of an order listing: an imported order shows only "Importada, sin verificar"
 * (its status says the same), any other status its own label.
 */
export const orderStatusPill = status => isImported(status) ? { label: importedBadge, className: 'bo-imported-badge' }
  : { label: optionLabel(statuses, status), className: `bo-status bo-status-${status}` };

/**
 * round-density S2: an order's products (orderEntry) in one short line, the first `max` with their dose and "+N" for the
 * rest; `title` lists them all (the tooltip). Without products, "Sin insumos".
 */
export function orderInputsSummary(products, max = 2) {
  const all = (products ?? []).map(product => `${product.name} ${product.dose}`);
  if (!all.length) return { text: 'Sin insumos', title: '' };
  const rest = all.length - max;
  return { text: `${all.slice(0, max).join(' · ')}${rest > 0 ? ` +${rest}` : ''}`, title: all.join(' · ') };
}

const newestFirst = (a, b) => text(b.issuedOn).localeCompare(text(a.issuedOn)) || b.number - a.number;

/**
 * round-density S2: the rows of the plot's order listing in Buscar lote, newest first, from the order details (a failed
 * read is null). Each cell is one short text; `title` names the order for its print link. A missing stage or worked
 * area is "—".
 */
export function plotOrderRows(details, plotId, refs) {
  return details.filter(Boolean).sort(newestFirst).map(order => {
    const entry = orderEntry(order, plotId, refs);
    const inputs = orderInputsSummary(entry.products);
    const firm = byId(refs.firms, order.firmId);
    return {
      id: entry.id, number: `Nº ${order.number}`, firm: firm?.name || null, numberTitle: orderNumberLabel(firm, order.number), title: entry.title, date: entry.date,
      labor: entry.labor, stage: entry.stage ?? '—', contractor: entry.contractor, worked: entry.worked ?? '—',
      inputs: inputs.text, inputsTitle: inputs.title, status: entry.status, statusLabel: entry.statusLabel, badge: entry.badge,
      pill: orderStatusPill(entry.status),
    };
  });
}

/** round-density S16: the List/Cards choice of the notebook's plot index is stored under this section key. */
export const notebookPlotsSection = 'notebook-plots';

/**
 * round-density S5: one plot of the notebook index: code ("—" without one), name, "field · client" and the area (null
 * without one), each shown on one line; `title` is the whole row (the tooltip of a cut text).
 */
export function notebookPlotRow({ plot, field, client }) {
  const code = text(plot.code).trim();
  const place = [field?.name ?? 'Campo sin referencia', client?.name ?? 'Cliente sin referencia'].join(' · ');
  const hasArea = plot.areaHectares !== null && plot.areaHectares !== undefined && plot.areaHectares !== '';
  const area = hasArea ? plotAreaLabel(plot.areaHectares) : null;
  return { id: plot.id, code: code || '—', name: text(plot.name), place, area, title: [code, plot.name, place, area].filter(Boolean).join(' · ') };
}

function cropEntry(row, refs) {
  const campaign = campaignOf(refs.campaigns, row.campaignId);
  return {
    type: 'crop', id: row.id, when: seasonWhen(seasonYears(campaign?.name)), title: byId(refs.crops, row.cropId)?.name ?? 'Sin referencia',
    season: campaign ? seasonLabel(campaign.name) : 'Campaña sin referencia',
    details: [`${Number(row.position)}.º cultivo`, optionLabel(roles, row.role), text(row.variety).trim() || null].filter(Boolean),
    yields: [row.grainYieldKgHa != null && `Grano ${formatNumber(Number(row.grainYieldKgHa))} kg/ha`,
      row.forageBiomassKgHa != null && `Biomasa ${formatNumber(Number(row.forageBiomassKgHa))} kg/ha`].filter(Boolean),
  };
}

function soilEntry(row, refs) {
  const campaign = campaignOf(refs.campaigns, row.campaignId);
  return {
    type: 'soil', id: row.id, when: text(row.sampledOn), date: displayDate(row.sampledOn),
    title: row.laboratoryId ? byId(refs.labs, row.laboratoryId)?.name ?? 'Laboratorio sin referencia' : 'Sin laboratorio',
    season: campaign ? seasonLabel(campaign.name) : null, method: optionLabel(samplingMethods, row.samplingMethod),
    results: soilHighlights(row, Infinity),
  };
}

const rotationEntry = rotation => ({
  type: 'rotation', id: rotation.id, when: seasonWhen(rotation.years), title: rotation.text, season: seasonLabel(rotation.season),
  source: rotation.source, verified: rotation.verified,
});

const typeRank = Object.fromEntries(entryTypes.map((type, rank) => [type.key, rank]));

/**
 * The plot's history, newest first: the orders that include the plot (by issue date), its crops (at the end of their
 * campaign, the later crop first), its soil analyses (by sampling date) and the imported rotations (at the end of their
 * season). Entries without a date go last. `refs` resolves names: firms, labors, stages, contractors, inputs, campaigns,
 * crops and labs.
 */
export function notebookTimeline({ plotId, orders = [], plotCrops = [], soilAnalyses = [], rotations = [], refs = {} }) {
  const entries = [
    ...orders.filter(order => order?.plots?.some(row => row.plotId === plotId)).map(order => ({ entry: orderEntry(order, plotId, refs), order: order.number })),
    ...plotCrops.map(row => ({ entry: cropEntry(row, refs), order: Number(row.position) })),
    ...soilAnalyses.map(row => ({ entry: soilEntry(row, refs), order: 0 })),
    ...rotations.map(rotation => ({ entry: rotationEntry(rotation), order: 0 })),
  ];
  return entries.sort((a, b) => Number(!a.entry.when) - Number(!b.entry.when) || b.entry.when.localeCompare(a.entry.when)
    || typeRank[a.entry.type] - typeRank[b.entry.type] || b.order - a.order).map(item => item.entry);
}

const newestOrder = (a, b) => text(b.issuedOn).localeCompare(text(a.issuedOn)) || b.number - a.number;
/** The statuses of an order already done: completed here or imported from the workbook (S3). */
const doneStatuses = new Set(['realizada', 'importada']);

/**
 * The plot today (S2): `crop` is the crops of its newest campaign ('recorded'), or the imported rotation when its season
 * is newer than every recorded campaign ('imported', with `verified`); `lastDone` the newest realizada or importada order
 * (S3); `pending` the emitida orders, newest first; `soil` the newest soil analysis. The orders are the plot's list
 * `summaries` (already narrowed to the plot) when given, else the loaded details that include the plot.
 */
export function currentState({ plotId, plotCrops = [], campaigns = [], crops = [], rotations = [], orders = [], summaries, soilAnalyses = [] }) {
  const recorded = plotCrops.map(row => ({ row, campaign: campaignOf(campaigns, row.campaignId) }))
    .map(item => ({ ...item, years: seasonYears(item.campaign?.name) }))
    .sort((a, b) => newerYears(a.years, b.years) || text(b.campaign?.name).localeCompare(text(a.campaign?.name)));
  const latest = recorded[0];
  const rotation = rotations[0];
  let crop = null;
  if (rotation && (!latest || (rotation.years && newerYears(latest.years, rotation.years) > 0))) {
    crop = { source: 'imported', season: seasonLabel(rotation.season), crops: [rotation.text], details: [], verified: rotation.verified };
  } else if (latest) {
    const same = recorded.filter(item => item.row.campaignId === latest.row.campaignId).sort((a, b) => Number(a.row.position) - Number(b.row.position));
    crop = { source: 'recorded', season: latest.campaign ? seasonLabel(latest.campaign.name) : 'Campaña sin referencia',
      crops: same.map(item => byId(crops, item.row.cropId)?.name ?? 'Sin referencia'),
      details: same.map(item => text(item.row.variety).trim()).filter(Boolean) };
  }
  const own = (summaries ?? orders.filter(order => order?.plots?.some(row => row.plotId === plotId))).filter(Boolean).sort(newestOrder);
  const soil = [...soilAnalyses].sort((a, b) => text(b.sampledOn).localeCompare(text(a.sampledOn)))[0] ?? null;
  return { crop, lastDone: own.find(order => doneStatuses.has(order.status)) ?? null, pending: own.filter(order => order.status === 'emitida'), soil };
}

/** The stamp's note when the current crop is workbook text no one has verified (S2). */
export const stampUnverified = 'Importado · sin verificar';

/** A campaign or season label in the stamp's short form: "Campaña 2026/27" and "Campaña 26-27" are "26-27"; null without years. */
export function campaignShort(label) {
  const years = seasonYears(label);
  if (!years) return null;
  if (years.start === years.end) return String(years.start);
  const two = year => String(year % 100).padStart(2, '0');
  return `${two(years.start)}-${two(years.end)}`;
}

/**
 * The round stamp of the plot page (S2): the current crop's campaign, and "Importado · sin verificar" when that crop is
 * unverified workbook text, else the status label of the newest loaded order.
 */
export function plotStamp({ crop, latestOrder }) {
  const unverified = crop?.source === 'imported' && !crop.verified;
  return { campaign: crop ? campaignShort(crop.season) : null, note: unverified ? stampUnverified : latestOrder?.statusLabel ?? null };
}

/** The "Estado" fact: the issued orders still pending and the date of the last done one, realizada unless `lastLabel` says. */
export function orderStatusSummary({ pending, lastDone, lastLabel = 'realizada' }) {
  const open = !pending ? 'Sin órdenes pendientes' : pending === 1 ? '1 orden pendiente' : `${pending} órdenes pendientes`;
  return lastDone ? `${open} · última ${lastLabel} ${lastDone}` : open;
}

/**
 * A name split after each underscore, hyphen or slash, so the screen offers a line break there (<wbr>) besides the
 * spaces, and never breaks inside a word (S3): "AGROPECUARIA_EL_REFUGIO" is ["AGROPECUARIA_", "EL_", "REFUGIO"].
 */
export function breakParts(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return [];
  return String(value).match(/[^_\-/]*[_\-/]|[^_\-/]+$/g) ?? [];
}

/** Order details read per step; "Ver más" reads the next batch. */
export const orderBatchSize = 20;

/** The next candidates whose detail to read, after the `loaded` first ones. */
export const nextOrderBatch = (candidates, loaded, size = orderBatchSize) => candidates.slice(loaded, loaded + size);

/**
 * The orders "Estado actual" shows whole whose detail the first batch does not read (S3): the last realizada or importada
 * one and the newest emitida one, from the plot's summaries.
 */
export function pinnedOrders(summaries, size = orderBatchSize) {
  const first = new Set(nextOrderBatch(summaries, 0, size).map(row => row.id));
  const now = currentState({ summaries });
  return [now.lastDone, now.pending[0]].filter(row => row && !first.has(row.id));
}

/**
 * The plot's order loader (session-theme-fields S1): `candidates` (the plot's summaries, undefined until the list
 * answers), `total` (its X-Total-Count, else the candidates), the details read so far, how many candidates were `checked`
 * and how many of those reads `failed`; `pinned` the details of the current state's orders read outside the batches (S3).
 * Every path ends with busy false: a failed list or batch sets `error`, and a failed detail read still counts as checked.
 */
export const plotOrdersIdle = { candidates: undefined, total: 0, details: [], pinned: [], checked: 0, failed: 0, busy: false, error: '' };

export function plotOrdersReducer(state, action) {
  switch (action.type) {
    case 'start': return { ...plotOrdersIdle, busy: true };
    case 'candidates': return { ...state, candidates: action.candidates, total: action.total ?? action.candidates.length, busy: action.candidates.length > 0 };
    case 'pinned': return { ...state, pinned: [...state.pinned, ...action.details.filter(Boolean)] };
    case 'more': return { ...state, busy: true, error: '' };
    case 'batch': {
      const read = action.details.filter(Boolean);
      return { ...state, details: [...state.details, ...read], checked: state.checked + action.details.length,
        failed: state.failed + action.details.length - read.length, busy: false };
    }
    case 'failed': return { ...state, busy: false, error: action.error, checked: state.checked + (action.batch ?? 0) };
    default: return state;
  }
}

/**
 * What the notebook shows of the loader: `loading` while the orders are still on their way, `settled` once they ended in
 * data, none or an error, `noData` when nothing could be read (an error, or every detail read failed) and the count of
 * candidates not checked yet ("Ver más").
 */
export function plotOrdersStatus(state) {
  const arrived = state.candidates !== undefined && (state.checked > 0 || !state.busy);
  const settled = arrived || Boolean(state.error);
  return {
    loading: state.busy && !settled,
    settled,
    noData: Boolean(state.error) || (state.checked > 0 && state.failed === state.checked),
    unchecked: state.candidates ? state.candidates.length - state.checked : 0,
  };
}

/** The query param of the deep link /cuaderno?lote=<plotId>. */
export const plotParam = 'lote';

/** The plot id of a location search ("?lote=…"), trimmed; null when absent or blank. */
export function plotIdFromSearch(search) {
  const value = new URLSearchParams(text(search)).get(plotParam)?.trim();
  return value || null;
}

/** The location search with `lote` set to the plot id (or removed when null), keeping the other params; '' when empty. */
export function searchWithPlot(search, plotId) {
  const params = new URLSearchParams(text(search));
  if (plotId) params.set(plotParam, plotId); else params.delete(plotParam);
  const query = params.toString();
  return query ? `?${query}` : '';
}
