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
