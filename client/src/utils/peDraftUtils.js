export const getDraftRestoreAllowedStatuses = (formType) => {
  switch (formType) {
    case 'self-rating':
      return ['self-rating'];
    case 'supervisor-rating':
      // Allow HR to restore adherenceCRR drafts during self-rating through evaluator3-review stages
      return ['self-rating', 'supervisor-rating', 'under-review', 'evaluator2-review', 'evaluator3-review'];
    case 'evaluator2-rating':
      return ['evaluator2-review'];
    case 'evaluator3-rating':
      return ['evaluator3-review'];
    case 'deliberation':
      return ['deliberation'];
    default:
      return [];
  }
};

export const hasMeaningfulDraftData = (...groups) => groups.some((group) => {
  if (group == null) return false;
  if (typeof group !== 'object') return String(group).trim() !== '';

  return Object.values(group).some((value) => {
    if (value == null) return false;
    if (typeof value === 'number') return value > 0;
    if (typeof value === 'string') return value.trim() !== '';
    if (typeof value === 'object') return hasMeaningfulDraftData(value);
    return Boolean(value);
  });
});

export const shouldRestoreDraft = ({ pe, formType, draftSavedAt, finalSavedAt }) => {
  if (!pe || !draftSavedAt) return false;

  const allowedStatuses = getDraftRestoreAllowedStatuses(formType);
  if (!allowedStatuses.length) return false;

  const currentStatus = String(pe?.status || '').trim();
  if (!allowedStatuses.includes(currentStatus)) return false;

  const draftDate = new Date(draftSavedAt);
  const finalDate = finalSavedAt ? new Date(finalSavedAt) : null;

  if (!draftDate || Number.isNaN(draftDate.getTime())) return false;
  
  // If final submission exists and is valid, check if draft is newer
  if (finalDate && !Number.isNaN(finalDate.getTime())) {
    return draftDate.getTime() > finalDate.getTime();
  }
  
  // Only restore if no final submission exists (user never submitted)
  return !finalDate;
};
