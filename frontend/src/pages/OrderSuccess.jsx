import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { Loader } from '../components/Feedback';
import { formatPrice, shortId } from '../utils/format';
import '../styles/cart.css';

const OrderSuccess = () => {
  const [params] = useSearchParams();
  const id = params.get('order');
  // The page confirms what the server recorded, not just that the browser
  // reached this URL.
  const { data: order, loading, error } = useApi(id ? `/orders/${id}` : null);

  if (loading) return <Loader label="Confirming your order…" />;

  if (!id || error || !order?.isPaid) {
    return (
      <div className="success-panel">
        <h1>We couldn’t confirm this payment</h1>
        <p className="muted">
          {error ? error.message : 'Check the order page for its latest status. If money left your account, it will be matched to the order automatically or refunded.'}
        </p>
        <Link to={id && !error ? `/orders/${id}` : '/orders'} className="btn">View my orders</Link>
      </div>
    );
  }

  return (
    <div className="success-panel">
      <div className="success-mark" aria-hidden="true">✓</div>
      <h1>Thank you, your order is confirmed</h1>
      <p className="muted">
        Order <span className="mono">#{shortId(order._id)}</span> · {formatPrice(order.totalAmount)} paid.
        We’ll email you when it ships.
      </p>
      <div className="row">
        <Link to={`/orders/${order._id}`} className="btn">View order</Link>
        <Link to="/shop" className="btn btn-ghost">Continue shopping</Link>
      </div>
    </div>
  );
};

export default OrderSuccess;
