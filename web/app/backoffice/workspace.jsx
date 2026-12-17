'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { AccountSection, ThemeToggle, UserMenu, useThemeConnection } from './account.jsx';
import { canManageAccounts, loginMode, loginPayload } from './accounts.mjs';
import { api, passwordChangeEvent, sessionEndedMessage, sessionGate } from './api.mjs';
import { brandName, brandTagline } from './brand.mjs';
import { BrandMark } from './brand-mark.jsx';
import { BusinessDocSection } from './business-doc.jsx';
import { businessDocs } from './business/document.mjs';
import CatalogSection from './catalogs.jsx';
import DashboardSection from './dashboard.jsx';
import ClientsSection from './clients.jsx';
import { Field, PasswordField } from './field.jsx';
import FieldNotebookSection, { FieldNotebookApp } from './field-notebook.jsx';
import { ValidatedForm } from './form-validation.jsx';
import GenericSection from './generic.jsx';
import ProvenanceSection from './provenance.jsx';
import { helpKeyFor, loginHelpKey } from './help.mjs';
import { HelpButton, HelpPanel, HelpProvider } from './help-panel.jsx';
import { Icon } from './icons.jsx';
import {
  drawerFocusIndex, groupOf, groupOpen, landingFor, menuReducer, menuStorageKey, navigationGroupsFor, navigationPinned, railStorageKey, readMenuState,
  readRailState, sectionTitle } from './navigation.mjs';
import WorkOrdersSection from './orders.jsx';
import { PasswordChangeForm } from './password.jsx';
import PlotSearchSection from './plot-search.jsx';
import ProvidersSection from './providers.jsx';
import QuoteComparisonsSection from './quotes.jsx';
import SeedAnalysesSection from './seed-analyses.jsx';
import { SoilAnalysesSection } from './soil-analyses.jsx';
import { entities } from './schema.mjs';
import { resumePoint, resumeTarget, sessionEndedEvent, sessionExpiredNotice } from './session.mjs';
import StaffSection from './staff.jsx';
import UsersSection from './users.jsx';

// The menu (pinned sections and groups) lives in navigation.mjs; each section key needs a case in renderSection.
// Sections outside the sidebar groups, reached from the user menu (S2).
const accountSection = { key: 'account', title: 'Mi cuenta' };
const titleOf = section => section === accountSection.key ? accountSection.title : sectionTitle(section);

// One menu entry: its icon and its title. In the rail (S1) the title is visually hidden and shown as a tooltip. An entry
// with `href` (Cuaderno de campo) is a link to its own full page.
function NavItem({ item, section, rail, onChoose }) {
  const selected = item.key === section;
  const className = selected ? 'bo-nav-item bo-selected' : 'bo-nav-item';
  const content = <><Icon name={item.key} /><span className="bo-nav-label">{item.title}</span></>;
  if (item.href) return <a className={className} href={item.href} title={rail ? item.title : undefined} aria-current={selected ? 'page' : undefined}>{content}</a>;
  return <button type="button" className={className} title={rail ? item.title : undefined}
    onClick={() => onChoose(item.key)} aria-current={selected ? 'page' : undefined}>{content}</button>;
}

/**
 * The rail's group icon and its flyout (S1): the icon opens a popover with the group's sections and the focus moves to
 * its current or first entry. Escape closes it and returns the focus to the icon, as does choosing an entry; a click
 * outside or tabbing away closes it.
 */
function RailGroup({ group, listId, section, active, open, onOpen, onClose, onChoose }) {
  const toggle = useRef(null);
  const panel = useRef(null);
  const flyoutId = `${listId}-flyout`;
  // The latest onClose, so a new callback on each render does not re-run the effect (and move the focus again).
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const onClose = () => close.current();
    (panel.current?.querySelector('[aria-current]') ?? panel.current?.querySelector('button'))?.focus();
    function onKey(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
      toggle.current?.focus();
    }
    function onPointer(event) {
      if (!panel.current?.contains(event.target) && !toggle.current?.contains(event.target)) onClose();
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onPointer); };
  }, [open]);
  const leave = event => {
    const next = event.relatedTarget;
    if (next && !event.currentTarget.contains(next) && next !== toggle.current) onClose();
  };
  return <>
    <button ref={toggle} type="button" id={`${listId}-toggle`} className={active ? 'bo-nav-group bo-nav-group-current' : 'bo-nav-group'}
      aria-expanded={open} aria-controls={flyoutId} title={group.title} onClick={() => (open ? onClose() : onOpen())}>
      <Icon name={group.key} /><span className="bo-nav-label">{group.title}{active && <span className="bo-sr"> (contiene la sección abierta)</span>}</span></button>
    {open && <div ref={panel} id={flyoutId} className="bo-rail-flyout" role="group" aria-labelledby={`${flyoutId}-title`} onBlur={leave}>
      <p id={`${flyoutId}-title`} className="bo-rail-flyout-title">{group.title}</p>
      {group.items.map(item => <NavItem key={item.key} item={item} section={section} rail={false}
        onChoose={key => { onChoose(key); toggle.current?.focus(); }} />)}</div>}
  </>;
}

