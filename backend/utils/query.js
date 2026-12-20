const v = require('./validate');

/** Read ?page and ?limit, validated and capped. */
function pagination(query, { defaultLimit = 10, maxLimit = 50 } = {}) {
  const page = v.number(query.page, 'page', { required: false, min: 1, integer: true }) || 1;
  const limit = v.number(query.limit, 'limit', { required: false, min: 1, max: maxLimit, integer: true }) || defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
}

/** Standard paginated response body. */
const paged = (key, items, { page, limit }, total) => ({
  [key]: items,
  page,
  pages: Math.max(1, Math.ceil(total / limit)),
  total,
});

/** Escape user input before building a RegExp from it (no regex injection). */
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DAY_MS = 24 * 60 * 60 * 1000;
const isDateOnly = (s) => typeof s === 'string' && s.length === 10;

/**
 * Read ?from and ?to into a Mongo range. A date-only `to` includes that whole
 * day (dates are UTC). Returns undefined when neither is given.
 */
function dateRange(query, { maxDays } = {}) {
  const from = v.date(query.from, 'from', { required: false });
  let to = v.date(query.to, 'to', { required: false });
  if (to && isDateOnly(query.to)) to = new Date(to.getTime() + DAY_MS);
  if (from && to && from >= to) throw v.bad('from must be before to');
  if (maxDays && from && to && to - from > maxDays * DAY_MS) throw v.bad(`Choose a range of at most ${maxDays} days`);
  if (!from && !to) return undefined;
  const range = {};
  if (from) range.$gte = from;
  if (to) range.$lt = to;
  return range;
}

module.exports = { pagination, paged, escapeRegex, dateRange, DAY_MS };
