import { useCallback } from 'react';
import { api } from '../api/client';

const SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let scriptPromise;

// Load Checkout only when a payment is about to start.
function loadScript() {
  if (window.Razorpay) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SCRIPT_URL;
      s.async = true;
      s.onload = resolve;
      s.onerror = () => {
        scriptPromise = undefined;
        reject(new Error('Could not load the payment window. Check your connection and try again.'));
      };
      document.body.appendChild(s);
    });
  }
  return scriptPromise;
}

/**
 * Opens Razorpay Checkout for a server-created order and verifies the result
 * on the server. Resolves with { status: 'paid', order } or
 * { status: 'dismissed' }; rejects if loading or verification fails.
 */
export function useRazorpay() {
  return useCallback(async ({ order, payment, user }) => {
    await loadScript();
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (!settled) {
          settled = true;
          fn(value);
        }
      };

      const rzp = new window.Razorpay({
        key: payment.keyId,
        order_id: payment.razorpayOrderId,
        amount: payment.amount,
        currency: payment.currency,
        name: 'Cartify',
        description: `Order ${String(order._id).slice(-8).toUpperCase()}`,
        prefill: { name: order.address?.fullName || user?.name, email: user?.email, contact: order.address?.phone },
        notes: { orderId: order._id },
        theme: { color: '#f97316' },
        handler: async (response) => {
          try {
            const paid = await api('/payment/verify', { method: 'POST', body: response });
            finish(resolve, { status: 'paid', order: paid });
          } catch (err) {
            finish(reject, err);
          }
        },
        modal: {
          ondismiss: () => finish(resolve, { status: 'dismissed' }),
        },
      });
      // A failed attempt keeps the window open so the shopper can retry with
      // another method; the server records the failure via the webhook.
      rzp.open();
    });
  }, []);
}