/**
 * The menu itself (S1): the pinned sections, a divider, then the groups, as collapsible lists or, in the rail, one icon
 * with a flyout. The sidebar and the drawer of narrow screens both render it; `idPrefix` keeps their ids apart.
 */
function NavigationTree({ idPrefix, groups, section, activeGroup, rail, menu, dispatchMenu, flyout, setFlyout, onChoose }) {
  return <>
    <div className="bo-nav-pinned">{navigationPinned.map(item => <NavItem key={item.key} item={item} section={section} rail={rail} onChoose={onChoose} />)}</div>
    <hr className="bo-nav-divider" />
    {groups.map(group => {
      const open = groupOpen(menu, group.key, activeGroup);
      const listId = `${idPrefix}-${group.key}`;
      return <div key={group.key} className="bo-nav-section">
        {rail ? <RailGroup group={group} listId={listId} section={section} active={group.key === activeGroup} open={flyout === group.key}
          onOpen={() => setFlyout(group.key)} onClose={() => setFlyout(null)} onChoose={key => { onChoose(key); setFlyout(null); }} />
          : <button type="button" id={`${listId}-toggle`} className={group.key === activeGroup ? 'bo-nav-group bo-nav-group-current' : 'bo-nav-group'}
            aria-expanded={open} aria-controls={listId} onClick={() => dispatchMenu({ type: 'toggle', group: group.key, active: activeGroup })}>
            <Icon name={group.key} /><span className="bo-nav-label">{group.title}</span></button>}
        <div id={listId} className="bo-nav-items" role="group" aria-label={group.title} hidden={rail || !open}>
          {group.items.map(item => <NavItem key={item.key} item={item} section={section} rail={false} onChoose={onChoose} />)}</div>
      </div>;
    })}
  </>;
}

const focusable = 'a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * The menu drawer of phones and tablets (notebook-look S1): a modal panel from the left over a backdrop. It takes the
 * focus (the current section, else its first control) and keeps Tab inside; Escape, the backdrop or "Cerrar menú"
 * close it and the focus returns to the menu button. Widening the window past 950 px closes it.
 */
function MenuDrawer({ open, onClose, children }) {
  const panel = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const body = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (panel.current?.querySelector('nav [aria-current]') ?? panel.current?.querySelector(focusable))?.focus();
    const wide = window.matchMedia('(min-width: 951px)');
    const onWide = event => { if (event.matches) close.current(); };
    wide.addEventListener('change', onWide);
    return () => { document.body.style.overflow = body; wide.removeEventListener('change', onWide); };
  }, [open]);
  function onKeyDown(event) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); return; }
    if (event.key !== 'Tab') return;
    const controls = [...panel.current.querySelectorAll(focusable)].filter(control => control.offsetParent !== null);
    const next = drawerFocusIndex(controls.indexOf(document.activeElement), controls.length, event.shiftKey);
    if (next === null) return;
    event.preventDefault();
    controls[next].focus();
  }
  return <div className="bo-drawer-layer" hidden={!open}>
    <div className="bo-drawer-backdrop" aria-hidden="true" onClick={onClose} />
    <div ref={panel} id="bo-drawer" className="bo-sidebar bo-drawer" role="dialog" aria-modal="true" aria-label="Menú" onKeyDown={onKeyDown}>
      <div className="bo-sidebar-head">
        <div className="bo-mark"><span aria-hidden="true"><BrandMark /></span><strong>{brandName}</strong><small>{brandTagline}</small></div>
        <button type="button" id="bo-drawer-close" className="bo-drawer-close" aria-label="Cerrar menú" title="Cerrar menú" onClick={onClose}>
          <Icon name="close" /></button>
      </div>
      {children}
    </div>
  </div>;
}

