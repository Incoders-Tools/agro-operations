'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { identityName, identityRole, initialsOf, isPersonalAccount } from './accounts.mjs';
import { api, send } from './api.mjs';
import { Field } from './field.jsx';
import { layoutPreference } from './layout-controls.jsx';
import { layoutStorageKey } from './layout-preference.mjs';
import { usePageHelp } from './help-panel.jsx';
import { PasswordChangeForm } from './password.jsx';
import { applyTheme, lastIdentityKey, readTheme, themeLabel, themeStorageKey, toggleTheme } from './theme.mjs';
import { createThemePreference, themePreferenceIdle } from './theme-preference.mjs';

// The logged-in user's own settings (S2): the top-right user menu, the quick theme toggle and the "Mi cuenta" section.
// The identity is a personal account or, in local development, the temporary local administrator (railway-staging S2).

function readLocal(key) {
  try { return key ? window.localStorage.getItem(key) : null; } catch { return null; }
}
function writeLocal(key, value) {
  try { if (key) window.localStorage.setItem(key, value); } catch { /* storage blocked */ }
}

/**
 * The theme of the page (session-theme-fields S2): one store outside React (theme-preference.mjs). A choice marks the
 * backoffice root and the local cache in the same click; the API save follows in the background. Only the components
 * that show the theme subscribe, so switching it never re-renders the shell or a section, nor reloads their data.
 */
const themePreference = createThemePreference({
  apply: applyTheme, schedule: (run, ms) => setTimeout(run, ms), cancel: id => clearTimeout(id), delay: 400,
});
const serverPreference = () => themePreferenceIdle;

/** The theme state ({ theme, revision, status, saving, error, notice }) and `choose(theme)`, for the theme controls. */
export function useThemePreference() {
  const state = useSyncExternalStore(themePreference.subscribe, themePreference.get, serverPreference);
  return { ...state, theme: state.theme ?? 'light', choose: themePreference.choose };
}

/**
 * Connects the theme store and the layout store (layout-controls.jsx, round-density S14 and S16) to the logged-in identity: the
 * cached theme and layout apply at once, then the values stored in the API win (theme.mjs resolveTheme; the layout
 * merges per section). Both read the same first GET of /me/preferences. It runs before the first paint, so a section
 * never shows its default layout first. A layout save may create the preferences row, so its answer's revision goes to
 * the theme store. The backoffice root calls it without subscribing, so it does not re-render on a change.
 */
export function useThemeConnection(identity) {
  // Nothing loads until a temporary password is changed: the API answers every other request with 403.
  const email = identity && !identity.mustChangePassword ? identity.email : null;
  // The latest CSRF token, so a new session token does not reconnect (and drop a pending save).
  const csrfToken = useRef(identity?.csrfToken);
  csrfToken.current = identity?.csrfToken;
  useLayoutEffect(() => {
    const storageKey = themeStorageKey(email);
    if (!storageKey) return undefined;
    writeLocal(lastIdentityKey, email.trim().toLowerCase());
    const first = api('me/preferences');
    first.catch(() => { /* each store reports or ignores its own failure */ });
    let pending = first;
    themePreference.connect({
      local: readTheme(readLocal(storageKey)),
      cache: theme => writeLocal(storageKey, theme),
      // The first read is shared with the layout store; a later one (after a stale revision) asks again.
      load: () => { const read = pending ?? api('me/preferences'); pending = null; return read; },
      save: body => send('me/preferences', 'PUT', body, csrfToken.current),
    });
    const layoutKey = layoutStorageKey(email);
    layoutPreference.connect({
      local: readLocal(layoutKey),
      cache: layout => writeLocal(layoutKey, JSON.stringify(layout)),
      load: () => first,
      save: body => send('me/preferences/layout', 'PUT', body, csrfToken.current),
      onSaved: value => themePreference.observe(value),
    });
    return () => { themePreference.disconnect(); layoutPreference.disconnect(); };
  }, [email]);
}

const moon = <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
  <path d="M15.5 12.6A6.5 6.5 0 0 1 7.4 4.5a6.5 6.5 0 1 0 8.1 8.1Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>;
const sun = <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
  <circle cx="10" cy="10" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
  <path d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M4.5 15.5l1.4-1.4M14.1 5.9l1.4-1.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;

