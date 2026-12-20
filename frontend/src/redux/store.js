import { configureStore } from '@reduxjs/toolkit';
import cartReducer, { CART_STORAGE_KEY, loadCart, replaceCart } from './cartSlice';

export const store = configureStore({
  reducer: {
    cart: cartReducer,
  },
});

// Persist the cart outside the reducers (reducers must stay pure).
let lastSaved = store.getState().cart.cartItems;
store.subscribe(() => {
  const items = store.getState().cart.cartItems;
  if (items === lastSaved) return;
  lastSaved = items;
  if (items.length) localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  else localStorage.removeItem(CART_STORAGE_KEY);
});

// Keep carts in several open tabs in step.
window.addEventListener('storage', (e) => {
  if (e.key === CART_STORAGE_KEY) {
    const items = loadCart();
    lastSaved = items;
    store.dispatch(replaceCart(items));
  }
});