// `params` carries the target of a cross-section link, such as the client whose quote comparisons to show.
function renderSection(key, identity, params, navigate, reloadSession) {
  if (key === accountSection.key) return <AccountSection identity={identity} onPasswordChanged={() => reloadSession({ land: false })} />;
  if (key === 'users' && canManageAccounts(identity)) return <UsersSection identity={identity} />;
  if (businessDocs[key]) return <BusinessDocSection key={key} identity={identity} docKey={key} />;
  if (key === 'work-orders') return <WorkOrdersSection identity={identity} navigate={navigate} />;
  if (key === 'staff') return <StaffSection identity={identity} />;
  if (key === 'plot-search') return <PlotSearchSection identity={identity} navigate={navigate} />;
  if (key === 'field-notebook') return <FieldNotebookSection />;
  if (key === 'dashboard') return <DashboardSection />;
  // A link from Buscar lote opens Clientes at a plot (S8); the menu opens it at the client list.
  if (key === 'clients') return <ClientsSection key={JSON.stringify(params)} identity={identity} navigate={navigate} initial={params} />;
  if (key === 'providers') return <ProvidersSection identity={identity} />;
  if (key === 'quote-comparisons') return <QuoteComparisonsSection key={JSON.stringify(params)} identity={identity} initial={params} />;
  if (key === 'soil-analyses') return <SoilAnalysesSection identity={identity} />;
  if (key === 'seed-analyses') return <SeedAnalysesSection identity={identity} />;
  if (key === 'import-records') return <ProvenanceSection identity={identity} />;
  if (entities[key]) return <CatalogSection key={key} entity={key} identity={identity} />;
  return <GenericSection key={key} group={key} identity={identity} />;
}

