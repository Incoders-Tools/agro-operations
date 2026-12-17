'use client';

import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { blocking } from './blocking.mjs';
import { themeRootId } from './theme.mjs';

// odd/tasks/round-polish-delete-notebook.md, S13: the blocking loader. While any Busy zone reloads (records.jsx), one
// loader shows centred over the viewport whatever the scroll, and everything else in the backoffice root is inert and
// aria-busy: nothing behind it takes a click, the focus or a key. The overlay is a sibling of the app inside the themed
// root (shell.jsx), so it keeps the theme and is never inert itself. The focus held when the load started comes back.

// One frozen object: useSyncExternalStore needs a stable server snapshot or React warns about an infinite loop.
const idleSnapshot = Object.freeze({ active: false, label: '' });
const idle = () => idleSnapshot;
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function BlockingOverlay() {
  const { active, label } = useSyncExternalStore(blocking.subscribe, blocking.get, idle);
  useIsomorphicLayoutEffect(() => {
    if (!active) return undefined;
    const root = document.getElementById(themeRootId);
    if (!root) return undefined;
    const held = document.activeElement;
    const behind = [...root.children].filter(element => element.tagName !== 'SCRIPT' && !element.classList.contains('bo-blocking'));
    for (const element of behind) {
      element.inert = true;
      element.setAttribute('aria-busy', 'true');
    }
    return () => {
      for (const element of behind) {
        element.inert = false;
        element.removeAttribute('aria-busy');
      }
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && held instanceof HTMLElement && held !== document.body && held.isConnected) held.focus({ preventScroll: true });
    };
  }, [active]);
  if (!active) return null;
  return <div className="bo-blocking"><p className="bo-loading" role="status">{label}</p></div>;
}
