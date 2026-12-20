import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useCartQuote } from '../hooks/useCartQuote';
import { useRazorpay } from '../hooks/useRazorpay';
import { clearCart } from '../redux/cartSlice';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AddressForm from '../components/AddressForm';
import { EMPTY_ADDRESS, formatAddress, validateAddress } from '../utils/address';
import OrderSummary from '../components/OrderSummary';
import { EmptyState, ErrorState, Loader } from '../components/Feedback';
import { ShieldIcon } from '../components/Icons';
import { formatPrice } from '../utils/format';
import '../styles/cart.css';

const NEW = 'new';
const MAX_SAVED_ADDRESSES = 5;
const pickAddress = ({ fullName, phone, street, city, state, postalCode, country }) =>
  ({ fullName, phone, street, city, state, postalCode, country });

const Checkout = () => {
  const { user } = useAuth();
  const toast = useToast();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const pay = useRazorpay();
  const { items, quote, stale, error: quoteError, loading: quoting, refresh } = useCartQuote();
  const saved = useApi('/auth/me/addresses');

  const [choice, setChoice] = useState(null); // address id or NEW; null = default
  const [draft, setDraft] = useState({ ...EMPTY_ADDRESS, fullName: user?.name || '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveAddress, setSaveAddress] = useState(true);
  const [error, setError] = useState('');
  const [step, setStep] = useState('idle'); // idle | placing | paying

  if (items.length === 0 && step === 'idle') {
    return (
      <EmptyState title="Nothing to check out" message="Your cart is empty." actionLabel="Browse products" actionTo="/shop" />
    );
  }
  if (saved.loading) return <Loader label="Preparing checkout…" />;

  const addresses = saved.data || [];
  const selected = choice ?? (addresses.find((a) => a.isDefault)?._id || (addresses[0]?._id ?? NEW));
  const usingNew = selected === NEW;
  const busy = step !== 'idle';
  const hasIssues = Boolean(quote?.issues?.length);

  const placeOrder = async (e) => {
    e.preventDefault();
    setError('');

    let address;
    if (usingNew) {
      const errors = validateAddress(draft);
      setFieldErrors(errors);
      if (Object.keys(errors).length) {
        document.getElementById(`ship-${Object.keys(errors)[0]}`)?.focus();
        return;
      }
      address = pickAddress(draft);
    } else {
      address = pickAddress(addresses.find((a) => a._id === selected));
    }

    setStep('placing');
    let created;
    try {
      if (usingNew && saveAddress && addresses.length < MAX_SAVED_ADDRESSES) {
        // Saving is a convenience: never block the purchase on it.
        await api('/auth/me/addresses', { method: 'POST', body: address }).catch(() => {});
      }
      created = await api('/orders', {
        method: 'POST',
        body: { items: items.map(({ productId, qty }) => ({ productId, qty })), address },
      });
    } catch (err) {
      setStep('idle');
      if (err.code === 'CART_CHANGED') refresh();
      setError(err.status === 503
        ? 'Online payments are temporarily unavailable. Please try again later.'
        : err.message);
      return;
    }

    // Stock is now reserved on the order, so the cart has done its job.
    dispatch(clearCart());
    const orderPath = `/orders/${created.order._id}`;
    setStep('paying');
    try {
      const result = await pay({ ...created, user });
      if (result.status === 'paid') {
        navigate(`/ordersuccess?order=${created.order._id}`, { replace: true });
      } else {
        toast.info('Payment not completed. Your items are held for 30 minutes: pay from the order page.');
        navigate(orderPath, { replace: true });
      }
    } catch (err) {
      toast.error(err.message);
      navigate(orderPath, { replace: true });
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Checkout</h1>
          <p>Choose where to send your order, then pay securely with Razorpay.</p>
        </div>
      </div>

      <form className="commerce-layout" onSubmit={placeOrder} noValidate>
        <div className="checkout-steps">
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          {hasIssues && (
            <div className="alert alert-warning" role="alert">
              Your cart changed: {quote.issues[0].message}. <Link to="/cart" className="link">Review your cart</Link>
            </div>
          )}

          <section className="card" aria-labelledby="ship-heading">
            <h2 id="ship-heading" className="card-title">Shipping address</h2>
            {saved.error && <p className="alert alert-warning">Couldn’t load your saved addresses. Enter one below.</p>}

            {addresses.length > 0 && (
              <fieldset className="address-options" disabled={busy}>
                <legend className="sr-only">Saved addresses</legend>
                {addresses.map((a) => (
                  <label key={a._id} className="address-option">
                    <input type="radio" name="address" value={a._id} checked={selected === a._id} onChange={() => setChoice(a._id)} />
                    <strong>{a.fullName}{a.isDefault && <span className="badge badge-accent" style={{ marginLeft: 8 }}>Default</span>}</strong>
                    {formatAddress(a)}<br />{a.phone}
                  </label>
                ))}
                <label className="address-option">
                  <input type="radio" name="address" value={NEW} checked={usingNew} onChange={() => setChoice(NEW)} />
                  <strong>Use a new address</strong>
                  Ship somewhere else
                </label>
              </fieldset>
            )}

            {usingNew && (
              <fieldset disabled={busy} style={{ marginTop: addresses.length ? 20 : 0 }}>
                <legend className="sr-only">New address</legend>
                <AddressForm value={draft} onChange={setDraft} errors={fieldErrors} idPrefix="ship" />
                {addresses.length < MAX_SAVED_ADDRESSES && (
                  <label className="checkbox" style={{ marginTop: 14 }}>
                    <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} />
                    Save this address for next time
                  </label>
                )}
              </fieldset>
            )}
          </section>
        </div>

        <OrderSummary totals={quote || stale} loading={quoting}>
          <div className="summary-items">
            {items.map((i) => (
              <div key={i.productId} className="summary-item">
                <img src={i.imageUrl} alt="" />
                <span className="name">{i.name} <span className="subtle">× {i.qty}</span></span>
                <span>{formatPrice(i.price * i.qty)}</span>
              </div>
            ))}
          </div>
          {quoteError && <ErrorState message={quoteError.message} onRetry={refresh} />}
          <button type="submit" className="btn btn-lg btn-block" disabled={busy || !quote || hasIssues || quoting}>
            {step === 'placing' ? 'Placing order…' : step === 'paying' ? 'Waiting for payment…' : quote ? `Pay ${formatPrice(quote.totalAmount)}` : 'Pay'}
          </button>
          <p className="secure-note"><ShieldIcon width={16} height={16} /> Payments are processed by Razorpay. Cartify never sees your card details.</p>
        </OrderSummary>
      </form>
    </>
  );
};

export default Checkout;
