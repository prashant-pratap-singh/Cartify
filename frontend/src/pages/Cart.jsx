import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { clearCart, MAX_PER_ITEM, removeFromCart, setQuantity } from '../redux/cartSlice';
import { useCartQuote } from '../hooks/useCartQuote';
import { useAuth } from '../context/AuthContext';
import QuantityStepper from '../components/QuantityStepper';
import OrderSummary from '../components/OrderSummary';
import ConfirmDialog from '../components/ConfirmDialog';
import { EmptyState, ErrorState } from '../components/Feedback';
import { formatPrice } from '../utils/format';
import '../styles/product.css';
import '../styles/cart.css';

const Cart = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { items, quote, stale, error, loading, issuesById, refresh } = useCartQuote();
  const [confirmClear, setConfirmClear] = useState(false);

  if (items.length === 0) {
    return (
      <>
        <div className="page-header"><h1>Your cart</h1></div>
        <EmptyState
          title="Your cart is empty"
          message="Browse the catalogue and add something you like."
          actionLabel="Start shopping"
          actionTo="/shop"
        />
      </>
    );
  }

  const shown = quote || stale;
  const hasIssues = Boolean(quote?.issues?.length);
  const canCheckout = Boolean(quote) && !hasIssues && !loading;
  const count = items.reduce((n, i) => n + i.qty, 0);

  const checkout = () => navigate(user ? '/checkout' : '/login', user ? undefined : { state: { from: { pathname: '/checkout' } } });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Your cart</h1>
          <p>{count} item{count === 1 ? '' : 's'}</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmClear(true)}>Clear cart</button>
      </div>

      <div className="commerce-layout">
        <section aria-label="Cart items" className="stack">
          {hasIssues && (
            <div className="alert alert-warning" role="alert">
              Some items need your attention before checkout. Adjust or remove the highlighted products.
            </div>
          )}
          {error && <ErrorState message={`We couldn't check current prices: ${error.message}`} onRetry={refresh} />}

          <ul className="cart-lines" role="list">
            {items.map((item) => {
              const issue = issuesById.get(item.productId);
              const gone = issue && issue.name === undefined;
              const limit = Math.max(1, Math.min(MAX_PER_ITEM, item.stock ?? MAX_PER_ITEM));
              return (
                <li key={item.productId} className={`cart-line${issue ? ' has-issue' : ''}`}>
                  <img src={item.imageUrl} alt="" />
                  <div className="cart-line-info">
                    {gone ? <strong>{item.name}</strong> : <Link to={`/product/${item.productId}`}>{item.name}</Link>}
                    <span className="subtle">{formatPrice(item.price)} each</span>
                    {issue && <span className="cart-line-issue">{issue.issue}</span>}
                  </div>
                  <div className="cart-line-actions">
                    {!gone && item.stock > 0 && (
                      <QuantityStepper
                        label={`Quantity of ${item.name}`}
                        value={item.qty}
                        max={limit}
                        onChange={(qty) => dispatch(setQuantity({ productId: item.productId, qty }))}
                      />
                    )}
                    {!issue && <span className="cart-line-total">{formatPrice(item.price * item.qty)}</span>}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => dispatch(removeFromCart(item.productId))}
                      aria-label={`Remove ${item.name} from cart`}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <Link to="/shop" className="link subtle">← Continue shopping</Link>
        </section>

        <OrderSummary totals={shown} loading={loading}>
          <button type="button" className="btn btn-lg btn-block" onClick={checkout} disabled={!canCheckout}>
            {loading ? 'Updating…' : user ? 'Proceed to checkout' : 'Log in to check out'}
          </button>
          <p className="subtle" style={{ textAlign: 'center' }}>Prices and stock are confirmed again when you pay.</p>
        </OrderSummary>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear your cart?"
        message="All items will be removed. This can't be undone."
        confirmLabel="Clear cart"
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          dispatch(clearCart());
          setConfirmClear(false);
        }}
      />
    </>
  );
};

export default Cart;
