import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { addToCart } from '../redux/cartSlice';
import { useAuth } from '../context/AuthContext';
import { useWishlist } from '../context/WishlistContext';
import { useToast } from '../context/ToastContext';
import { formatPrice } from '../utils/format';
import { HeartIcon } from './Icons';
import { StarRating } from './StarRating';
import '../styles/product.css';

export const LOW_STOCK = 5;

export function StockBadge({ stock }) {
  if (stock <= 0) return <span className="badge badge-danger">Out of stock</span>;
  if (stock <= LOW_STOCK) return <span className="badge badge-warning">Only {stock} left</span>;
  return null;
}

export function WishlistButton({ product, className = '' }) {
  const { user } = useAuth();
  const { ids, toggle } = useWishlist();
  const navigate = useNavigate();
  const location = useLocation();
  const saved = ids.has(product._id);

  const onClick = () => {
    if (!user) {
      navigate('/login', { state: { from: location } });
      return;
    }
    toggle(product);
  };

  return (
    <button
      type="button"
      className={`icon-btn ${className}`}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
      onClick={onClick}
    >
      <HeartIcon filled={saved} width={18} height={18} />
    </button>
  );
}

const ProductCard = ({ product }) => {
  const dispatch = useDispatch();
  const toast = useToast();
  const soldOut = product.stock <= 0;

  const quickAdd = () => {
    dispatch(addToCart({
      productId: product._id,
      name: product.name,
      price: product.price,
      imageUrl: product.imageUrl,
      stock: product.stock,
      qty: 1,
    }));
    toast.success(`${product.name} added to cart`);
  };

  return (
    <article className="product-card">
      <div className="product-media">
        <Link to={`/product/${product._id}`} tabIndex={-1} aria-hidden="true">
          <img src={product.imageUrl} alt="" loading="lazy" className={soldOut ? 'is-soldout' : ''} />
        </Link>
        <WishlistButton product={product} className="product-wish" />
        <div className="product-badges"><StockBadge stock={product.stock} /></div>
      </div>
      <div className="product-body">
        <p className="product-category">{product.category}</p>
        <h3 className="product-name">
          <Link to={`/product/${product._id}`}>{product.name}</Link>
        </h3>
        {product.numReviews > 0 && <StarRating value={product.ratings} count={product.numReviews} size={14} />}
        <div className="product-footer">
          <span className="price">{formatPrice(product.price)}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={quickAdd} disabled={soldOut}>
            {soldOut ? 'Sold out' : 'Add'}
          </button>
        </div>
      </div>
    </article>
  );
};

export const ProductGridSkeleton = ({ count = 8 }) => (
  <div className="product-grid" aria-hidden="true">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="product-card">
        <div className="skeleton" style={{ aspectRatio: '1 / 1', borderRadius: 0 }} />
        <div className="product-body">
          <div className="skeleton" style={{ height: 12, width: '40%' }} />
          <div className="skeleton" style={{ height: 16, width: '85%' }} />
          <div className="skeleton" style={{ height: 20, width: '30%' }} />
        </div>
      </div>
    ))}
  </div>
);

export default ProductCard;
