// Deactivate, reactivate and delete (odd/tasks/round-polish-delete-notebook.md, S8 and L3), the inactive records in lists
// and pickers, and the paged Procedencia requests (S12). Pure, so node:test can load it; record-actions.jsx renders it.

/** Master and catalog records: "Dar de baja" / "Reactivar" (reversible, history kept) and "Eliminar" while unreferenced. */
export const deactivatableEntities = [
  'clients', 'commercial-firms', 'fields', 'plots', 'inputs', 'contractors', 'labor-types', 'stages', 'crops', 'campaigns', 'providers',
  'provider-contacts', 'recipes', 'staff',
];
/** Dependent records without history of their own: only "Eliminar". */
export const deleteOnlyEntities = ['soil-analyses', 'seed-analyses', 'plot-crops', 'plot-campaign-areas', 'recipe-lines', 'quote-comparisons', 'quotes'];

const deactivatable = new Set(deactivatableEntities);
const deleteOnly = new Set(deleteOnlyEntities);

/** A record the API flagged inactive; a record without the flag counts as active. */
export const isInactive = row => row?.active === false;

/**
 * The secondary actions of an edit form: [{ action, label, danger }]. None for a new record or an entity without them
 * (work orders keep their cancel flow; prices and accounts their own).
 */
export function recordActions(entity, record) {
  if (!record?.id) return [];
  const remove = { action: 'delete', label: 'Eliminar', danger: true };
  if (deleteOnly.has(entity)) return [remove];
  if (!deactivatable.has(entity)) return [];
  return [isInactive(record) ? { action: 'reactivate', label: 'Reactivar', danger: false } : { action: 'deactivate', label: 'Dar de baja', danger: false }, remove];
}

const confirmations = {
  delete: name => ({ title: `¿Eliminar ${name}?`, text: 'Esta acción no se puede deshacer.', confirm: 'Eliminar', danger: true }),
  deactivate: name => ({
    title: `¿Dar de baja ${name}?`, text: 'Dejará de ofrecerse al cargar datos nuevos; su historia se conserva.', confirm: 'Dar de baja', danger: false,
  }),
  reactivate: name => ({ title: `¿Reactivar ${name}?`, text: 'Volverá a ofrecerse al cargar datos nuevos.', confirm: 'Reactivar', danger: false }),
};

/** The words of the confirmation dialog of one action on the record named `name`. */
export const confirmation = (action, name) => ({ ...confirmations[action](name), cancel: 'Cancelar' });

/** The API request of one action: PUT /<entity>/<id>/active with { active, revision }, or DELETE with ?revision=. */
export function lifecycleRequest(entity, record, action) {
  const base = `${entity}/${encodeURIComponent(record.id)}`;
  if (action === 'delete') return { path: `${base}?revision=${record.revision}`, method: 'DELETE', body: undefined };
  return { path: `${base}/active`, method: 'PUT', body: { active: action === 'reactivate', revision: record.revision } };
}

const notices = { delete: 'Se eliminó', deactivate: 'Se dio de baja', reactivate: 'Se reactivó' };

/** The status message after an action succeeded. */
export const lifecycleNotice = (action, name) => `${notices[action]} ${name}.`;

export const inactiveBadge = 'De baja';
export const showInactiveLabel = 'Mostrar dados de baja';

/** The rows a list shows: the active ones, and the inactive ones too when the user asked for them. */
export const visibleRows = (rows, showInactive) => showInactive ? rows : rows.filter(row => !isInactive(row));

/**
 * The records a picker offers for a new reference: the active ones, plus `keep` (an id or a list of ids), the references
 * the edited record already has, so an edit shows them and can be saved unchanged.
 */
export function pickable(rows, keep = []) {
  const kept = new Set((Array.isArray(keep) ? keep : [keep]).filter(Boolean));
  return (rows ?? []).filter(row => !isInactive(row) || kept.has(row.id));
}

/** A picker label, marked "(de baja)" for a kept inactive record. */
export const pickerLabel = (label, row) => isInactive(row) ? `${label} (de baja)` : label;

/**
 * Whether each list shows its inactive records: per list key, only for the browser session (sessionStorage), never in the
 * user's stored preferences. `storage` is null on the server or when the browser refuses it; then it starts off.
 */
export function createSessionToggle(storage) {
  const prefix = 'terra-ia.show-inactive.';
  const memory = new Map();
  const listeners = new Set();
  const get = key => {
    if (memory.has(key)) return memory.get(key);
    try { return storage?.getItem(prefix + key) === 'true'; } catch { return false; }
  };
  return {
    get,
    set(key, value) {
      memory.set(key, Boolean(value));
      try { storage?.setItem(prefix + key, String(Boolean(value))); } catch { /* the session value stays in memory */ }
      listeners.forEach(listener => listener());
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

// S12: Procedencia

/** Records per page of Procedencia; "Cargar más" reads the next one, like the OT list. */
export const provenancePageSize = 100;

/** The entity filter of Procedencia: the types the importers trace. */
export const provenanceEntityTypes = [
  ['client', 'Cliente'], ['field', 'Campo'], ['plot', 'Lote'], ['contractor', 'Contratista'], ['input', 'Insumo'], ['work_order', 'Orden de trabajo'],
].map(([value, label]) => ({ value, label }));

/** One page of the provenance list: the search (trimmed, left out when blank) and the entity type only when set. */
export function provenanceQuery({ q, entityType, offset = 0, limit = provenancePageSize } = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const term = String(q ?? '').trim();
  if (term) params.set('q', term);
  if (entityType) params.set('entityType', entityType);
  return `import-records?${params}`;
}

/** The import records of one plot, which the field notebook reads for the workbook rotation. */
export const plotImportsPath = plotId => `import-records?entityType=plot&entityId=${encodeURIComponent(plotId)}`;
