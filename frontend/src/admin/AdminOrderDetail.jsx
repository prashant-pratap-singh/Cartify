import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import ConfirmDialog from '../components/ConfirmDialog';
import OrderSummary from '../components/OrderSummary';
import { Timeline } from '../components/OrderParts';
import { ErrorState, Loader, StatusBadge } from '../components/Feedback';
import { formatAddress } from '../utils/address';
import { formatDateTime, formatPrice, shortId } from '../utils/format';
import '../styles/cart.css';

const REFUND_LABEL = { pending: 'Refund started', processed: 'Refunded', failed: 'Refund failed: needs manual action' };

/**
 * The actions an admin may take for each status. "Paid" is never offered:
 * only a verified payment can set it.
 */
function actionsFor(order) {
  const list = [];
  if (order.status === 'Paid') {
    list.push({ key: 'Shipped', label: 'Mark shipped', title: 'Mark this order as shipped?', message: 'The customer will be emailed that their order is on its way.' });
  }
  if (order.status === 'Shipped') {
    list.push({ key: 'Delivered', label: 'Mark delivered', title: 'Mark this order as delivered?', message: 'The customer will be emailed, and can then review the products.' });
  }
  if (order.status === 'Pending' || order.status === 'Paid') {
    list.push({
      key: 'Cancelled',
      label: 'Cancel order',
      danger: true,
      title: 'Cancel this order?',
      message: order.isPaid
        ? `${formatPrice(order.totalAmount)} will be refunded to the customer's original payment method and the items returned to stock.`
        : 'The stock held for this unpaid order will be released.',
    });
  }
  return list;
}

const Row = ({ label, children }) => (
  <>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </>
);

const AdminOrderDetail = () => {
  const { id } = useParams();
  const toast = useToast();
  const { data: order, error, loading, reload, setData } = useApi(`/orders/${id}`);
  const [pending, setPending] = useState(null); // action being confirmed
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <Loader label="Loading order…" />;
  if (error) {
    return error.status === 404 || error.status === 400 ? (
      <div className="empty-state">
        <h3>Order not found</h3>
        <Link to="/admin/orders" className="btn">All orders</Link>
      </div>
    ) : <ErrorState message={error.message} onRetry={reload} />;
  }
  if (!order) return null;

  const customer = order.userId && typeof order.userId === 'object' ? order.userId : null;
  const actions = actionsFor(order);

  const run = async () => {
    setBusy(true);
    try {
      const updated = pending.key === 'Cancelled'
        ? await api(`/orders/${order._id}/cancel`, { method: 'POST', body: reason.trim() ? { reason: reason.trim() } : {} })
        : await api(`/orders/${order._id}/status`, { method: 'PUT', body: { status: pending.key } });
      // Keep the populated customer; the action endpoints return the bare order.
      setData({ ...updated, userId: order.userId });
      toast.success(pending.key === 'Cancelled' ? 'Order cancelled' : `Order marked ${pending.key.toLowerCase()}`);
    } catch (err) {
      toast.error(err.message);
      reload(); // e.g. 409: someone else changed it first
    } finally {
      setBusy(false);
      setPending(null);
      setReason('');
    }
  };

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/admin/orders">Orders</Link> / <span>#{shortId(order._id)}</span>
      </nav>
      <div className="page-header">
        <div>
          <h1 className="row">Order #{shortId(order._id)} <StatusBadge status={order.status} /></h1>
          <p>Placed {formatDateTime(order.createdAt)}</p>
        </div>
        {actions.length > 0 && (
          <div className="row">
            {actions.map((a) => (
              <button key={a.key} type="button" className={`btn ${a.danger ? 'btn-danger' : ''}`} onClick={() => setPending(a)}>
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="commerce-layout">
        <div className="stack">
          {order.payment?.refundStatus === 'failed' && (
            <div className="alert alert-warning" role="alert">
              The automatic refund of {formatPrice(order.totalAmount)} failed. Issue it manually from the Razorpay
              dashboard for payment <span className="mono">{order.payment.razorpayPaymentId}</span>.
            </div>
          )}

          <section className="card" aria-labelledby="items-heading">
            <h2 id="items-heading" className="card-title">Items</h2>
            <ul className="order-items" role="list">
              {order.items.map((i) => (
                <li key={i.productId} className="order-item">
                  {i.imageUrl ? <img src={i.imageUrl} alt="" /> : <span />}
                  <div>
                    <Link to={`/admin/products/${i.productId}/edit`} className="link">{i.name}</Link>
                    <div className="subtle">{formatPrice(i.price)} × {i.qty}</div>
                  </div>
                  <strong>{formatPrice(i.price * i.qty)}</strong>
                </li>
              ))}
            </ul>
          </section>

          <div className="form-grid">
            <section className="card" aria-labelledby="customer-heading">
              <h2 id="customer-heading" className="card-title">Customer</h2>
              {customer ? (
                <>
                  <p><strong>{customer.name}</strong></p>
                  <p className="break"><a className="link" href={`mailto:${customer.email}`}>{customer.email}</a></p>
                  <p><Link to={`/admin/orders?search=${encodeURIComponent(customer.email)}`} className="link subtle">Their orders</Link></p>
                </>
              ) : <p className="muted">Account deleted</p>}
              <h3 className="card-title" style={{ marginTop: 16 }}>Ship to</h3>
              <p><strong>{order.address.fullName}</strong></p>
              <p className="muted">{formatAddress(order.address)}</p>
              <p className="muted">{order.address.phone}</p>
            </section>
            <section className="card" aria-labelledby="progress-heading">
              <h2 id="progress-heading" className="card-title">Progress</h2>
              <Timeline order={order} />
              {order.cancelledBy && <p className="subtle" style={{ marginTop: 12 }}>Cancelled by {order.cancelledBy}</p>}
            </section>
          </div>
        </div>

        <OrderSummary
          title="Payment"
          showShippingHint={false}
          totals={{ itemsPrice: order.itemsPrice ?? order.totalAmount, shippingPrice: order.shippingPrice ?? 0, totalAmount: order.totalAmount }}
        >
          <dl className="detail-list compact">
            <Row label="Status">{order.isPaid ? <span className="text-success">Paid {formatDateTime(order.paidAt)}</span> : 'Not paid'}</Row>
            <Row label="Razorpay order"><span className="mono">{order.payment?.razorpayOrderId || '—'}</span></Row>
            <Row label="Payment"><span className="mono">{order.payment?.razorpayPaymentId || '—'}</span></Row>
            {order.payment?.lastFailureReason && <Row label="Last failure">{order.payment.lastFailureReason}</Row>}
            {order.payment?.refundStatus && order.payment.refundStatus !== 'none' && (
              <Row label="Refund">
                <span className={order.payment.refundStatus === 'failed' ? 'text-danger' : ''}>{REFUND_LABEL[order.payment.refundStatus]}</span>
                {order.payment.refundId && <span className="mono cell-sub">{order.payment.refundId}</span>}
              </Row>
            )}
          </dl>
        </OrderSummary>
      </div>

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title}
        message={pending?.message}
        confirmLabel={pending?.label}
        cancelLabel="Go back"
        danger={pending?.danger}
        busy={busy}
        onCancel={() => { setPending(null); setReason(''); }}
        onConfirm={run}
      >
        {pending?.key === 'Cancelled' && (
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="cancel-reason">Reason (shown to the customer)</label>
            <input id="cancel-reason" className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Cancelled by store" />
          </div>
        )}
      </ConfirmDialog>
    </>
  );
};

export default AdminOrderDetail;
