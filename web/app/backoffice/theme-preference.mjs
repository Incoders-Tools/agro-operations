// The identity's theme preference (odd/tasks/session-theme-fields.md, S2). A choice applies to the page (data-theme) and
// the local cache in the same call; saving it to the API happens later, in the background: one PUT after `delay` ms with
// the latest choice, never two at once, a stale revision reloaded and the choice sent again. A failed save never reverts
// the screen; it only leaves `error` for Mi cuenta. Components subscribe to the store, so a change re-renders only them.

import { readTheme, resolveTheme, themeLabel } from './theme.mjs';

const idle = { theme: null, revision: 0, status: 'idle', saving: false, error: '', notice: '' };

/**
 * `apply(theme)` marks the page; `schedule(fn, ms)` and `cancel(id)` are the timer. `connect({ local, cache, load, save })`
 * starts an identity: its cached theme, a writer for that cache, and the GET and PUT of /me/preferences.
 */
export function createThemePreference({ apply, schedule, cancel, delay = 300 }) {
  let state = idle;
  const listeners = new Set();
  let link = null;
  let generation = 0;
  let timer = null;
  let inFlight = false;
  let chosen = false;
  // The theme the API is known to hold (load or save), so the same choice is not sent twice.
  let stored = null;

  const set = changes => { state = { ...state, ...changes }; listeners.forEach(listener => listener()); };

  function disconnect() {
    generation += 1;
    if (timer !== null) cancel(timer);
    timer = null;
    inFlight = false;
    link = null;
    if (state.status !== 'idle') set({ ...idle, theme: state.theme });
  }

  function connect(connection) {
    disconnect();
    const run = generation;
    link = connection;
    chosen = false;
    stored = null;
    const theme = resolveTheme({ local: connection.local });
    apply(theme);
    set({ ...idle, theme, status: 'loading' });
    Promise.resolve().then(() => connection.load()).then(value => {
      if (run !== generation) return;
      const revision = Math.max(state.revision, value?.revision ?? 0);
      if (value?.revision > 0) stored = value.theme;
      if (chosen) { set({ revision, status: 'ready' }); return; }
      const next = resolveTheme({ stored: value, local: connection.local });
      apply(next);
      connection.cache(next);
      set({ theme: next, revision, status: 'ready' });
    }).catch(cause => { if (run === generation) set({ status: 'ready', error: `No se pudo leer tu tema guardado. ${cause?.message ?? ''}`.trim() }); });
  }

  async function flush() {
    timer = null;
    if (inFlight || !link) return;
    const run = generation;
    const connection = link;
    inFlight = true;
    let retried = false;
    for (;;) {
      const wanted = state.theme;
      if (wanted === stored && state.revision > 0) { set({ saving: false }); break; }
      set({ saving: true });
      try {
        const saved = await connection.save({ theme: wanted, revision: state.revision });
        if (run !== generation) return;
        stored = saved?.theme ?? wanted;
        set({ revision: saved?.revision ?? state.revision });
        // A newer choice while this one was in flight: send it now, unless its own timer is still waiting.
        if (state.theme !== wanted) { if (timer === null) continue; break; }
        set({ saving: false, notice: `Tema ${themeLabel(wanted).toLowerCase()} guardado.` });
        break;
      } catch (cause) {
        if (run !== generation) return;
        if (cause?.status === 409 && !retried) {
          retried = true;
          const latest = await Promise.resolve().then(() => connection.load()).catch(() => null);
          if (run !== generation) return;
          if (latest) {
            if (latest.revision > 0) stored = latest.theme;
            set({ revision: latest.revision ?? state.revision });
            continue;
          }
        }
        set({ saving: false, error: `No se pudo guardar el tema. ${cause?.message ?? ''}`.trim() });
        break;
      }
    }
    inFlight = false;
  }

  function choose(theme) {
    apply(theme);
    if (!link) { set({ theme }); return; }
    chosen = true;
    link.cache(theme);
    set({ theme, error: '', notice: '' });
    if (timer !== null) cancel(timer);
    timer = schedule(flush, delay);
  }

  /**
   * A preferences answer of another write (round-density S14: a layout save creates the row with revision 1). A newer
   * revision becomes the one the next theme save sends, so it is not answered "Stale revision"; the screen never changes.
   */
  function observe(value) {
    const revision = value?.revision;
    if (!link || !Number.isInteger(revision) || revision <= state.revision) return;
    if (readTheme(value.theme)) stored = value.theme;
    set({ revision });
  }

  return {
    get: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    connect, disconnect, choose, observe,
  };
}

export const themePreferenceIdle = idle;
