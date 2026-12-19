// Escape user-supplied text before interpolating it into HTML emails.
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

module.exports = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => MAP[c]);
