// Per-user layout choices (odd/tasks/round-density-notes-dashboard.md, S14 and S16): whether a section's create panel is
// shown or hidden and whether its list shows as a list or as cards. Like the theme (theme-preference.mjs), a choice
// applies to the screen and to the identity's localStorage cache in the same call, so a section renders with it at once;
// the API (PUT /me/preferences/layout, last write wins) is told later, in the background: one debounced save per
// section, never two of one section at once, a failure retried once and then left to the local cache, with no error
// on screen. Connecting reads the cache synchronously and the API layout then fills in.

/** A section key as the API accepts it. */
export const layoutSectionPattern = /^[a-z0-9-]{1,64}$/;
export const panelStates = ['shown', 'hidden'];
export const viewModes = ['list', 'cards'];
/** The options of the List/Cards switch (S16). */
export const viewOptions = [{ value: 'list', label: 'Lista' }, { value: 'cards', label: 'Tarjetas' }];
export const emptyLayout = Object.freeze({ panels: Object.freeze({}), views: Object.freeze({}) });

const keyPrefix = 'terra-ia.backoffice.layout:';

/** The localStorage key of one identity's cached layout; null without an email. */
export function layoutStorageKey(email) {
  const identity = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return identity ? `${keyPrefix}${identity}` : null;
}

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function pick(map, allowed) {
  const result = {};
  if (!isObject(map)) return result;
  for (const [section, value] of Object.entries(map)) if (layoutSectionPattern.test(section) && allowed.includes(value)) result[section] = value;
  return result;
}

/** A layout ({ panels, views }) from cached text or an API object; anything invalid is dropped. */
export function readLayout(value) {
  let data = value;
  if (typeof value === 'string') { try { data = JSON.parse(value); } catch { data = null; } }
  if (!isObject(data)) return { panels: {}, views: {} };
  return { panels: pick(data.panels, panelStates), views: pick(data.views, viewModes) };
}

/** A copy of `layout` with one section's panel and/or view choice. */
export function withChoice(layout, section, { panel, view } = {}) {
  return {
    panels: panel ? { ...layout.panels, [section]: panel } : layout.panels,
    views: view ? { ...layout.views, [section]: view } : layout.views,
  };
}

/** One section's choices; without a stored one, the panel is shown and the view is `defaults.view` (a list). */
export function sectionLayout(layout, section, { panel = 'shown', view = 'list' } = {}) {
  return { panel: layout.panels[section] ?? panel, view: layout.views[section] ?? view };
}

/** S14: a hidden panel still shows while a record is edited, without changing the stored choice. */
export const panelVisible = (panel, editing) => panel !== 'hidden' || Boolean(editing);

/** The classes of a list-and-form grid: the panel hidden, and the slide enabled once the first render has painted. */
export const panelColumnsClass = (visible, motion) => ['bo-columns', !visible && 'bo-panel-hidden', motion && 'bo-panel-motion'].filter(Boolean).join(' ');

function cleanChoice({ panel, view } = {}) {
  const choice = {};
  if (panelStates.includes(panel)) choice.panel = panel;
  if (viewModes.includes(view)) choice.view = view;
  return choice;
}

/**
 * `schedule(fn, ms)` and `cancel(id)` are the timer; `delay` debounces the save of a section and `retryDelay` waits
 * before the single retry of a failed one. `connect({ local, cache, load, save, onSaved })` starts an identity: its
 * cached layout (text), a writer for that cache, the GET of /me/preferences, the PUT of one section's choice and a
 * listener for every saved answer (the theme store takes its revision).
 */
export function createLayoutPreference({ schedule, cancel, delay = 500, retryDelay = 10000 }) {
  let layout = emptyLayout;
  const listeners = new Set();
  let link = null;
  let generation = 0;
  // Per section: the choice not yet saved, its timer, whether a save is in flight and whether it was already retried.
  let pending = new Map();
  const timers = new Map();
  const inFlight = new Set();
  const retried = new Set();

  const set = next => { layout = next; listeners.forEach(listener => listener()); };

  function plan(section, ms) {
    if (timers.has(section)) cancel(timers.get(section));
    timers.set(section, schedule(() => flush(section), ms));
  }

  function disconnect() {
    generation += 1;
    timers.forEach(id => cancel(id));
    timers.clear();
    inFlight.clear();
    retried.clear();
    pending = new Map();
    link = null;
  }

  function connect(connection) {
    disconnect();
    const run = generation;
    link = connection;
    set(readLayout(connection.local));
    Promise.resolve().then(() => connection.load()).then(value => {
      if (run !== generation) return;
      // The API holds the latest choice of every section it knows; sections only this browser knows stay, and a choice
      // made since connecting wins over both.
      const server = readLayout(value?.layout);
      let next = { panels: { ...layout.panels, ...server.panels }, views: { ...layout.views, ...server.views } };
      for (const [section, choice] of pending) next = withChoice(next, section, choice);
      connection.cache(next);
      set(next);
    }).catch(() => { /* the cached layout stays */ });
  }

  async function flush(section) {
    timers.delete(section);
    const choice = pending.get(section);
    if (!choice || !link || inFlight.has(section)) return;
    const run = generation;
    const connection = link;
    pending.delete(section);
    inFlight.add(section);
    try {
      const saved = await connection.save({ section, ...choice });
      if (run !== generation) return;
      retried.delete(section);
      connection.onSaved?.(saved);
    } catch {
      if (run !== generation) return;
      const newer = pending.get(section);
      if (newer) pending.set(section, { ...choice, ...newer });
      else if (!retried.has(section)) { retried.add(section); pending.set(section, choice); plan(section, retryDelay); }
    } finally {
      if (run === generation) {
        inFlight.delete(section);
        // A choice made while this one was in flight goes now, unless its own timer is still waiting.
        if (pending.has(section) && !timers.has(section)) flush(section);
      }
    }
  }

  function choose(section, value) {
    const choice = cleanChoice(value);
    if (!layoutSectionPattern.test(section) || !Object.keys(choice).length) return;
    const next = withChoice(layout, section, choice);
    set(next);
    if (!link) return;
    link.cache(next);
    pending.set(section, { ...pending.get(section), ...choice });
    retried.delete(section);
    plan(section, delay);
  }

  return {
    get: () => layout,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    connect, disconnect, choose,
  };
}
