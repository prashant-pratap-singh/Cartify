import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import ProductCard, { ProductGridSkeleton } from '../components/ProductCard';
import { ErrorState } from '../components/Feedback';
import { ReturnIcon, ShieldIcon, TruckIcon } from '../components/Icons';
import '../styles/product.css';

const Home = () => {
  const arrivals = useApi('/products?sort=newest&limit=8');
  const categories = useApi('/products/categories');
  const products = arrivals.data?.products || [];

  return (
    <>
      <section className="hero">
        <div>
          <span className="hero-eyebrow">New season edit</span>
          <h1>Well-made things for everyday living</h1>
          <p>Kitchen, home, tech and apparel, picked for quality and priced fairly. Free shipping on orders from ₹999.</p>
          <div className="row">
            <Link to="/shop" className="btn btn-lg">Shop all products</Link>
            <Link to="/shop?sort=rating" className="btn btn-ghost btn-lg">Top rated</Link>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          {products.slice(0, 4).map((p) => <img key={p._id} src={p.imageUrl} alt="" />)}
        </div>
      </section>

      {categories.data?.length > 0 && (
        <section className="section" aria-labelledby="cat-heading">
          <div className="section-header"><h2 id="cat-heading">Shop by category</h2></div>
          <div className="category-list">
            {categories.data.map((c) => (
              <Link key={c} to={`/shop?category=${encodeURIComponent(c)}`} className="category-tile">
                {c} <span aria-hidden="true">→</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="new-heading">
        <div className="section-header">
          <h2 id="new-heading">New arrivals</h2>
          <Link to="/shop">View all</Link>
        </div>
        {arrivals.loading && <ProductGridSkeleton count={4} />}
        {arrivals.error && <ErrorState message={arrivals.error.message} onRetry={arrivals.reload} />}
        {!arrivals.loading && !arrivals.error && (
          products.length ? (
            <div className="product-grid">
              {products.map((p) => <ProductCard key={p._id} product={p} />)}
            </div>
          ) : (
            <p className="muted">New products are on their way. Check back soon.</p>
          )
        )}
      </section>

      <section className="promises" aria-label="Why shop with Cartify">
        <div className="promise">
          <TruckIcon />
          <div><h3>Free shipping from ₹999</h3><p>A flat ₹49 below that, shown before you pay.</p></div>
        </div>
        <div className="promise">
          <ShieldIcon />
          <div><h3>Secure payments</h3><p>Cards, UPI and netbanking through Razorpay.</p></div>
        </div>
        <div className="promise">
          <ReturnIcon />
          <div><h3>30-day returns</h3><p>Unused items in original packaging. <Link to="/return" className="link">Details</Link></p></div>
        </div>
      </section>
    </>
  );
};

export default Home;
