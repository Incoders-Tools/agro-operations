'use client';

import { useState } from 'react';
import { passwordPolicyHint, passwordProblem } from './accounts.mjs';
import { send } from './api.mjs';
import { PasswordField } from './field.jsx';
import { ValidatedForm } from './form-validation.jsx';

const empty = { currentPassword: '', newPassword: '', repeatPassword: '' };

/**
 * The password change form (railway-staging S2): current, new and repeated password. The new one is checked here first
 * (accounts.mjs passwordProblem), then POST session/password; the API checks it again. `onChanged()` runs after the
 * API accepts it; the typed passwords are cleared either way. `idPrefix` keeps the ids unique per screen; `currentLabel`
 * names the current password ("Contraseña temporal" on the forced change).
 */
export function PasswordChangeForm({ identity, idPrefix, submitLabel, currentLabel = 'Contraseña actual', onChanged }) {
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const id = key => `${idPrefix}-${key}`;

  async function submit() {
    const problem = passwordProblem(form);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try {
      await send('session/password', 'POST', { currentPassword: form.currentPassword, newPassword: form.newPassword }, identity.csrfToken);
      setForm(empty);
      await onChanged();
    } catch (cause) {
      setForm(empty);
      setError(cause.message);
    } finally { setBusy(false); }
  }

  return <ValidatedForm onSubmit={submit}>
    {/* The account's email lets a password manager save the new password for the right user. */}
    <input type="email" autoComplete="username" value={identity.email} readOnly hidden />
    <PasswordField id={id('current')} label={currentLabel} messages={{ required: `Escribe tu ${currentLabel.toLowerCase()}.` }}
      autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} required />
    <PasswordField id={id('new')} label="Contraseña nueva" hint={passwordPolicyHint} messages={{ required: 'Escribe la contraseña nueva.' }}
      autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} required />
    <PasswordField id={id('repeat')} label="Repite la contraseña nueva" messages={{ required: 'Repite la contraseña nueva.' }}
      autoComplete="new-password" value={form.repeatPassword} onChange={set('repeatPassword')} required />
    {error && <p className="bo-error" role="alert">{error}</p>}
    <div className="bo-actions"><button type="submit" disabled={busy}>{busy ? 'Guardando…' : submitLabel}</button></div>
  </ValidatedForm>;
}
