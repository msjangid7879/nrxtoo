export const formatJobNo = (rawJobNo) => {
  const s = String(rawJobNo ?? '').trim();
  if (!s) return '';
  return s.replace(/^JOB-/i, '');
};
