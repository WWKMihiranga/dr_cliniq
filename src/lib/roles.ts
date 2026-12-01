export const CLINIC_ROLES = ['MANAGER', 'DOCTOR', 'CASHIER', 'RECEPTIONIST'] as const;
export type ClinicRole = (typeof CLINIC_ROLES)[number];

export const ROLE_LABEL: Record<ClinicRole, string> = {
  MANAGER: 'Manager',
  DOCTOR: 'Doctor',
  CASHIER: 'Cashier',
  RECEPTIONIST: 'Receptionist',
};
