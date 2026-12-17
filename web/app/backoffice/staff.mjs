// Company staff (S3, L2): list request and row summary. The form and payload come from the `staff` entity in schema.mjs.

import { optionLabel, staffRoles } from './schema.mjs';

export { staffRoles };

/** The list request with the role and active filters ('true' or 'false'), each only when set. */
export function staffQuery({ role, active } = {}) {
  const params = new URLSearchParams();
  if (role) params.set('role', role);
  if (active) params.set('active', active);
  const query = params.toString();
  return query ? `staff?${query}` : 'staff';
}

/** One staff row: title, role, licence and phone; a member who left shows the list's "De baja" pill (round-polish S8). */
export const staffDetail = row => [
  row.title, optionLabel(staffRoles, row.role), row.licenseNumber && `Matrícula ${row.licenseNumber}`, row.phone,
].filter(Boolean).join(' · ');
