'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { accountCreatePayload, accountForm, accountRoles, accountUpdatePayload, filterAccounts, roleLabel } from './accounts.mjs';
import { api, send } from './api.mjs';
import { ComboField, Field } from './field.jsx';
import { formFocus } from './focus-flow.mjs';
import { FormTopBar, useDirtyState } from './form-actions.jsx';
import { ValidatedForm } from './form-validation.jsx';
import { listViewClass, PanelShowButton, PanelToggle, usePanelLayout, useSectionLayout, ViewToggle } from './layout-controls.jsx';
import { Select } from './providers.jsx';
import { Busy, SectionHeader, usePending } from './records.jsx';
import { staffRoles } from './staff.mjs';
import { optionLabel } from './schema.mjs';

// Administración › Usuarios (railway-staging S2): personal accounts, created by an administrator with a temporary
// password shown once. Accounts are never deleted; an account is deactivated.

const activeOptions = [{ value: 'true', label: 'Activas' }, { value: 'false', label: 'Inactivas' }];
const dateTime = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' });

function accountDetail(row, staffNames) {
  const staff = row.staffId && staffNames.get(row.staffId);
  return [
    row.email, roleLabel(row.role), staff && `Personal: ${staff}`, !row.active && 'Inactiva',
    row.mustChangePassword && 'Debe cambiar la contraseña',
    row.lastLoginAt ? `Último ingreso ${dateTime.format(new Date(row.lastLoginAt))}` : 'Nunca ingresó',
  ].filter(Boolean).join(' · ');
}

/**
 * The temporary password, shown once in a modal dialog with a copy button. The parent drops the value when the dialog
 * closes (Escape, "Listo"), so it never stays in the page state; it is never logged.
 */
function TemporaryPasswordDialog({ secret, onClose }) {
  const dialog = useRef(null);
  const [copied, setCopied] = useState('');
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(secret.password);
      setCopied('Copiada al portapapeles.');
    } catch {
      setCopied('No se pudo copiar. Selecciónala y cópiala a mano.');
    }
  }
  return <dialog ref={dialog} className="bo-dialog" aria-labelledby="bo-secret-title" aria-describedby="bo-secret-warning" onClose={onClose}>
    <h2 id="bo-secret-title">Contraseña temporal</h2>
    <p>Para <strong>{secret.name}</strong> ({secret.email}).</p>
    <code className="bo-secret" id="bo-secret-value">{secret.password}</code>
    <p id="bo-secret-warning" className="bo-dialog-warning">Guárdala ahora: no se vuelve a mostrar. La persona deberá cambiarla al ingresar.</p>
    <p className="bo-sr" role="status">{copied}</p>
    {copied && <p className="bo-hint" aria-hidden="true">{copied}</p>}
    <div className="bo-dialog-actions">
      <button type="button" id="bo-secret-copy" className="bo-primary" onClick={copy}>Copiar</button>
      <button type="button" id="bo-secret-close" onClick={() => dialog.current?.close()}>Listo</button>
    </div>
  </dialog>;
}

