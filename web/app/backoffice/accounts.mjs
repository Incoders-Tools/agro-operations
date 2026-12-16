// Personal accounts (railway-staging S2): the login mode, the identity shown in the shell, the password checks and the
// Administración › Usuarios payloads. The API decides every rule again; these only shape requests and words.

/** The API's session/options says how to log in; anything but local-admin asks for email and password. */
export const loginMode = options => options?.mode === 'local-admin' ? 'local-admin' : 'accounts';

/** POST session body: the email (trimmed) only in accounts mode; the password exactly as typed. */
export const loginPayload = (mode, { email, password }) => mode === 'local-admin' ? { password } : { email: String(email ?? '').trim(), password };

export const accountRoles = [{ value: 'administrador', label: 'Administrador' }, { value: 'ingeniero', label: 'Ingeniero' }];
export const localAdminLabel = 'Administrador local temporal';
export const roleLabel = role => accountRoles.find(item => item.value === role)?.label ?? role ?? '';

/** The person's name in the shell: the display name, else the email. */
export const identityName = identity => identity?.displayName?.trim() || identity?.email || '';

/** The role in the shell; the local administrator keeps its own name. */
export const identityRole = identity => identity?.accountType === 'account' ? roleLabel(identity.role) : localAdminLabel;

/** Whether the identity is a personal account (it can change its password in Mi cuenta). */
export const isPersonalAccount = identity => identity?.accountType === 'account';

/** Administración › Usuarios is for administrator accounts only (the local administrator has no accounts to manage). */
export const canManageAccounts = identity => isPersonalAccount(identity) && identity.role === 'administrador';

/** Up to two capitals: "Ana Pérez" and "ana.perez@…" are AP, "admin@…" is AD. */
export function initialsOf(name) {
  const local = String(name ?? '').split('@')[0];
  const words = local.split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : local.trim().slice(0, 2);
  return (letters || '?').toUpperCase();
}

// The API's policy (POST session/password): 12 characters or more, upper and lower case letters and a digit.
export const passwordPolicyHint = 'Al menos 12 caracteres, con mayúsculas, minúsculas y un número.';
const meetsPolicy = value => value.length >= 12 && /\p{Lu}/u.test(value) && /\p{Ll}/u.test(value) && /\d/.test(value);

/** The show/hide button of a password field (S1): the input type, the button's name and whether it is pressed. */
export const passwordVisibility = shown => shown
  ? { type: 'text', label: 'Ocultar contraseña', pressed: true }
  : { type: 'password', label: 'Mostrar contraseña', pressed: false };

/** The first problem of a password change form before it is sent, or null. */
export function passwordProblem({ currentPassword, newPassword, repeatPassword }) {
  if (!meetsPolicy(newPassword ?? '')) return passwordPolicyHint;
  if (newPassword !== repeatPassword) return 'Las contraseñas nuevas no coinciden.';
  if (newPassword === currentPassword) return 'La nueva contraseña debe ser distinta de la actual.';
  return null;
}

/** The form of a new account (null) or of an existing one. */
export const accountForm = account => ({
  email: account?.email ?? '', displayName: account?.displayName ?? '', role: account?.role ?? 'ingeniero',
  staffId: account?.staffId ?? '', active: account?.active ?? true,
});

const staffOrNull = staffId => staffId || null;

/** POST accounts body. */
export const accountCreatePayload = form => ({
  email: form.email.trim(), displayName: form.displayName.trim(), role: form.role, staffId: staffOrNull(form.staffId),
});

/** PUT accounts/{id} body; the email never changes. */
export const accountUpdatePayload = (form, revision) => ({
  displayName: form.displayName.trim(), role: form.role, staffId: staffOrNull(form.staffId), active: form.active, revision,
});

const folded = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The accounts matching the search (name or email, accents ignored), the role and active ('true' or 'false'). */
export function filterAccounts(rows, { term = '', role = '', active = '' } = {}) {
  const wanted = folded(term).trim();
  return rows.filter(row => (!role || row.role === role) && (!active || String(row.active) === active)
    && (!wanted || folded(row.displayName).includes(wanted) || folded(row.email).includes(wanted)));
}
