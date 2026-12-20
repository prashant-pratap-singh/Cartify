import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useRazorpay } from '../hooks/useRazorpay';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConfirmDialog from '../components/ConfirmDialog';
import OrderSummary from '../components/OrderSummary';
import { formatAddress } from '../utils/address';
import { ErrorState, Loader, StatusBadge } from '../components/Feedback';
import { formatDateTime, formatPrice, shortId } from '../utils/format';
import '../styles/cart.css';

function Timeline({ order }) {
  const steps = [
    ['Order placed', order.createdAt],
    ['Payment received', order.paidAt],
    ['Shipped', order.shippedAt],
    ['Delivered', order.deliveredAt],
  ];
  return (
    <ol className="timeline">
      {steps.map(([label, at]) => (
        <li key={label} className={at ? 'done' : ''}>
          {label}
          {at && <time dateTime={at}>{formatDateTime(at)}</time>}
        </li>
      ))}
      {order.status === 'Cancelled' && (
        <li className="done cancelled">
          Cancelled{order.cancelReason ? `: ${order.cancelReason}` : ''}
          {order.cancelledAt && <time dateTime={order.cancelledAt}>{formatDateTime(order.cancelledAt)}</time>}
        </li>
      )}
    </ol>
  );
}

function RefundNote({ order }) {
  const status = order.payment?.refundStatus;
  if (!status || status === 'none') return null;
  const text = {
    pending: 'A refund has been started. It usually reaches your account in 5–7 working days.',
    processed: 'Your refund has been processed.',
    failed: 'We couldn’t start your refund automatically. Our team has been notified and will process it manually.',
  }[status];
  return <div className={`alert ${status === 'failed' ? 'alert-warning' : 'alert-info'}`}>{text}</div>;
}

const OrderDetail = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const pay = useRazorpay();
  const { data: order, error, loading, reload, setData } = useApi(`/orders/${id}`);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(''); // '' | 'cancel' | 'pay'

  if (loading) return <Loader label="Loading order…" />;
  if (error) {
    return error.status === 404 || error.status === 400 ? (
      <div className="empty-state">
        <h3>Order not found</h3>
        <p>It may belong to a different account.</p>
        <Link to="/orders" className="btn">My orders</Link>
      </div>
    ) : <ErrorState message={error.message} onRetry={reload} />;
  }
  if (!order) return null;

  const awaitingPayment = order.status === 'Pending' && !order.isPaid;
  const expired = awaitingPayment && order.expiresAt && new Date(order.expiresAt) < new Date();
  const cancellable = order.status === 'Pending' || order.status === 'Paid';

  const retryPayment = async () => {
    setBusy('pay');
    try {
      const details = await api(`/orders/${order._id}/pay`, { method: 'POST' });
      const result = await pay({ ...details, user });
      if (result.status === 'paid') {
        setData(result.order);
        toast.success('Payment received. Thank you!');
      }
    } catch (err) {
      toast.error(err.message);
      if (err.code === 'ORDER_EXPIRED' || err.code === 'ALREADY_PAID') reload();
    } finally {
      setBusy('');
    }
  };

  const cancel = async () => {
    setBusy('cancel');
    try {
      const updated = await api(`/orders/${order._id}/cancel`, { method: 'POST', body: {} });
      setData(updated);
      toast.success('Order cancelled');
    } catch (err) {
      toast.error(err.message);
      reload();
    } finally {
      setBusy('');
      setConfirmCancel(false);
    }
  };

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/orders">My orders</Link> / <span>#{shortId(order._id)}</span>
      </nav>
      <div className="page-header">
        <div>
          <h1 className="row">Order #{shortId(order._id)} <StatusBadge status={order.status} /></h1>
          <p>Placed {formatDateTime(order.createdAt)}</p>
        </div>
        {cancellable && (
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmCancel(true)} disabled={Boolean(busy)}>
            Cancel order
          </button>
        )}
      </div>

      <div className="commerce-layout">
        <div className="stack">
          {awaitingPayment && !expired && (
            <div className="alert alert-warning row-between" role="status">
              <span>Payment pending. Your items are held until {formatDateTime(order.expiresAt)}.</span>
              <button type="button" className="btn btn-sm" onClick={retryPayment} disabled={Boolean(busy)}>
                {busy === 'pay' ? 'Opening…' : `Pay ${formatPrice(order.totalAmount)}`}
              </button>
            </div>
          )}
          {expired && <div className="alert alert-info">This order wasn’t paid in time and will be cancelled shortly.</div>}
          <RefundNote order={order} />

          <section className="card" aria-labelledby="items-heading">
            <h2 id="items-heading" className="card-title">Items</h2>
            <ul className="order-items" role="list">
              {order.items.map((i) => (
                <li key={i.productId} className="order-item">
                  {i.imageUrl ? <img src={i.imageUrl} alt="" /> : <span />}
                  <div>
                    <Link to={`/product/${i.productId}`} className="link">{i.name}</Link>
                    <div className="subtle">{formatPrice(i.price)} × {i.qty}</div>
                  </div>
                  <strong>{formatPrice(i.price * i.qty)}</strong>
                </li>
              ))}
            </ul>
          </section>

          <div className="form-grid">
            <section className="card" aria-labelledby="addr-heading">
              <h2 id="addr-heading" className="card-title">Shipping to</h2>
              <p><strong>{order.address.fullName}</strong></p>
              <p className="muted">{formatAddress(order.address)}</p>
              {order.address.phone && <p className="muted">{order.address.phone}</p>}
            </section>
            <section className="card" aria-labelledby="progress-heading">
              <h2 id="progress-heading" className="card-title">Progress</h2>
              <Timeline order={order} />
            </section>
          </div>
        </div>

        <OrderSummary
          title="Payment"
          showShippingHint={false}
          totals={{ itemsPrice: order.itemsPrice ?? order.totalAmount, shippingPrice: order.shippingPrice ?? 0, totalAmount: order.totalAmount }}
        >
          <p className="subtle">
            {order.isPaid
              ? <>Paid {formatDateTime(order.paidAt)}{order.payment?.razorpayPaymentId && <><br /><span className="mono">{order.payment.razorpayPaymentId}</span></>}</>
              : 'Not paid'}
          </p>
        </OrderSummary>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this order?"
        message={order.isPaid
          ? 'Your payment will be refunded to the original payment method.'
          : 'The items will be released and the order closed.'}
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        danger
        busy={busy === 'cancel'}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={cancel}
      />
    </>
  );
};

export default OrderDetail;
