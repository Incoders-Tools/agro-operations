// Sidebar navigation (S1 menu round): the pinned primary sections, then collapsible groups. To add a section, add its
// key here and a case in workspace.jsx renderSection. The pinned set follows business use until usage is measured.
// Collapsible groups behave as an accordion (S2): at most one group is open, so the full menu fits without a
// scrollbar. State is {} to follow the active section's group, { open: groupKey } for the group the user opened, or
// { open: null } when the user closed every group.

import { canManageAccounts } from './accounts.mjs';
import { businessDocs } from './business/document.mjs';
import { entities } from './schema.mjs';

const entity = key => ({ key, title: entities[key].title });

/** The section shown right after logging in (and after logging out and in again). */
export const landingSection = 'work-orders';

const entryLandings = { lotes: 'plot-search', cuaderno: 'field-notebook' };

/**
 * The page a session starts on per entry route (S8, field-notebook S1): /lotes opens Buscar lote; /cuaderno, Cuaderno de
 * campo; /backoffice, Órdenes de trabajo.
 */
export const landingFor = entry => entryLandings[entry] ?? landingSection;

// An item with `href` is a link to its own full page (notebook-look S2: the notebook opens at /cuaderno, outside the shell).
// Tablero (round-density S22) follows the notebook: both read a plot's history.
export const navigationPinned = [
  { key: 'work-orders', title: 'Órdenes de trabajo' }, { key: 'plot-search', title: 'Buscar lote' },
  { key: 'field-notebook', title: 'Cuaderno de campo', href: '/cuaderno' }, { key: 'dashboard', title: 'Tablero' }, entity('clients'), entity('inputs'),
];

// Planning and audit titles repeat generic.jsx genericGroups, which a node test cannot import. Contratistas sits in
// Catálogos (round-density S20: new ones are rare and seldom edited) and Comparación de presupuestos opens Planificación (S18).
export const navigationGroups = [
  { key: 'catalogs', title: 'Catálogos', items: [...['providers', 'contractors', 'labor-types', 'stages', 'crops', 'campaigns'].map(entity),
    { key: 'soil-analyses', title: 'Análisis de suelo' }, { key: 'seed-analyses', title: 'Análisis de semillas' }] },
  { key: 'planning', title: 'Planificación', items: [{ key: 'quote-comparisons', title: 'Comparación de presupuestos' },
    { key: 'plot-campaign-areas', title: 'Superficie por campaña' }, { key: 'recipes', title: 'Recetas' }, { key: 'recipe-lines', title: 'Líneas de receta' }] },
  { key: 'audit', title: 'Auditoría', items: [{ key: 'import-records', title: 'Procedencia' }] },
  { key: 'administration', title: 'Administración', items: [{ key: 'staff', title: 'Personal' }] },
  // The business reference documents, rendered from docs/business.
  { key: 'documentation', title: 'Documentación', items: Object.entries(businessDocs).map(([key, title]) => ({ key, title })) },
];

// railway-staging S2: Administración › Usuarios shows only to an administrator account (accounts.mjs canManageAccounts).
const usersItem = { key: 'users', title: 'Usuarios' };
const withUsers = navigationGroups.map(group => group.key === 'administration' ? { ...group, items: [...group.items, usersItem] } : group);

/** The groups the identity sees: every group, with Usuarios only for an administrator account. */
export const navigationGroupsFor = identity => canManageAccounts(identity) ? withUsers : navigationGroups;

/** The group holding a section; undefined for a pinned section or one outside the menu. */
export const groupOf = section => withUsers.find(group => group.items.some(item => item.key === section))?.key;

/** The menu title of a section, '' when it is not in the menu. */
export const sectionTitle = section => [...navigationPinned, ...withUsers.flatMap(group => group.items)].find(item => item.key === section)?.title ?? '';

export const menuStorageKey = 'terra-ia.backoffice.menu';

/** The stored state from localStorage text; anything but { open: <group key> } or { open: null } is dropped. */
export function readMenuState(raw) {
  let value;
  try { value = JSON.parse(raw); } catch { return {}; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return typeof value.open === 'string' || value.open === null ? { open: value.open } : {};
}

/** The single open group: the one the user opened (null: none), else the active section's group. */
const openGroup = (state, active) => 'open' in state ? state.open : active;
export const groupOpen = (state, group, active) => Boolean(group) && openGroup(state, active) === group;

/**
 * { type: 'toggle', group, active } opens a group and closes the others, or closes the open group (the active
 * section's too), leaving all closed. { type: 'navigate', group } opens only the new section's group. { type: 'load',
 * state } replaces the state with the stored one. Unchanged state is returned as is.
 */
export function menuReducer(state, action) {
  if (action.type === 'load') return action.state;
  if (action.type === 'navigate') return state.open === action.group ? state : { open: action.group };
  if (action.type === 'toggle') return groupOpen(state, action.group, action.active) ? { open: null } : { open: action.group };
  return state;
}

// S1: the sidebar collapses to an icon rail; the choice is remembered per browser.
export const railStorageKey = 'terra-ia.backoffice.rail';

/** Whether the stored text turns the rail on: only a stored JSON true does. */
export function readRailState(raw) {
  try { return JSON.parse(raw) === true; } catch { return false; }
}

/**
 * The focus trap of the menu drawer on phones and tablets (notebook-look S1): the index of the control Tab (or
 * Shift+Tab, `backwards`) moves to from the control at `index` of `count`, when it would leave the drawer; null when the
 * browser's own step stays inside. An index of -1 (focus outside the drawer) enters at the first or the last control.
 */
export function drawerFocusIndex(index, count, backwards) {
  if (count <= 0) return null;
  if (index < 0) return backwards ? count - 1 : 0;
  if (backwards) return index === 0 ? count - 1 : null;
  return index === count - 1 ? 0 : null;
}
