import { formatPrice } from '../utils/format';

/**
 * Totals panel. `totals` comes from the server (a quote or a saved order), so
 * what is shown is exactly what will be charged.
 */
const OrderSummary = ({ totals, loading = false, children, title = 'Order summary', showShippingHint = true }) => {
  const { itemsPrice = 0, shippingPrice = 0, totalAmount = 0, freeShippingThreshold } = totals || {};
  const remaining = freeShippingThreshold ? Math.max(0, freeShippingThreshold - itemsPrice) : 0;
  const progress = freeShippingThreshold ? Math.min(100, (itemsPrice / freeShippingThreshold) * 100) : 100;

  return (
    <aside className="summary" aria-labelledby="summary-title" aria-busy={loading}>
      <h2 id="summary-title" className="card-title">{title}</h2>
      <div className="summary-row"><span>Items</span><span>{totals ? formatPrice(itemsPrice) : '—'}</span></div>
      <div className="summary-row">
        <span>Shipping</span>
        <span>{!totals ? '—' : shippingPrice === 0 ? 'Free' : formatPrice(shippingPrice)}</span>
      </div>
      {showShippingHint && totals && freeShippingThreshold > 0 && itemsPrice > 0 && (
        <div className="shipping-hint">
          {remaining > 0
            ? <>Add {formatPrice(remaining)} more for free shipping.</>
            : <>You've unlocked free shipping.</>}
          <div className="shipping-meter" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
        </div>
      )}
      <div className="summary-row total">
        <span>Total</span>
        <span>{totals ? formatPrice(totalAmount) : '—'}</span>
      </div>
      {children}
    </aside>
  );
};

export default OrderSummary;
