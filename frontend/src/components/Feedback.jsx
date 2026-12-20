import { Link } from 'react-router-dom';

export const Loader = ({ label = 'Loading…' }) => (
  <div className="loader" role="status">
    <div className="spinner" aria-hidden="true" />
    <span>{label}</span>
  </div>
);

export const EmptyState = ({ title, message, actionLabel, actionTo, children }) => (
  <div className="empty-state">
    <h3>{title}</h3>
    {message && <p>{message}</p>}
    {actionLabel && actionTo && (
      <Link to={actionTo} className="btn">
        {actionLabel}
      </Link>
    )}
    {children}
  </div>
);

export const ErrorState = ({ message = 'Something went wrong.', onRetry }) => (
  <div className="empty-state" role="alert">
    <h3>Couldn't load this</h3>
    <p>{message}</p>
    {onRetry && (
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        Try again
      </button>
    )}
  </div>
);

export const Pagination = ({ page, pages, onChange }) => {
  if (!pages || pages <= 1) return null;
  const nums = [];
  for (let n = Math.max(1, page - 2); n <= Math.min(pages, page + 2); n += 1) nums.push(n);
  return (
    <nav className="pagination" aria-label="Pagination">
      <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="Previous page">
        ‹
      </button>
      {nums[0] > 1 && <span className="subtle">…</span>}
      {nums.map((n) => (
        <button key={n} type="button" onClick={() => onChange(n)} aria-current={n === page ? 'page' : undefined}>
          {n}
        </button>
      ))}
      {nums[nums.length - 1] < pages && <span className="subtle">…</span>}
      <button type="button" onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="Next page">
        ›
      </button>
    </nav>
  );
};

const STATUS_STYLE = {
  Pending: 'badge-warning',
  Paid: 'badge-info',
  Shipped: 'badge-accent',
  Delivered: 'badge-success',
  Cancelled: 'badge-danger',
};

const STATUS_LABEL = { Pending: 'Awaiting payment' };

export const StatusBadge = ({ status }) => (
  <span className={`badge ${STATUS_STYLE[status] || ''}`}>{STATUS_LABEL[status] || status}</span>
);
