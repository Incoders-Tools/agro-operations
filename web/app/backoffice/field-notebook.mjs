// "Cuaderno de campo" (odd/tasks/field-notebook.md, S1-S4): pure helpers of the plot notebook at /cuaderno. The plot's
// current state and one newest-first history built from its work orders, crops per campaign, soil analyses and the
// season cells the workbook import kept in the plot's provenance record; plus the `lote` query param of the deep link.

import { formatNumber, samplingMethods } from './analyses.mjs';
import { soilHighlights } from './plot-search.mjs';
import { fold, optionLabel, roles } from './schema.mjs';
import { displayUnit } from './units.mjs';
import { displayDate, formatAmount, laborLabel, lineTotal, orderLabel, productLabel, statuses } from './work-orders.mjs';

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

/**
 * The workbook rotation of the plot, one entry per non-empty "CAMPA…" cell of its plot import record ("CAMPAÑA 22-23":
 * "TRIGO/SOJA"), newest season first. A payload that is not a JSON object is skipped.
 */
export function importedRotations(records, plotId) {
  return (records ?? []).filter(record => record.entityType === 'plot' && record.entityId === plotId).flatMap(record => {
    const payload = payloadOf(record.rawPayloadJson);
    if (!payload) return [];
    return Object.entries(payload).filter(([key, value]) => fold(key).trim().startsWith('campa') && text(value).trim()).map(([key, value]) => ({
      id: `${record.id}:${key}`, season: key.trim().replace(/^\S*\s*/, '').trim() || key.trim(), label: key.trim(), text: text(value).trim(),
      years: seasonYears(key), verified: Boolean(record.verified), source: text(record.sourceReference) || null,
    }));
  }).sort((a, b) => newerYears(a.years, b.years));
}

const campaignOf = (campaigns, id) => byId(campaigns, id);
const seasonLabel = name => `Campaña ${name}`;

function orderEntry(order, plotId, refs) {
  const worked = order.plots.find(row => row.plotId === plotId)?.workedAreaHectares;
  return {
    type: 'order', id: order.id, when: text(order.issuedOn), date: displayDate(order.issuedOn),
    title: orderLabel(byId(refs.firms, order.firmId), order.number), status: order.status, statusLabel: optionLabel(statuses, order.status),
    labor: laborLabel(byId(refs.labors, order.laborTypeId)), stage: order.stageId ? byId(refs.stages, order.stageId)?.name ?? 'Sin referencia' : null,
    contractor: byId(refs.contractors, order.contractorId)?.name ?? 'Sin referencia', worked: worked == null ? null : `${formatAmount(worked)} ha`,
    plotCount: order.plots.length,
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

/**
 * The plot today (S2): `crop` is the crops of its newest campaign ('recorded'), or the imported rotation when its season
 * is newer than every recorded campaign ('imported', with `verified`); `lastDone` the newest completed order; `pending`
 * the issued orders, newest first; `soil` the newest soil analysis. Only the given (loaded) orders are considered.
 */
export function currentState({ plotId, plotCrops = [], campaigns = [], crops = [], rotations = [], orders = [], soilAnalyses = [] }) {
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
  const own = orders.filter(order => order?.plots?.some(row => row.plotId === plotId)).sort(newestOrder);
  const soil = [...soilAnalyses].sort((a, b) => text(b.sampledOn).localeCompare(text(a.sampledOn)))[0] ?? null;
  return { crop, lastDone: own.find(order => order.status === 'realizada') ?? null, pending: own.filter(order => order.status === 'emitida'), soil };
}

/** Order details read per step; "Ver más" reads the next batch. */
export const orderBatchSize = 20;

/** The next candidates whose detail to read, after the `loaded` first ones. */
export const nextOrderBatch = (candidates, loaded, size = orderBatchSize) => candidates.slice(loaded, loaded + size);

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
