import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { ErrorState, Loader, StatusBadge } from '../components/Feedback';
import { formatDate, formatPrice, shortId } from '../utils/format';

const STATUS_ORDER = ['Pending', 'Paid', 'Shipped', 'Delivered', 'Cancelled'];

const Kpi = ({ label, value, note }) => (
  <div className="kpi">
    <div className="kpi-label">{label}</div>
    <div className="kpi-value">{value}</div>
    {note && <div className="kpi-note">{note}</div>}
  </div>
);

const AdminDashboard = () => {
  const { data: stats, error, loading, reload } = useApi('/analytics');

  if (loading) return <Loader label="Loading dashboard…" />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  if (!stats) return null;

  const maxStatus = Math.max(1, ...Object.values(stats.ordersByStatus));

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p>Store overview. Revenue counts paid orders that were not cancelled.</p>
        </div>
      </div>

      {stats.refundsNeedingAttention > 0 && (
        <div className="alert alert-warning" role="alert" style={{ marginBottom: 16 }}>
          {stats.refundsNeedingAttention} refund{stats.refundsNeedingAttention === 1 ? '' : 's'} could not be issued automatically.{' '}
          <Link to="/admin/orders?refund=failed" className="link">Review them</Link>
        </div>
      )}

      <section className="kpi-grid" aria-label="Key figures">
        <Kpi label="Revenue" value={formatPrice(stats.totalRevenue)} note={`${stats.paidOrders} paid order${stats.paidOrders === 1 ? '' : 's'}`} />
        <Kpi label="Orders" value={stats.totalOrders} note={`${stats.ordersByStatus.Pending} awaiting payment`} />
        <Kpi label="To ship" value={<Link to="/admin/orders?status=Paid" className="link">{stats.ordersByStatus.Paid}</Link>} note="Paid, not yet shipped" />
        <Kpi label="Customers" value={stats.totalUsers} />
        <Kpi label="Products" value={stats.totalProducts} note={`${stats.lowStockCount} low on stock`} />
      </section>

      <div className="dash-grid">
        <section className="card" aria-labelledby="recent-heading">
          <div className="row-between">
            <h2 id="recent-heading" className="card-title">Recent orders</h2>
            <Link to="/admin/orders" className="link subtle">All orders</Link>
          </div>
          {stats.recentOrders.length === 0 ? (
            <p className="muted">No orders yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Order</th><th>Customer</th><th>Date</th><th>Status</th><th className="num">Total</th></tr>
                </thead>
                <tbody>
                  {stats.recentOrders.map((o) => (
                    <tr key={o._id}>
                      <td><Link to={`/admin/orders/${o._id}`} className="link mono">#{shortId(o._id)}</Link></td>
                      <td>{o.userId?.name || <span className="subtle">Deleted account</span>}</td>
                      <td>{formatDate(o.createdAt)}</td>
                      <td><StatusBadge status={o.status} /></td>
                      <td className="num">{formatPrice(o.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card" aria-labelledby="status-heading">
          <h2 id="status-heading" className="card-title">Orders by status</h2>
          <div className="status-bars">
            {STATUS_ORDER.map((s) => (
              <Link key={s} to={`/admin/orders?status=${s}`} className="status-bar" aria-label={`${s}: ${stats.ordersByStatus[s]} orders`}>
                <StatusBadge status={s} />
                <span className="track" aria-hidden="true">
                  <span className="fill" style={{ width: `${(stats.ordersByStatus[s] / maxStatus) * 100}%` }} />
                </span>
                <span className="num">{stats.ordersByStatus[s]}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <section className="card" aria-labelledby="stock-heading">
        <div className="row-between">
          <h2 id="stock-heading" className="card-title">
            Low stock (≤ {stats.lowStockThreshold})
            {stats.lowStockCount > stats.lowStock.length && <span className="subtle"> · showing {stats.lowStock.length} of {stats.lowStockCount}</span>}
          </h2>
          <Link to="/admin/products?sort=stock_asc" className="link subtle">Inventory</Link>
        </div>
        {stats.lowStock.length === 0 ? (
          <p className="muted">Every product is well stocked.</p>
        ) : (
          <ul className="plain-list stack-sm" role="list">
            {stats.lowStock.map((p) => (
              <li key={p._id} className="row-between">
                <Link to={`/admin/products/${p._id}/edit`} className="cell-product">
                  <img src={p.imageUrl} alt="" />
                  <span>{p.name}</span>
                </Link>
                <span className={`badge ${p.stock === 0 ? 'badge-danger' : 'badge-warning'}`}>
                  {p.stock === 0 ? 'Out of stock' : `${p.stock} left`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
};

export default AdminDashboard;
