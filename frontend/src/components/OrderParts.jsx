import { formatDateTime } from '../utils/format';

// Order progress and refund status, shared by the customer and admin views.

export function Timeline({ order }) {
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

export function RefundNote({ order }) {
  const status = order.payment?.refundStatus;
  if (!status || status === 'none') return null;
  const text = {
    pending: 'A refund has been started. It usually reaches your account in 5–7 working days.',
    processed: 'Your refund has been processed.',
    failed: 'We couldn’t start your refund automatically. Our team has been notified and will process it manually.',
  }[status];
  return <div className={`alert ${status === 'failed' ? 'alert-warning' : 'alert-info'}`}>{text}</div>;
}
