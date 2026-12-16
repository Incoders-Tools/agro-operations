// Expired sessions (odd/tasks/session-theme-fields.md, S1). Any 401 of a protected call while signed in ends the session
// in the UI once: api.mjs reports every answer to the gate and dispatches sessionEndedEvent on window; the backoffice root
// listens, shows the login with sessionExpiredNotice and, after signing in again, reopens the same address and section.

export const sessionEndedEvent = 'bo:session-ended';
export const sessionExpiredNotice = 'Tu sesión venció. Ingresa de nuevo.';

// The login POST and the GET probe (session), the login options and the logout answer 401 on their own terms.
const sessionPaths = new Set(['session', 'session/options', 'session/logout']);

/** Whether an API answer ends the signed-in session: a 401 of any call but the session's own ones. */
export const endsSession = ({ status, path, signedIn }) => status === 401 && Boolean(signedIn) && !sessionPaths.has(String(path ?? '').split('?')[0]);

/**
 * Whether a session is open, and `report(answer)`: true for the first answer that ends it, false for every later one
 * until `start()` marks a new session. Parallel failing calls thus end it once.
 */
export function createSessionGate() {
  let signedIn = false;
  return {
    start() { signedIn = true; },
    stop() { signedIn = false; },
    get signedIn() { return signedIn; },
    report(answer) {
      if (!endsSession({ ...answer, signedIn })) return false;
      signedIn = false;
      return true;
    },
  };
}

/** Where the session ended: the address (path, query and hash) and the open section with its params. */
export const resumePoint = (location, section, params = {}) => ({
  href: `${location?.pathname ?? ''}${location?.search ?? ''}${location?.hash ?? ''}`, section, params,
});

/**
 * The section and address to open after logging in: the resume point, else the entry section (`landing`). A section the
 * new identity cannot open (`canOpen`) gives way to the entry section, at the same address.
 */
export function resumeTarget(resume, landing, canOpen = () => true) {
  if (!resume || !canOpen(resume.section)) return { section: landing, params: {}, href: resume?.href ?? null };
  return { section: resume.section, params: resume.params ?? {}, href: resume.href ?? null };
}