// `entry` is the page the backoffice was opened from: 'lotes' (/lotes), 'cuaderno' (/cuaderno) or 'backoffice'
// (/backoffice), see landingFor.
export default function Backoffice({ entry }) {
  const landing = landingFor(entry);
  const [identity, setIdentity] = useState(null);
  const [loading, setLoading] = useState(true);
  // railway-staging S2: 'accounts' (email and password) or 'local-admin' (one local password), from session/options.
  const [mode, setMode] = useState('accounts');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [section, setSection] = useState(landing);
  const [params, setParams] = useState({});
  const navigate = (key, next = {}) => { setSection(key); setParams(next); setError(''); };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [menu, dispatchMenu] = useReducer(menuReducer, {});
  const [menuLoaded, setMenuLoaded] = useState(false);
  // S1: the icon rail, and the group whose flyout is open in it.
  const [rail, setRail] = useState(false);
  const [flyout, setFlyout] = useState(null);
  // notebook-look S1: the menu drawer of narrow screens, opened from the top bar's menu button.
  const [drawer, setDrawer] = useState(false);
  const menuButton = useRef(null);
  const closeDrawer = useCallback(() => { setDrawer(false); menuButton.current?.focus(); }, []);
  const activeGroup = groupOf(section);
  // S2 (session-theme-fields): the root connects the theme store but does not subscribe to it, so a theme switch never
  // re-renders the shell or the open section.
  useThemeConnection(identity);
  // S1 (session-theme-fields): the notice of an expired session on the login screen, and where to return after it.
  const [notice, setNotice] = useState('');
  const resume = useRef(null);
  const place = useRef({ section, params });
  place.current = { section, params };

  // The open groups are read after mounting (the server render has no localStorage) and saved on every change.
  useEffect(() => {
    try {
      dispatchMenu({ type: 'load', state: readMenuState(window.localStorage.getItem(menuStorageKey)) });
      setRail(readRailState(window.localStorage.getItem(railStorageKey)));
    } catch { /* storage blocked */ }
    setMenuLoaded(true);
  }, []);
  useEffect(() => {
    if (!menuLoaded) return;
    try {
      window.localStorage.setItem(menuStorageKey, JSON.stringify(menu));
      window.localStorage.setItem(railStorageKey, JSON.stringify(rail));
    } catch { /* storage blocked */ }
  }, [menu, rail, menuLoaded]);
  // Leaving a section keeps its group open, so the menu does not jump under the pointer.
  useEffect(() => { if (menuLoaded && activeGroup) dispatchMenu({ type: 'navigate', group: activeGroup }); }, [activeGroup, menuLoaded]);

  useEffect(() => {
    let active = true;
    const options = api('session/options').then(value => loginMode(value)).catch(() => loginMode(null));
    const session = api('session').catch(cause => {
      if (active && cause.message !== sessionEndedMessage) setError(cause.message);
      return null;
    });
    Promise.all([options, session]).then(([nextMode, value]) => {
      if (!active) return;
      setMode(nextMode);
      setIdentity(value);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);
  // Any business request answered "Password change required" (api.mjs) brings back the change screen.
  useEffect(() => {
    const required = () => setIdentity(current => current && { ...current, mustChangePassword: true });
    window.addEventListener(passwordChangeEvent, required);
    return () => window.removeEventListener(passwordChangeEvent, required);
  }, []);
  // The API's session gate follows the identity: a 401 of a protected call only ends a session that is open.
  useEffect(() => { if (identity) sessionGate.start(); else sessionGate.stop(); }, [identity]);
  // S1: the first 401 of a protected call (api.mjs, once however many fail) ends the session here: every section and its
  // data go, the login says why, and the address and section that were open come back after signing in again.
  useEffect(() => {
    function ended() {
      resume.current = resumePoint(window.location, place.current.section, place.current.params);
      setIdentity(null); setDrawer(false); setFlyout(null); setError(''); setPassword(''); setNotice(sessionExpiredNotice);
    }
    window.addEventListener(sessionEndedEvent, ended);
    return () => window.removeEventListener(sessionEndedEvent, ended);
  }, []);

  async function login() {
    setBusy(true); setError('');
    try {
      const session = await api('session', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(loginPayload(mode, { email, password })),
      }, { login: mode });
      setPassword('');
      // S4, S8: a session starts on the entry page's section (Órdenes de trabajo, or Buscar lote from /lotes); after an
      // expired one, on the address and section that were open (session-theme-fields S1).
      const target = resumeTarget(resume.current, landing, key => key !== 'users' || canManageAccounts(session));
      resume.current = null;
      const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (target.href && target.href !== here) window.history.replaceState(window.history.state, '', target.href);
      setSection(target.section); setParams(target.params); setNotice('');
      setIdentity(session);
    } catch (cause) { setPassword(''); setError(cause.message); }
    finally { setBusy(false); }
  }
  // After a password change: the session again (a new CSRF token, mustChangePassword off). `land` opens the entry
  // section, as after logging in. If the change ended this session, the login screen says why.
  async function reloadSession({ land }) {
    try {
      const session = await api('session');
      if (land) { setSection(landing); setParams({}); }
      setIdentity(session);
    } catch (cause) {
      setIdentity(null); setSection(landing); setParams({});
      setError(cause.status === 401 ? 'Tu contraseña cambió. Ingresa de nuevo con la contraseña nueva.' : cause.message);
    }
  }
  async function logout() {
    setBusy(true); setError('');
    try { await api('session/logout', { method: 'POST', headers: { 'X-Agro-CSRF': identity.csrfToken } }); }
    catch (cause) { setError(cause.message); }
    finally { resume.current = null; setNotice(''); setIdentity(null); setSection(landing); setParams({}); setBusy(false); }
  }

  if (loading) return <main className="bo-login"><p role="status">Comprobando acceso…</p></main>;
  const accounts = mode === 'accounts';
  // The login screen keeps its own basic help (ingresar, S4) as a link under the form.
  if (!identity) return <HelpProvider sectionKey={loginHelpKey}><main className="bo-login">
    <div className="bo-login-panel"><span className="bo-symbol" aria-hidden="true"><BrandMark /></span><p className="bo-kicker">{brandName} · {brandTagline}</p>
      <h1>Tu espacio de trabajo</h1>
      <p>{accounts ? 'Este registro es privado. Ingresa con el email y la contraseña de tu cuenta.'
        : 'Este registro es privado. Usa el administrador local temporal para consultar o cargar información.'}</p>
      <ValidatedForm onSubmit={login}>
        {accounts && <Field id="bo-email" label="Email" messages={{ required: 'Escribe tu email.' }}>
          <input id="bo-email" type="email" autoComplete="username" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} required /></Field>}
        <PasswordField id="bo-password" label={accounts ? 'Contraseña' : 'Contraseña local'}
          messages={{ required: accounts ? 'Escribe tu contraseña.' : 'Escribe la contraseña local.' }}
          autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required />
        <button type="submit" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar al backoffice'}</button></ValidatedForm>
      {notice && <p className="bo-notice" id="bo-session-ended" role="status">{notice}</p>}
      {error && <p className="bo-error" role="alert">{error}</p>}
      <p className="bo-login-help"><HelpButton variant="link" label="Ayuda para ingresar" /></p>
      {!accounts && <small>La demostración de cuaderno de campo no usa estos datos.</small>}
    </div><HelpPanel /></main></HelpProvider>;

  // railway-staging S2: a temporary password is changed before anything else opens.
  if (identity.mustChangePassword) return <HelpProvider sectionKey={loginHelpKey}><main className="bo-login">
    <div className="bo-login-panel"><span className="bo-symbol" aria-hidden="true"><BrandMark /></span><p className="bo-kicker">{brandName} · {identity.email}</p>
      <h1>Cambia tu contraseña temporal</h1>
      <p>Ingresaste con una contraseña temporal. Elige una propia para entrar al backoffice; la temporal deja de servir.</p>
      <PasswordChangeForm identity={identity} idPrefix="bo-forced-password" currentLabel="Contraseña temporal" submitLabel="Cambiar y entrar"
        onChanged={() => reloadSession({ land: true })} />
      {error && <p className="bo-error" role="alert">{error}</p>}
      <p className="bo-login-help"><HelpButton variant="link" label="Ayuda para ingresar" />
        <button type="button" id="bo-forced-logout" className="bo-link-button" disabled={busy} onClick={logout}>Cerrar sesión</button></p>
    </div><HelpPanel /></main></HelpProvider>;

  const navigationGroups = navigationGroupsFor(identity);
  const menuLabel = rail ? 'Expandir menú' : 'Contraer menú';
  const tree = { groups: navigationGroups, section, activeGroup, menu, dispatchMenu, flyout, setFlyout };

  // notebook-look S2: /cuaderno shows the notebook on its own full page, with its own top bar; "Mi cuenta" opens the shell.
  if (entry === 'cuaderno' && section === 'field-notebook') return <HelpProvider sectionKey={helpKeyFor(section)}>
    <FieldNotebookApp identity={identity} busy={busy} onAccount={() => navigate(accountSection.key)} onLogout={logout}
      notices={[error].filter(Boolean)} />
  </HelpProvider>;

  return <HelpProvider sectionKey={helpKeyFor(section)}><div className={rail ? 'bo-app bo-rail' : 'bo-app'}>
    <aside className="bo-sidebar">
      <div className="bo-sidebar-head">
        <div className="bo-mark"><span aria-hidden="true"><BrandMark /></span><strong>{brandName}</strong><small>{brandTagline}</small></div>
        <button type="button" id="bo-rail-toggle" className="bo-rail-toggle" aria-controls="bo-nav" aria-expanded={!rail} aria-label={menuLabel}
          title={menuLabel} onClick={() => { setRail(!rail); setFlyout(null); }}><Icon name={rail ? 'menu-expand' : 'menu-collapse'} /></button>
      </div>
      {/* S1: the pinned sections, a divider, then the groups: collapsible lists, or one icon with a flyout in the rail. */}
      <nav id="bo-nav" aria-label="Registros operativos">
        <NavigationTree idPrefix="bo-nav" rail={rail} onChoose={navigate} {...tree} />
      </nav>
    </aside>
    {/* notebook-look S1: up to 950 px the sidebar gives way to this drawer; it closes after choosing a section. */}
    <MenuDrawer open={drawer} onClose={closeDrawer}>
      <nav id="bo-drawer-nav" aria-label="Registros operativos">
        <NavigationTree idPrefix="bo-drawer-nav" rail={false} onChoose={key => { navigate(key); closeDrawer(); }} {...tree} />
      </nav>
    </MenuDrawer>
    <div className="bo-content">
      {/* S1, S2: the top bar, with the help of the screen in view and the user's own menu at the right. Up to 950 px it is
          the app bar: the menu button and the brand at the left, icon-only buttons at the right. */}
      <header className="bo-topbar" aria-label="Ayuda y cuenta">
        <button ref={menuButton} type="button" id="bo-menu-button" className="bo-menu-button" aria-label="Abrir menú" title="Abrir menú"
          aria-expanded={drawer} aria-controls="bo-drawer" aria-haspopup="dialog" onClick={() => setDrawer(true)}><Icon name="menu" size={22} /></button>
        <p className="bo-topbar-brand"><span aria-hidden="true"><BrandMark /></span>{brandName}</p>
        <p className="bo-topbar-context">{activeGroup && <span>{navigationGroups.find(group => group.key === activeGroup).title}</span>}{titleOf(section)}</p>
        <div className="bo-topbar-actions">
          <HelpButton />
          <ThemeToggle />
          <UserMenu identity={identity} busy={busy} onAccount={() => navigate(accountSection.key)} onLogout={logout} />
        </div>
      </header>
      <main className="bo-main">
        {error && <p className="bo-error" role="alert">{error}</p>}
        {renderSection(section, identity, params, navigate, reloadSession)}
      </main>
    </div>
    <HelpPanel />
  </div></HelpProvider>;
}