/** Create or edit one account; editing adds "Activa" and the password reset, with its confirmation. */
function AccountForm({ account, staffOptions, csrfToken, onSaved, onReset, onCancel, panel }) {
  const [form, setForm] = useState(() => accountForm(account));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [round, setRound] = useState(0);
  const { dirty, initial } = useDirtyState(form);
  const resetButton = useRef(null);
  const keep = useRef(null);
  useEffect(() => { if (confirming) keep.current?.focus(); }, [confirming]);
  const set = key => value => setForm(current => ({ ...current, [key]: value }));
  const title = account ? 'Editar cuenta' : 'Nueva cuenta';

  function discard() {
    panel?.settle();
    if (onCancel) { onCancel(); return; }
    setForm(initial); setError(''); setRound(value => value + 1);
  }
  async function save() {
    setBusy(true); setError('');
    try {
      const saved = account
        ? await send(`accounts/${account.id}`, 'PUT', accountUpdatePayload(form, account.revision), csrfToken)
        : await send('accounts', 'POST', accountCreatePayload(form), csrfToken);
      onSaved(saved, form);
      panel?.settle();
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  async function resetPassword() {
    setConfirming(false); setBusy(true); setError('');
    try {
      const { temporaryPassword } = await send(`accounts/${account.id}/reset-password`, 'POST', { revision: account.revision }, csrfToken);
      onReset(account, temporaryPassword);
    } catch (cause) { setError(cause.message); resetButton.current?.focus(); }
    finally { setBusy(false); }
  }

  const submitLabel = busy ? 'Guardando…' : account ? 'Guardar cambios' : 'Crear cuenta';
  return <section className="bo-editor"><h2>{title}</h2>
    <ValidatedForm key={round} onSubmit={save}>
      <FormTopBar id="bo-account-form" title={title} dirty={dirty} onDiscard={discard} canDiscard={Boolean(onCancel)} submitLabel={submitLabel} busy={busy}
        panelToggle={<PanelToggle panel={panel} />} />
      {account
        ? <dl className="bo-account-email bo-width-wide"><dt>Email</dt><dd>{account.email}</dd></dl>
        : <Field id="bo-account-email" label="Email" width="wide" hint="Es el usuario para ingresar; no se cambia después.">
          <input id="bo-account-email" type="email" autoComplete="off" spellCheck={false} maxLength={254} value={form.email}
            onChange={event => set('email')(event.target.value)} required /></Field>}
      <Field id="bo-account-name" label="Nombre" width="wide" hint="Se muestra en el menú de la cuenta.">
        <input id="bo-account-name" type="text" autoComplete="off" maxLength={200} value={form.displayName}
          onChange={event => set('displayName')(event.target.value)} required /></Field>
      <Select id="bo-account-role" label="Rol" value={form.role} options={accountRoles} onChange={set('role')}
        hint="Administrador gestiona las cuentas; Ingeniero usa el backoffice sin esta pantalla." />
      <ComboField id="bo-account-staff" label="Persona del Personal" optional width="wide" value={form.staffId} onChange={set('staffId')}
        options={staffOptions} none="Sin vincular" placeholder="Nombre" />
      {account && <Field id="bo-account-active" label="Activa" hint="Una cuenta inactiva no puede ingresar." check>{hintId =>
        <input id="bo-account-active" type="checkbox" checked={form.active} aria-describedby={hintId}
          onChange={event => set('active')(event.target.checked)} />}</Field>}
      {error && <p className="bo-error" role="alert">{error}</p>}
      <div className="bo-actions"><button type="submit" disabled={busy}>{submitLabel}</button>
        {onCancel && <button type="button" onClick={() => { panel?.settle(); onCancel(); }}>Cancelar</button>}</div>
      {account && <div className="bo-account-reset">
        <button ref={resetButton} type="button" id="bo-account-reset" className="bo-secondary" disabled={busy || confirming}
          onClick={() => setConfirming(true)}>Restablecer contraseña</button>
        {confirming && <div className="bo-confirm" role="alertdialog" aria-modal="false" aria-labelledby="bo-reset-title" aria-describedby="bo-reset-text"
          onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setConfirming(false); resetButton.current?.focus(); } }}>
          <p id="bo-reset-title" className="bo-confirm-title">¿Restablecer la contraseña de {account.displayName}?</p>
          <p id="bo-reset-text">Se genera una contraseña temporal nueva y se cierran sus sesiones abiertas. Deberá cambiarla al ingresar.</p>
          <div className="bo-confirm-actions">
            <button type="button" id="bo-reset-confirm" className="bo-danger" onClick={resetPassword}>Restablecer contraseña</button>
            <button ref={keep} type="button" id="bo-reset-cancel" onClick={() => { setConfirming(false); resetButton.current?.focus(); }}>Cancelar</button>
          </div>
        </div>}
      </div>}
    </ValidatedForm></section>;
}

