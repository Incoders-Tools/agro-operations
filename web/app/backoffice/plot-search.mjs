// "Buscar lote" (odd/tasks/fit-screens-lot-search.md, S8): pure helpers of the mobile plot search. Every plot is loaded
// once with its field and client, then filtered on the device as the user types; the plot detail reads its crops, soil
// analyses and recent work orders.

import { formatNumber } from './analyses.mjs';
import { fold, optionLabel, roles } from './schema.mjs';
import { displayUnit } from './units.mjs';

/** Most result cards shown at once; past it the screen asks to refine the search. */
export const searchLimit = 50;

const text = value => value == null ? '' : String(value);
const byText = (a, b) => text(a).localeCompare(text(b), 'es', { sensitivity: 'base', numeric: true });

/**
 * One entry per plot with its field and client (null when missing) and the folded text the search runs on, sorted by
 * client, field, code (plots without a code last) and name.
 */
export function plotSearchIndex({ clients, fields, plots }) {
  const fieldById = new Map(fields.map(field => [field.id, field]));
  const clientById = new Map(clients.map(client => [client.id, client]));
  return plots.map(plot => {
    const field = fieldById.get(plot.fieldId) ?? null;
    const client = field ? clientById.get(field.clientId) ?? null : null;
    return { plot, field, client, code: fold(plot.code).trim(), haystack: [plot.code, plot.name, field?.name, client?.name].map(fold).join('\n') };
  }).sort((a, b) => byText(a.client?.name, b.client?.name) || byText(a.field?.name, b.field?.name)
    || Number(!a.plot.code) - Number(!b.plot.code) || byText(a.plot.code, b.plot.code) || byText(a.plot.name, b.plot.name));
}

/**
 * The entries matching every word of the term in the plot code, plot name, field name or client name, ignoring case
 * and accents: an exact code first, then a code that starts with the term, then the index order. `total` counts every
 * match; `more` says the list stopped at the limit. An empty term lists every plot.
 */
export function searchPlots(index, term, limit = searchLimit) {
  const needle = fold(term).trim();
  const words = needle.split(/\s+/).filter(Boolean);
  const rank = entry => !needle ? 2 : entry.code === needle ? 0 : entry.code.startsWith(needle) ? 1 : 2;
  const matches = index.filter(entry => words.every(word => entry.haystack.includes(word)))
    .map((entry, order) => ({ entry, order, rank: rank(entry) }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order).map(item => item.entry);
  return { results: matches.slice(0, limit), total: matches.length, more: matches.length > limit };
}

/** The plot area as "1.234,25 ha" (es-AR, up to 4 decimals). */
export const plotAreaLabel = area => area === null || area === undefined || area === '' ? 'Sin superficie' : `${formatNumber(Number(area), 4)} ha`;

const nameOf = (rows, id) => rows.find(row => row.id === id)?.name ?? 'Sin referencia';

/** The plot's crops per campaign, newest campaign first and by position, with use, variety and the recorded yields. */
export function plotCropLines(plotCrops, campaigns, crops) {
  return plotCrops.map(row => ({
    id: row.id, campaign: nameOf(campaigns, row.campaignId), position: Number(row.position), crop: nameOf(crops, row.cropId),
    role: optionLabel(roles, row.role), variety: text(row.variety).trim() || null,
    yields: [row.grainYieldKgHa != null && `Grano ${formatNumber(Number(row.grainYieldKgHa))} kg/ha`,
      row.forageBiomassKgHa != null && `Biomasa ${formatNumber(Number(row.forageBiomassKgHa))} kg/ha`].filter(Boolean),
  })).sort((a, b) => byText(b.campaign, a.campaign) || a.position - b.position);
}

/** A few results of one soil analysis as "Parámetro valor unidad": plot averages first, a station result names it. */
export function soilHighlights(analysis, max = 4) {
  const results = [...(analysis?.results ?? [])].map((row, order) => ({ row, order }))
    .sort((a, b) => Number(Boolean(a.row.station)) - Number(Boolean(b.row.station)) || a.order - b.order).map(item => item.row);
  return results.slice(0, max).map(row => [text(row.parameter).trim(), formatNumber(Number(row.value)), displayUnit(row.unit),
    row.station ? `(${row.station})` : ''].filter(Boolean).join(' '));
}

/** round-density S19: the List/Cards choice of a plot's order listing is stored under this section key. */
export const plotOrdersSection = 'plot-orders';

/** The text the work order list is searched with: the plot code, else its name. */
export const orderSearchTerm = plot => text(plot.code).trim() || text(plot.name).trim();

/** Most order details read to confirm which recent orders include the plot. */
export const orderDetailLimit = 8;

/**
 * Orders from the list that can include the plot: issued by one of the client's firms with a plot in the plot's field,
 * in the list order (newest first), at most `limit`.
 */
export function orderCandidates(summaries, { firmIds, fieldId }, limit = orderDetailLimit) {
  const firms = new Set(firmIds);
  return summaries.filter(row => firms.has(row.firmId) && (row.fieldIds ?? []).includes(fieldId)).slice(0, limit);
}

/** The order details (a failed read is null) that include the plot. */
export const ordersWithPlot = (details, plotId) => details.filter(order => order?.plots?.some(row => row.plotId === plotId));
