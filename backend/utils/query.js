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

module.exports = { pagination, paged, escapeRegex };
