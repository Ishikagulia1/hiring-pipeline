export const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired'];
export const STAGE_LABELS = { applied: 'Applied', screening: 'Screening', interview: 'Interview', offer: 'Offer', hired: 'Hired', rejected: 'Rejected' };
export const STAGE_COLORS = { applied: '#64748B', screening: '#2B7A9E', interview: '#6B5CA5', offer: '#C77D1A', hired: '#2F6F5E', rejected: '#C2410C' };
export const SOURCES = ['referral', 'linkedin', 'careers_site', 'job_board', 'agency', 'other'];
export const SOURCE_LABELS = { referral: 'Referral', linkedin: 'LinkedIn', careers_site: 'Careers site', job_board: 'Job board', agency: 'Agency', other: 'Other' };
export const RECOMMENDATIONS = { strong_yes: 'Strong yes', yes: 'Yes', no: 'No', strong_no: 'Strong no' };

export const stageLabel = (s) => STAGE_LABELS[s] || s;
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtWeek = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const toInputDateTime = (d = new Date()) => {
  const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
};
