import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { useListQuery } from '../hooks/useListQuery';
import SearchInput from '../components/SearchInput';
import { EmptyState, ErrorState, Loader, Pagination, StatusBadge } from '../components/Feedback';
import { formatDateTime, formatPrice, localDayRange, shortId } from '../utils/format';

const PAGE_SIZE = 20;
const DEFAULTS = { search: '', status: '', refund: '', from: '', to: '' };
const STATUSES = [
  ['', 'All statuses'],
  ['Pending', 'Awaiting payment'],
  ['Paid', 'Paid (to ship)'],
  ['Shipped', 'Shipped'],
  ['Delivered', 'Delivered'],
  ['Cancelled', 'Cancelled'],
];

const PaymentCell = ({ order }) => {
  const refund = order.payment?.refundStatus;
  if (refund === 'failed') return <span className="badge badge-danger">Refund failed</span>;
  if (refund === 'processed') return <span className="subtle">Refunded</span>;
  if (refund === 'pending') return <span className="subtle">Refund pending</span>;
  return order.isPaid ? <span className="text-success">Paid</span> : <span className="subtle">Unpaid</span>;
};

const AdminOrders = () => {
  const { values, update, queryString } = useListQuery(DEFAULTS);
  const rangeInvalid = values.from && values.to && values.from > values.to;
  const { data, previous, error, loading, reload } = useApi(
    rangeInvalid ? null : `/orders${queryString({ limit: PAGE_SIZE, ...localDayRange(values.from, values.to) })}`
  );
  const result = data || (loading ? previous : null);
  const filtered = Boolean(values.search || values.status || values.refund || values.from || values.to);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Orders</h1>
          {result && <p>{result.total} order{result.total === 1 ? '' : 's'}{filtered ? ' match' : ''}</p>}
        </div>
      </div>

      <div className="admin-toolbar" role="search">
        <SearchInput
          id="order-search"
          label="Search"
          placeholder="Order id, #short id, pay_… or customer"
          value={values.search}
          onSearch={(search) => update({ search })}
        />
        <div className="field">
          <label htmlFor="order-status">Status</label>
          <select id="order-status" className="select" value={values.status} onChange={(e) => update({ status: e.target.value })}>
            {STATUSES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="order-from">From</label>
          <input id="order-from" type="date" className="input" value={values.from} max={values.to || undefined} onChange={(e) => update({ from: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="order-to">To</label>
          <input id="order-to" type="date" className="input" value={values.to} min={values.from || undefined} onChange={(e) => update({ to: e.target.value })} />
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={values.refund === 'failed'} onChange={(e) => update({ refund: e.target.checked ? 'failed' : '' })} />
          Failed refunds only
        </label>
        {filtered && (
          <button type="button" className="btn btn-ghost" onClick={() => update({ search: '', status: '', refund: '', from: '', to: '' })}>
            Clear
          </button>
        )}
      </div>
      <p className="subtle" style={{ marginTop: -8, marginBottom: 12 }}>Dates are the day the order was placed, in your local time.</p>

      {rangeInvalid && <div className="alert alert-warning" role="alert">"From" must be on or before "To".</div>}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {!error && !rangeInvalid && !result && <Loader label="Loading orders…" />}
      {!error && result && result.orders.length === 0 && (
        filtered
          ? <EmptyState title="No matching orders" message="Try another search, status or date range." />
          : <EmptyState title="No orders yet" message="Orders appear here as soon as customers check out." />
      )}
      {!error && result && result.orders.length > 0 && (
        <>
          <div className="table-wrap" aria-busy={loading} style={{ opacity: loading ? 0.6 : 1 }}>
            <table className="table">
              <thead>
                <tr><th>Order</th><th>Customer</th><th>Placed</th><th>Status</th><th>Payment</th><th className="num">Total</th></tr>
              </thead>
              <tbody>
                {result.orders.map((o) => (
                  <tr key={o._id}>
                    <td><Link to={`/admin/orders/${o._id}`} className="link mono" aria-label={`Order ${shortId(o._id)}`}>#{shortId(o._id)}</Link></td>
                    <td>
                      {o.userId ? (
                        <>
                          {o.userId.name}
                          <span className="cell-sub">{o.userId.email}</span>
                        </>
                      ) : <span className="subtle">Deleted account</span>}
                    </td>
                    <td>{formatDateTime(o.createdAt)}</td>
                    <td><StatusBadge status={o.status} /></td>
                    <td><PaymentCell order={o} /></td>
                    <td className="num">{formatPrice(o.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-meta">
            <span>Page {result.page} of {result.pages}</span>
            <Pagination page={result.page} pages={result.pages} onChange={(page) => update({ page })} />
          </div>
        </>
      )}
    </>
  );
};

export default AdminOrders;
