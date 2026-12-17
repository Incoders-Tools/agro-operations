'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { apiPage } from './api.mjs';
import { sectionDescriptions } from './descriptions.mjs';
import { Field } from './field.jsx';
import { listViewClass, useSectionLayout, ViewToggle } from './layout-controls.jsx';
import { provenanceEntityTypes, provenanceQuery } from './lifecycle.mjs';
import { Select } from './providers.jsx';
import { Busy, SectionHeader, usePending } from './records.jsx';
import { optionLabel } from './schema.mjs';
import { orderPagesIdle, orderPagesReducer, orderPagesView } from './work-orders.mjs';

// Procedencia (odd/tasks/round-polish-delete-notebook.md, S12): which workbook row each imported record came from and
// whether someone verified it. Read only, on the full width of the page. The API pages it newest first (limit 100); like
// the OT list, "Mostrando N de T" and "Cargar más" append the next page, and the search (sent 300 ms after the last
// keystroke) or the entity filter start again from the first page. A failed request ends the loader and shows its message.
export default function ProvenanceSection({ identity }) {
  const [pages, dispatchPages] = useReducer(orderPagesReducer, orderPagesIdle);
  const paging = orderPagesView(pages);
  const [filters, setFilters] = useState({ q: '', entityType: '' });
  const [term, setTerm] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loading, track] = usePending();
  const request = useRef(0);
  const { view, setView } = useSectionLayout('import-records');

  // Only the latest request updates the list, so a slow earlier search (or page) cannot overwrite a newer one.
  const load = useCallback(() => track((async () => {
    const current = ++request.current;
    dispatchPages({ type: 'load' });
    try {
      const { data, total } = await apiPage(provenanceQuery({ ...filters, offset: 0 }));
      if (current === request.current) { dispatchPages({ type: 'page', rows: data, total, offset: 0 }); setError(''); }
    } catch (cause) { if (current === request.current) { dispatchPages({ type: 'failed' }); setError(cause.message); } }
    finally { if (current === request.current) setLoaded(true); }
  })()), [filters, track]);
  async function loadMore() {
    const current = ++request.current;
    const offset = paging.nextOffset;
    dispatchPages({ type: 'more' });
    try {
      const { data, total } = await apiPage(provenanceQuery({ ...filters, offset }));
      if (current === request.current) dispatchPages({ type: 'page', rows: data, total, offset });
    } catch (cause) { if (current === request.current) { dispatchPages({ type: 'failed' }); setError(cause.message); } }
  }
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const timer = setTimeout(() => setFilters(current => current.q === term ? current : { ...current, q: term }), 300);
    return () => clearTimeout(timer);
  }, [term]);

  const rows = pages.rows;
  const filtered = filters.q.trim() || filters.entityType;
  return <>
    <SectionHeader identity={identity} title="Procedencia" description={sectionDescriptions['import-records']} count={loaded ? paging.total : undefined} />
    {error && <p className="bo-error" role="alert">{error}</p>}
    <section className="bo-list bo-provenance" aria-label="Listado de procedencia">
      <div className="bo-section-head"><h2>Registros</h2><div>
        <button type="button" disabled={loading} onClick={() => { setError(''); load(); }}>Actualizar</button>
        <ViewToggle id="bo-view-import-records" view={view} onChange={setView} /></div></div>
      <div className="bo-filters bo-provenance-filters">
        <Field id="bo-provenance-q" label="Buscar" optional hint="Hoja, fila o texto de la fila importada.">{hintId =>
          <input id="bo-provenance-q" type="search" value={term} aria-describedby={hintId} onChange={event => setTerm(event.target.value)} />}</Field>
        <Select id="bo-provenance-type" label="Tipo de registro" required={false} value={filters.entityType} options={provenanceEntityTypes} placeholder="Todos"
          onChange={entityType => setFilters(current => ({ ...current, entityType }))} />
      </div>
      <Busy ready={loaded} busy={loading} label="Cargando procedencia…">
        {!rows.length ? <p className="bo-empty">{filtered ? 'Ningún registro coincide con la búsqueda o el filtro.' : 'Aún no hay registros importados.'}</p> :
          <ul className={listViewClass(view, 'bo-provenance-list')}>{rows.map(row => <li key={row.id}>
            <div className="bo-row"><strong>{optionLabel(provenanceEntityTypes, row.entityType)} · {row.sourceReference}</strong>
              <small>{row.verified ? 'Verificado' : 'Importado, sin verificar'}</small></div></li>)}</ul>}
        {rows.length > 0 && <div className="bo-wo-paging" id="bo-provenance-paging">
          <p className="bo-list-note" id="bo-provenance-count" role="status">{paging.label}</p>
          {paging.hasMore && <button type="button" id="bo-provenance-more" disabled={pages.more} onClick={loadMore}>{pages.more ? 'Cargando…' : 'Cargar más'}</button>}
        </div>}
      </Busy>
    </section>
  </>;
}
