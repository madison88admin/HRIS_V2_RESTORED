// Standardized employee field accessors (READ-ONLY)
// Do not modify this file directly. Reference only.

export const EMPLOYEE_FIELDS = {
  firstName:      (e) => e?.personalInfo?.firstName ?? e?.firstName ?? '',
  lastName:       (e) => e?.personalInfo?.lastName  ?? e?.lastName  ?? '',
  fullName:       (e) => [EMPLOYEE_FIELDS.firstName(e), EMPLOYEE_FIELDS.lastName(e)].join(' ').trim(),
  hireDate:       (e) => e?.employmentInfo?.hireDate ?? e?.dateOfEmployment ?? e?.createdAt ?? null,
  status:         (e) => e?.status ?? (e?.isActive ? 'active' : 'inactive'),
  department:     (e) => e?.employmentInfo?.department ?? e?.department ?? '',
  position:       (e) => e?.employmentInfo?.position  ?? e?.positionTitle  ?? e?.position ?? '',
  classification: (e) => e?.employmentInfo?.classification ?? e?.classification ?? e?.employmentType ?? '',
  email:          (e) => e?.companyEmail ?? e?.email ?? '',
  role:           (e) => e?.role ?? '',
};

export const formatHireDate = (e) => {
  const d = EMPLOYEE_FIELDS.hireDate(e);
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-PH', { year:'numeric', month:'short', day:'numeric' });
};