/** The top bar's direct light/dark switch: pressed while the dark theme is on. It never waits for the save. */
export function ThemeToggle() {
  const preference = useThemePreference();
  const dark = preference.theme === 'dark';
  return <button type="button" id="bo-theme-toggle" className="bo-icon-button" aria-pressed={dark} aria-label="Tema oscuro"
    title={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
    onClick={() => preference.choose(toggleTheme(preference.theme))}>{dark ? sun : moon}</button>;
}

/**
 * The identity button (initials and name: the display name, else the email) and its menu, headed by the name, the email
 * and the role: the quick theme toggle, "Mi cuenta" and "Cerrar sesión".
 * Escape, a click outside or a choice close it; the focus returns to the button.
 */
export function UserMenu({ identity, onAccount, onLogout, busy }) {
  const preference = useThemePreference();
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const button = useRef(null);
  const first = useRef(null);
  const close = useCallback((focus = true) => { setOpen(false); if (focus) button.current?.focus(); }, []);
  useEffect(() => { if (open) first.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = event => { if (!root.current?.contains(event.target)) close(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, close]);
  const choose = action => () => { close(); action(); };
  const next = toggleTheme(preference.theme);
  const name = identityName(identity);
  return <div ref={root} className="bo-user" onKeyDown={event => { if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}>
    <button ref={button} type="button" id="bo-user-menu-button" className="bo-user-button" aria-expanded={open} aria-controls="bo-user-menu"
      aria-label={`Cuenta de ${name}`} onClick={() => setOpen(value => !value)}>
      <span className="bo-avatar" aria-hidden="true">{initialsOf(name)}</span>
      <span className="bo-user-email">{name}</span>
      <span className="bo-chevron" aria-hidden="true" /></button>
    <div id="bo-user-menu" className="bo-user-menu" hidden={!open}>
      <p className="bo-user-menu-head"><strong>{name}</strong>{name !== identity.email && <small>{identity.email}</small>}<small>{identityRole(identity)}</small></p>
      <ul>
        <li><button ref={first} type="button" id="bo-menu-theme" onClick={() => preference.choose(next)}>
          <span>Tema: {themeLabel(preference.theme)}</span><small>Cambiar a {themeLabel(next).toLowerCase()}</small></button></li>
        <li><button type="button" id="bo-menu-account" onClick={choose(onAccount)}>Mi cuenta</button></li>
        <li><button type="button" id="bo-menu-logout" disabled={busy} onClick={choose(onLogout)}>Cerrar sesión</button></li>
      </ul>
    </div>
  </div>;
}

/**
 * "Mi cuenta": who is logged in, their preferences (for now the theme, applied at once and saved in the background) and,
 * for a personal account, the password change. A failed save shows here only, quietly. `onPasswordChanged()` reloads
 * the session after a change.
 */
export function AccountSection({ identity, onPasswordChanged }) {
  usePageHelp();
  const preference = useThemePreference();
  const [notice, setNotice] = useState('');
  const personal = isPersonalAccount(identity);
  async function changed() {
    setNotice('Tu contraseña se cambió. Úsala la próxima vez que ingreses.');
    await onPasswordChanged();
  }
  return <>
    <header><div><p className="bo-kicker">Tu cuenta · {identity.email}</p><h1>Mi cuenta</h1>
      <p>Tus datos de acceso y tus preferencias. Se guardan para tu usuario y te siguen en cualquier navegador.</p></div></header>
    <div className="bo-account">
      <section className="bo-list bo-detail" aria-labelledby="bo-account-identity"><h2 id="bo-account-identity">Identidad</h2>
        <dl>
          {personal && <div><dt>Nombre</dt><dd>{identityName(identity)}</dd></div>}
          <div><dt>Email</dt><dd className="bo-nowrap" title={identity.email}>{identity.email}</dd></div>
          <div><dt>{personal ? 'Rol' : 'Tipo de cuenta'}</dt><dd>{identityRole(identity)}{!personal
            && <small className="bo-cell-note">Solo para desarrollo local. En el servidor cada persona ingresa con su propia cuenta.</small>}</dd></div>
        </dl>
      </section>
      <section className="bo-editor bo-preferences" aria-labelledby="bo-account-preferences"><h2 id="bo-account-preferences">Preferencias</h2>
        <fieldset className="bo-group" aria-describedby="bo-theme-hint">
          <legend>Tema</legend>
          {['light', 'dark'].map(theme => <Field key={theme} id={`bo-theme-${theme}`} label={themeLabel(theme)} check>
            <input id={`bo-theme-${theme}`} type="radio" name="bo-theme" value={theme} checked={preference.theme === theme}
              onChange={() => preference.choose(theme)} /></Field>)}
          <small id="bo-theme-hint" className="bo-hint">Claro es el tema por defecto. La impresión y los PDF siempre usan el tema claro.</small>
        </fieldset>
        {preference.status === 'loading' && <p className="bo-loading" role="status">Cargando tus preferencias…</p>}
        <p className="bo-hint" id="bo-theme-status" role="status">{preference.saving ? 'Guardando…' : preference.notice}</p>
        {preference.error && <p className="bo-hint bo-theme-error" id="bo-theme-error">{preference.error}</p>}
      </section>
      {personal && <section className="bo-editor bo-password" aria-labelledby="bo-account-password"><h2 id="bo-account-password">Cambiar contraseña</h2>
        <PasswordChangeForm identity={identity} idPrefix="bo-account-password" submitLabel="Cambiar contraseña" onChanged={changed} />
        {notice && <p className="bo-notice" role="status">{notice}</p>}
      </section>}
    </div>
  </>;
}
