import { createSlice } from '@reduxjs/toolkit';

export const CART_STORAGE_KEY = 'cartItems';
export const MAX_PER_ITEM = 10;

const isValidItem = (i) =>
  i && typeof i.productId === 'string' && Number.isInteger(i.qty) && i.qty > 0 && typeof i.price === 'number';

// Corrupt or outdated localStorage data must never crash the app.
export function loadCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CART_STORAGE_KEY));
    return Array.isArray(parsed) ? parsed.filter(isValidItem) : [];
  } catch {
    return [];
  }
}

const limitFor = (item) => Math.max(1, Math.min(MAX_PER_ITEM, item.stock ?? MAX_PER_ITEM));

const cartSlice = createSlice({
  name: 'cart',
  initialState: { cartItems: loadCart() },
  reducers: {
    // Adds to the existing quantity (capped by stock and per-item limit).
    addToCart(state, { payload }) {
      const existing = state.cartItems.find((x) => x.productId === payload.productId);
      if (existing) {
        Object.assign(existing, {
          name: payload.name,
          price: payload.price,
          imageUrl: payload.imageUrl,
          stock: payload.stock ?? existing.stock,
        });
        existing.qty = Math.min(existing.qty + payload.qty, limitFor(existing));
      } else {
        state.cartItems.push({ ...payload, qty: Math.min(payload.qty, limitFor(payload)) });
      }
    },
    setQuantity(state, { payload: { productId, qty } }) {
      const item = state.cartItems.find((x) => x.productId === productId);
      if (item) item.qty = Math.max(1, Math.min(qty, limitFor(item)));
    },
    removeFromCart(state, { payload: productId }) {
      state.cartItems = state.cartItems.filter((x) => x.productId !== productId);
    },
    clearCart(state) {
      state.cartItems = [];
    },
    // Refresh name/price/image/stock from a /orders/quote response. Lines for
    // deleted products carry no name: those items are kept (the cart page
    // shows them as unavailable) so nothing disappears without explanation.
    syncWithQuote(state, { payload: lines }) {
      lines.forEach((line) => {
        if (line.name === undefined) return;
        const item = state.cartItems.find((x) => x.productId === line.productId);
        if (item) Object.assign(item, { name: line.name, price: line.price, imageUrl: line.imageUrl, stock: line.stock });
      });
    },
    replaceCart(state, { payload }) {
      state.cartItems = payload;
    },
  },
});

export const { addToCart, setQuantity, removeFromCart, clearCart, syncWithQuote, replaceCart } = cartSlice.actions;

export const selectCartItems = (state) => state.cart.cartItems;
export const selectCartCount = (state) => state.cart.cartItems.reduce((n, item) => n + item.qty, 0);

export default cartSlice.reducer;