export default function UsersSection({ identity }) {
  const [rows, setRows] = useState([]);
  const [staff, setStaff] = useState([]);
  const [filters, setFilters] = useState({ term: '', role: '', active: '' });
  const [editing, setEditing] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [secret, setSecret] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loading, track] = usePending();

  const load = useCallback(() => {
    setError('');
    return track(Promise.all([api('accounts'), api('staff')]).then(([accounts, people]) => { setRows(accounts); setStaff(people); })
      .catch(cause => setError(cause.message))).finally(() => setLoaded(true));
  }, [track]);
  useEffect(() => { load(); }, [load]);
  // round-polish S9, round-density S16: the form can be pinned or hidden (editing an account opens it) and the list shows
  // as a list or cards.
  const panel = usePanelLayout('users', { editing });
  const { view, setView } = useSectionLayout('users');

  const staffNames = new Map(staff.map(person => [person.id, person.fullName]));
  const staffOptions = staff.map(person => ({
    value: person.id, label: person.fullName, detail: [optionLabel(staffRoles, person.role), !person.active && 'Inactivo'].filter(Boolean).join(' · '),
  }));
  const shown = filterAccounts(rows, filters);
  const filtered = filters.term || filters.role || filters.active;

  function reset() { setEditing(null); setFormKey(key => key + 1); }
  function saved(result, form) {
    if (editing) setNotice(`Se guardaron los datos de ${form.displayName.trim()}.`);
    else {
      setNotice(`Se creó la cuenta de ${result.account.displayName}.`);
      setSecret({ name: result.account.displayName, email: result.account.email, password: result.temporaryPassword });
    }
    reset(); load();
  }
  function passwordReset(account, temporaryPassword) {
    setNotice(`Se restableció la contraseña de ${account.displayName}.`);
    setSecret({ name: account.displayName, email: account.email, password: temporaryPassword });
    reset(); load();
  }

  return <>
    <SectionHeader identity={identity} title="Usuarios" count={loaded ? rows.length : undefined}
      description="Cuentas personales para ingresar al backoffice. La contraseña temporal se muestra una sola vez; las cuentas no se borran, se desactivan." />
    {notice && <p className="bo-notice" role="status">{notice}</p>}
    {error && <p className="bo-error" role="alert">{error}</p>}
    <Busy ready={loaded} busy={loading} label="Cargando cuentas…" className={panel.columns}>
      <div className="bo-stack">
        <section className="bo-list" aria-label="Listado de cuentas">
          <div className="bo-section-head"><h2>Cuentas</h2><div><PanelShowButton panel={panel} label="Nueva cuenta" />
            <button type="button" onClick={load}>Actualizar</button>
            <ViewToggle id="bo-view-users" view={view} onChange={setView} /></div></div>
          {/* round-density S4e: the filters inside the list panel, so the list starts level with the form. */}
          <div className="bo-filters">
            <Field id="bo-users-search" label="Buscar" hint={`${shown.length} de ${rows.length}`}>{hintId =>
              <input id="bo-users-search" type="search" value={filters.term} aria-describedby={hintId}
                onChange={event => setFilters(current => ({ ...current, term: event.target.value }))} />}</Field>
            <Select id="bo-users-filter-role" label="Rol" required={false} value={filters.role} options={accountRoles} placeholder="Todos"
              onChange={role => setFilters(current => ({ ...current, role }))} />
            <Select id="bo-users-filter-active" label="Activa" required={false} value={filters.active} options={activeOptions} placeholder="Todas"
              onChange={active => setFilters(current => ({ ...current, active }))} />
          </div>
          {rows.length === 0 ? <p className="bo-empty">Aún no hay cuentas.</p>
            : shown.length === 0 ? <p className="bo-empty">{filtered ? 'Ninguna cuenta coincide con la búsqueda o los filtros.' : 'Aún no hay cuentas.'}</p>
              : <ul className={listViewClass(view, 'bo-scroll')}>{shown.map(row => <li key={row.id} className={row.id === editing?.id ? 'bo-current' : undefined}>
                <div className="bo-row"><strong>{row.displayName}</strong><small>{accountDetail(row, staffNames)}</small></div>
                <button type="button" onClick={() => { formFocus.request(); setEditing(row); setFormKey(key => key + 1); setNotice(''); }}
                  aria-label={`Editar ${row.displayName}`}>Editar</button></li>)}</ul>}
        </section>
      </div>
      <AccountForm key={`${editing?.id ?? 'new'}-${formKey}`} account={editing} staffOptions={staffOptions} csrfToken={identity.csrfToken}
        onSaved={saved} onReset={passwordReset} onCancel={editing ? reset : undefined} panel={panel} />
    </Busy>
    {secret && <TemporaryPasswordDialog secret={secret} onClose={() => setSecret(null)} />}
  </>;
}
