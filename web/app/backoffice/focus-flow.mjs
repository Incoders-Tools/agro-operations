// S5 (menu round): in the OT sheet, completing a field moves the focus to the next field still empty, in reading order.
// The choice is pure (nextEmptyId over control descriptors); the DOM helpers below read the descriptors from a form.

/**
 * The id of the first control after `currentId` that is empty, enabled and visible; `fallbackId` (the submit button)
 * when none is left, or null without one. An unknown `currentId` searches from the top. Earlier empty controls are not
 * revisited: an optional field may be left empty on purpose, and the validation points at a missing required one.
 */
export function nextEmptyId(controls, currentId, fallbackId = null) {
  const start = controls.findIndex(control => control.id === currentId) + 1;
  return controls.slice(start).find(control => control.empty && !control.disabled && !control.hidden)?.id ?? fallbackId;
}

/**
 * { id, empty, disabled, hidden } of one form control. A combobox is empty without a chosen value (data-value), whatever
 * its text; data-flow-empty="true|false" overrides the value, so a filter can stand for the block it filters.
 */
export function describeControl(element) {
  const { flowEmpty } = element.dataset ?? {};
  const value = element.getAttribute('role') === 'combobox' ? element.dataset?.value ?? '' : element.value ?? '';
  return {
    id: element.id,
    empty: flowEmpty === 'true' || (flowEmpty !== 'false' && !String(value).trim()),
    disabled: Boolean(element.disabled),
    hidden: element.getClientRects().length === 0,
  };
}

// Text-like fields, selects and textareas take part; checkboxes, radios and buttons do not.
const flowSelector = 'input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]),select,textarea';

/** The controls of `root` in DOM order, as descriptors. */
export const flowControls = root => [...root.querySelectorAll(flowSelector)].filter(element => element.id).map(describeControl);

/** The first visible, enabled submit button of `root`. */
export const submitButton = root => [...root.querySelectorAll('button[type=submit]')].find(button => !button.disabled && button.getClientRects().length > 0);

/** Moves the focus from `currentId` to the next empty control of `root`, else to its submit button. */
export function focusNextEmpty(root, currentId) {
  if (!root) return;
  const target = nextEmptyId(flowControls(root), currentId);
  (target ? root.ownerDocument.getElementById(target) : submitButton(root))?.focus();
}

// odd/tasks/round-polish-delete-notebook.md, S2: starting a new record (Nuevo, Descartar, after a create) or opening one
// to edit puts the cursor in the form's first field. The action asks for it (formFocus.request()) and the form's top bar
// takes the request when it mounts, so the first load of a screen never moves the focus.

/** The id of the first control that can be typed in: enabled, visible and not read-only; null without one. */
export const firstEditableId = controls => controls.find(control => !control.disabled && !control.hidden && !control.readOnly)?.id ?? null;

/**
 * request() marks that the user started a new or edit action; take() answers whether one is pending (once) and drops a
 * request older than `ttl` ms, such as one whose form never opened.
 */
export function createFocusRequests({ now = () => Date.now(), ttl = 1500 } = {}) {
  let at = null;
  return {
    request() { at = now(); },
    take() {
      const pending = at !== null && now() - at <= ttl;
      at = null;
      return pending;
    },
  };
}

export const formFocus = createFocusRequests();

// Fields of the form body: the top bar and an engineer note (its answer box) are not the record's fields.
const editableSelector = `${flowSelector},input[type=checkbox]`;
const outsideFields = '.bo-form-topbar, .bo-engineer-note, .bo-confirm';

/** The first editable field of `form` (firstEditableId), or null. */
export function firstFieldOf(form) {
  const controls = [...form.querySelectorAll(editableSelector)].filter(element => element.id && !element.closest(outsideFields));
  const id = firstEditableId(controls.map(element => ({
    id: element.id, disabled: Boolean(element.disabled), readOnly: Boolean(element.readOnly), hidden: element.getClientRects().length === 0,
  })));
  return id ? controls.find(element => element.id === id) : null;
}

/** Puts the cursor in the first editable field of `form`; returns that field, or null. */
export function focusFirstField(form) {
  const field = form ? firstFieldOf(form) : null;
  field?.focus();
  return field;
}

/**
 * Puts the cursor in the first field of the form `findForm()` returns, once it can take it: a side panel that just
 * opened may render or slide in over the next frames, so the attempt repeats on `schedule` (a frame) up to `tries`
 * times until the field holds the focus. Returns a function that cancels the pending attempt.
 */
export function focusFormWhenReady(findForm, { schedule, cancel, tries = 10 }) {
  let pending = null;
  let left = tries;
  const attempt = () => {
    pending = null;
    const form = findForm();
    const field = focusFirstField(form);
    if (field && form.ownerDocument.activeElement === field) return;
    if (--left > 0) pending = schedule(attempt);
  };
  attempt();
  return () => { if (pending !== null) cancel(pending); pending = null; };
}
