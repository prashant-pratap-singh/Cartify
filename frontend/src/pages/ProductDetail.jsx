import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { addToCart } from '../redux/cartSlice';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ErrorState, Loader } from '../components/Feedback';
import { LOW_STOCK, WishlistButton } from '../components/ProductCard';
import { StarInput, StarRating } from '../components/StarRating';
import { formatDate, formatPrice } from '../utils/format';
import '../styles/product.css';

const MAX_PER_ORDER = 10;

function QuantityStepper({ value, max, onChange }) {
  return (
    <div className="qty-stepper" role="group" aria-label="Quantity">
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="Decrease quantity">−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Increase quantity">+</button>
    </div>
  );
}

function StockNote({ stock }) {
  if (stock <= 0) return <p className="stock-note out">Out of stock</p>;
  if (stock <= LOW_STOCK) return <p className="stock-note low">Only {stock} left in stock</p>;
  return <p className="stock-note in">In stock</p>;
}

function Reviews({ productId, onChanged }) {
  const { user } = useAuth();
  const toast = useToast();
  const reviews = useApi(`/products/${productId}/reviews`);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return setError('Choose a star rating');
    setError('');
    setSubmitting(true);
    try {
      await api(`/products/${productId}/reviews`, { method: 'POST', body: { rating, comment } });
      toast.success('Thanks for your review!');
      setComment('');
      setRating(0);
      reviews.reload();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const list = reviews.data || [];
  return (
    <section className="reviews" aria-labelledby="reviews-heading">
      <div className="card">
        <h2 id="reviews-heading" className="card-title">Write a review</h2>
        {user ? (
          <form className="form" onSubmit={submit}>
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            <div className="field">
              <span className="label" id="rating-label">Your rating</span>
              <StarInput id="rating-label" value={rating} onChange={setRating} />
            </div>
            <div className="field">
              <label htmlFor="review-comment">Your review</label>
              <textarea id="review-comment" className="textarea" maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} required />
            </div>
            <button type="submit" className="btn" disabled={submitting || !comment.trim()}>
              {submitting ? 'Posting…' : 'Post review'}
            </button>
            <p className="subtle">You can review products once they've been delivered to you.</p>
          </form>
        ) : (
          <p className="muted"><Link to="/login" className="link">Log in</Link> to review products you've bought.</p>
        )}
      </div>

      <div>
        <h2 className="card-title">Customer reviews</h2>
        {reviews.loading && <Loader label="Loading reviews…" />}
        {reviews.error && <ErrorState message={reviews.error.message} onRetry={reviews.reload} />}
        {!reviews.loading && !reviews.error && list.length === 0 && <p className="muted">No reviews yet.</p>}
        <div className="review-list">
          {list.map((r) => (
            <article key={r._id} className="review">
              <header>
                <div className="stack-sm">
                  <strong>{r.name}</strong>
                  <StarRating value={r.rating} />
                </div>
                <time className="subtle" dateTime={r.updatedAt}>{formatDate(r.updatedAt)}</time>
              </header>
              <p>{r.comment}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

const ProductDetail = () => {
  const { id } = useParams();
  const dispatch = useDispatch();
  const toast = useToast();
  const { data: product, error, loading, reload } = useApi(`/products/${id}`);
  const inCart = useSelector((s) => s.cart.cartItems.find((i) => i.productId === id)?.qty || 0);
  const [qty, setQty] = useState(1);

  if (loading) return <Loader label="Loading product…" />;
  if (error) {
    return error.status === 404 || error.status === 400 ? (
      <div className="empty-state">
        <h3>Product not found</h3>
        <p>It may have been removed from the store.</p>
        <Link to="/shop" className="btn">Back to shop</Link>
      </div>
    ) : (
      <ErrorState message={error.message} onRetry={reload} />
    );
  }
  if (!product) return null;

  const maxQty = Math.max(0, Math.min(product.stock, MAX_PER_ORDER) - inCart);
  const soldOut = product.stock <= 0;

  const handleAdd = () => {
    dispatch(addToCart({
      productId: product._id,
      name: product.name,
      price: product.price,
      imageUrl: product.imageUrl,
      stock: product.stock,
      qty,
    }));
    toast.success(`${qty} × ${product.name} added to cart`);
    setQty(1);
  };

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link> /
        <Link to="/shop">Shop</Link> /
        <Link to={`/shop?category=${encodeURIComponent(product.category)}`}>{product.category}</Link>
      </nav>

      <div className="product-detail">
        <img src={product.imageUrl} alt={product.name} className="detail-image" />

        <div className="detail-info">
          <div className="row-between">
            <span className="product-category">{product.category}</span>
            <WishlistButton product={product} />
          </div>
          <h1>{product.name}</h1>
          {product.numReviews > 0 && <StarRating value={product.ratings} count={product.numReviews} />}
          <p className="detail-price price">{formatPrice(product.price)}</p>
          <StockNote stock={product.stock} />

          <div className="buy-box">
            {!soldOut && maxQty > 0 && <QuantityStepper value={Math.min(qty, maxQty)} max={maxQty} onChange={setQty} />}
            <button type="button" className="btn btn-lg" onClick={handleAdd} disabled={soldOut || maxQty === 0}>
              {soldOut ? 'Out of stock' : maxQty === 0 ? 'Maximum in cart' : 'Add to cart'}
            </button>
            {inCart > 0 && <Link to="/cart" className="link subtle" style={{ width: '100%' }}>{inCart} in your cart. View cart</Link>}
          </div>

          <p className="subtle">Free shipping on orders from ₹999. 30-day returns.</p>

          <div>
            <h2 className="card-title">About this product</h2>
            <p className="detail-description">{product.description}</p>
          </div>
        </div>
      </div>

      <Reviews productId={product._id} onChanged={reload} />
    </>
  );
};

export default ProductDetail;
