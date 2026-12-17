// The blocking loader (odd/tasks/round-polish-delete-notebook.md, S13): while any Busy zone reloads, one loader shows
// centred over the viewport and the app behind it is inert (blocking-overlay.jsx). Loads overlap, so each one holds the
// loader until it ends; the latest still running names it.

const idle = Object.freeze({ active: false, label: '' });

/** { acquire(label) -> release, get, subscribe }; `get()` returns the same snapshot until something changes. */
export function createBlocking() {
  const holds = [];
  const listeners = new Set();
  let snapshot = idle;

  function publish() {
    const latest = holds.at(-1);
    snapshot = latest ? Object.freeze({ active: true, label: latest.label }) : idle;
    listeners.forEach(listener => listener());
  }

  function acquire(label = '') {
    const hold = { label };
    holds.push(hold);
    publish();
    return () => {
      const index = holds.indexOf(hold);
      if (index < 0) return;
      holds.splice(index, 1);
      publish();
    };
  }

  return {
    acquire,
    get: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

export const blocking = createBlocking();
