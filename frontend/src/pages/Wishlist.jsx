import ProductCard, { ProductGridSkeleton } from '../components/ProductCard';
import { EmptyState } from '../components/Feedback';
import { useWishlist } from '../context/WishlistContext';
import '../styles/product.css';

const Wishlist = () => {
  const { items, loading } = useWishlist();

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Wishlist</h1>
          {!loading && <p>{items.length} saved product{items.length === 1 ? '' : 's'}</p>}
        </div>
      </div>
      {loading ? (
        <ProductGridSkeleton count={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Nothing saved yet"
          message="Tap the heart on any product to keep it here for later."
          actionLabel="Browse products"
          actionTo="/shop"
        />
      ) : (
        <div className="product-grid">
          {items.map((p) => <ProductCard key={p._id} product={p} />)}
        </div>
      )}
    </>
  );
};

export default Wishlist;
