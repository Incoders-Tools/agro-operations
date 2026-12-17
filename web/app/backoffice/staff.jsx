'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api.mjs';
import { Select } from './providers.jsx';
import { PanelShowButton, usePanelLayout } from './layout-controls.jsx';
import { Busy, RecordForm, RecordList, SectionHeader, usePending } from './records.jsx';
import { staffDetail, staffQuery, staffRoles } from './staff.mjs';

// Company staff (S3, L2): list searched by name and filtered by role, with the create and edit form. A member who leaves
// is given "Dar de baja" (round-polish S8): hidden from the list unless "Mostrar dados de baja" is on, and no longer offered
// as an OT responsible; "Eliminar" works only while no order or account references the member.
export default function StaffSection({ identity }) {
  const [rows, setRows] = useState([]);
  const [filters, setFilters] = useState({ role: '' });
  const [editing, setEditing] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loading, track] = usePending();

  const load = useCallback(() => {
    setError('');
    return track(api(staffQuery(filters)).then(setRows).catch(cause => setError(cause.message))).finally(() => setLoaded(true));
  }, [filters, track]);
  useEffect(() => { load(); }, [load]);
  // round-polish S9: the form can be pinned or hidden; editing a member opens a hidden one.
  const panel = usePanelLayout('staff', { editing });

  function reset() { setEditing(null); setFormKey(key => key + 1); }
  function saved(member, edited) {
    setNotice(edited ? `Se guardaron los datos de ${member.fullName}.` : `Se agregó a ${member.fullName} al personal.`);
    reset(); load();
  }
  const filtered = filters.role;
  return <>
    <SectionHeader identity={identity} title="Personal" count={loaded ? rows.length : undefined}
      description="Personas de la empresa. Los ingenieros activos son los que se eligen como responsables de una orden de trabajo; a quien deja la empresa se lo da de baja." />
    {notice && <p className="bo-notice" role="status">{notice}</p>}
    {error && <p className="bo-error" role="alert">{error}</p>}
    <Busy ready={loaded} busy={loading} label="Cargando personal…" className={panel.columns}>
      <RecordList entity="staff" rows={rows} searchable onRefresh={load} detail={staffDetail} selectedId={editing?.id}
        actions={<PanelShowButton panel={panel} label="Nueva persona" />}
        onEdit={row => { setEditing(row); setFormKey(key => key + 1); setNotice(''); }}
        filters={<div className="bo-filters bo-filters-single">
          <Select id="bo-staff-filter-role" label="Rol" required={false} value={filters.role} options={staffRoles} placeholder="Todos"
            onChange={role => setFilters(current => ({ ...current, role }))} />
        </div>}
        empty={filtered ? 'Nadie del personal coincide con los filtros.' : 'Aún no hay personal. Agrega a la primera persona desde el formulario.'} />
      <RecordForm key={`${editing?.id ?? 'new'}-${formKey}`} entity="staff" record={editing} csrfToken={identity.csrfToken}
        onCancel={editing ? reset : undefined} onSaved={saved} panel={panel}
        onLifecycle={(action, result, message) => { setNotice(message); reset(); load(); }} />
    </Busy>
  </>;
}
