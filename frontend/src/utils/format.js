const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

export const formatPrice = (value) => inr.format(Number(value) || 0);

export const formatDate = (value) =>
  new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export const formatDateTime = (value) =>
  new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const shortId = (id) => String(id).slice(-8).toUpperCase();

/**
 * Convert YYYY-MM-DD day pickers into an exact local-time range for the API:
 * from = local midnight of the first day, to = local midnight after the last
 * day (exclusive). Filters then match the local dates shown in tables.
 */
export function localDayRange(from, to) {
  const midnight = (day, addDays = 0) => {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d + addDays).toISOString();
  };
  const valid = (day) => /^\d{4}-\d{2}-\d{2}$/.test(day || '');
  return {
    from: valid(from) ? midnight(from) : '',
    to: valid(to) ? midnight(to, 1) : '',
  };
}
