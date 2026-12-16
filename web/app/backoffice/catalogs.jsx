'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api.mjs';
import { sectionDescriptions } from './descriptions.mjs';
import { InputPrices } from './providers.jsx';
import { PanelShowButton, usePanelLayout } from './layout-controls.jsx';
import { Busy, editorTitle, RecordForm, RecordList, SectionHeader, usePending } from './records.jsx';
import { entities, websiteHref } from './schema.mjs';

// A contractor row: its summary plus the website as an external link when it is a web address.
function contractorDetail(row) {
  const summary = entities.contractors.detail(row);
  const href = websiteHref(row.website);
  if (!row.website) return summary;
  const site = href ? <a href={href} target="_blank" rel="noopener">{row.website}</a> : row.website;
  return <>{summary && `${summary} · `}{site}</>;
}
const details = { contractors: contractorDetail };

// A flat catalog (contractors, inputs, labors, stages, crops, campaigns): list plus create/edit form, which the user can
// hide (round-density S14); editing a record shows it for that edit.
export default function CatalogSection({ entity, identity }) {
  const meta = entities[entity];
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loading, track] = usePending();

  const load = useCallback(() => {
    setError('');
    return track(api(entity).then(setRows).catch(cause => setError(cause.message))).finally(() => setLoaded(true));
  }, [entity, track]);
  useEffect(() => { load(); }, [load]);
  const panel = usePanelLayout(entity, { editing: Boolean(editing) });

  function reset() { setEditing(null); setFormKey(key => key + 1); }
  const form = <RecordForm key={`${editing?.id ?? 'new'}-${formKey}`} entity={entity} record={editing} csrfToken={identity.csrfToken}
    onCancel={editing ? reset : undefined} onSaved={() => { reset(); load(); }} panel={panel} />;
  // An edited input also shows its latest reference price per provider (S3), under the form.
  return <>
    <SectionHeader identity={identity} title={meta.title} description={sectionDescriptions[entity]} count={loaded ? rows.length : undefined} />
    {error && <p className="bo-error" role="alert">{error}</p>}
    <Busy ready={loaded} busy={loading} label={`Cargando ${meta.title.toLowerCase()}…`} className={panel.columns}>
      <RecordList entity={entity} rows={meta.sort ? meta.sort(rows) : rows} searchable={Boolean(meta.search)} onRefresh={load} detail={details[entity]}
        actions={<PanelShowButton panel={panel} label={editorTitle(entity, null)} />}
        onEdit={row => { setEditing(row); setFormKey(key => key + 1); }} selectedId={editing?.id}
        empty={`Aún no hay ${meta.title.toLowerCase()}. Crea el primer registro desde el formulario.`} />
      {entity === 'inputs' && editing ? <div className="bo-stack bo-side">{form}<InputPrices key={editing.id} input={editing} /></div> : form}
    </Busy>
  </>;
}
