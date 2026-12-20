import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toQuery } from '../api/client';
import { useApi } from '../hooks/useApi';
import ProductCard, { ProductGridSkeleton } from '../components/ProductCard';
import { EmptyState, ErrorState, Pagination } from '../components/Feedback';
import '../styles/product.css';

const SORTS = [
  ['newest', 'Newest'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
  ['rating', 'Top rated'],
  ['name', 'Name A–Z'],
];
const PAGE_SIZE = 12;

const Shop = () => {
  // The URL is the single source of truth for filters: shareable, and the
  // back button works as expected.
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const search = params.get('search') || '';
  const category = params.get('category') || '';
  const sort = params.get('sort') || 'newest';
  const minPrice = params.get('minPrice') || '';
  const maxPrice = params.get('maxPrice') || '';
  const inStock = params.get('inStock') === 'true';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const [priceDraft, setPriceDraft] = useState({ min: minPrice, max: maxPrice });

  const query = toQuery({ search, category, sort, minPrice, maxPrice, inStock: inStock ? 'true' : '', page, limit: PAGE_SIZE });
  const { data, previous, error, loading, reload } = useApi(`/products${query}`);
  const categories = useApi('/products/categories');
  const result = data || (loading ? previous : null);

  const update = (changes, { keepPage = false } = {}) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!keepPage) next.delete('page');
    setParams(next);
  };

  const applyPrice = (e) => {
    e.preventDefault();
    update({ minPrice: priceDraft.min, maxPrice: priceDraft.max });
  };

  const clearAll = () => {
    setPriceDraft({ min: '', max: '' });
    setParams(sort !== 'newest' ? { sort } : {});
  };

  const hasFilters = Boolean(search || category || minPrice || maxPrice || inStock);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{search ? `Results for “${search}”` : category || 'All products'}</h1>
          {result && <p>{result.total} product{result.total === 1 ? '' : 's'}</p>}
        </div>
      </div>

      <div className="shop-layout">
        <aside className={`filters${filtersOpen ? ' open' : ''}`} id="shop-filters" aria-label="Filters">
          <div>
            <h2>Category</h2>
            <div className="filter-options">
              <button type="button" className="filter-option" aria-pressed={!category} onClick={() => update({ category: '' })}>
                All categories
              </button>
              {(categories.data || []).map((c) => (
                <button key={c} type="button" className="filter-option" aria-pressed={category === c} onClick={() => update({ category: c })}>
                  {c}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={applyPrice}>
            <h2>Price (₹)</h2>
            <div className="price-range">
              <label className="sr-only" htmlFor="min-price">Minimum price</label>
              <input id="min-price" className="input" type="number" min="0" inputMode="numeric" placeholder="Min" value={priceDraft.min} onChange={(e) => setPriceDraft({ ...priceDraft, min: e.target.value })} />
              <label className="sr-only" htmlFor="max-price">Maximum price</label>
              <input id="max-price" className="input" type="number" min="0" inputMode="numeric" placeholder="Max" value={priceDraft.max} onChange={(e) => setPriceDraft({ ...priceDraft, max: e.target.value })} />
            </div>
            <button type="submit" className="btn btn-secondary btn-sm btn-block" style={{ marginTop: 8 }}>Apply</button>
          </form>

          <label className="checkbox">
            <input type="checkbox" checked={inStock} onChange={(e) => update({ inStock: e.target.checked ? 'true' : '' })} />
            In stock only
          </label>

          {hasFilters && <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>Clear filters</button>}
        </aside>

        <section aria-label="Products" aria-busy={loading}>
          <div className="shop-toolbar">
            <button
              type="button"
              className="btn btn-ghost btn-sm filters-toggle"
              aria-expanded={filtersOpen}
              aria-controls="shop-filters"
              onClick={() => setFiltersOpen((o) => !o)}
            >
              {filtersOpen ? 'Hide filters' : 'Filters'}
            </button>
            <label className="row subtle" htmlFor="sort">
              Sort by
              <select id="sort" className="select" value={sort} onChange={(e) => update({ sort: e.target.value })}>
                {SORTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </label>
          </div>

          {error && <ErrorState message={error.message} onRetry={reload} />}
          {!error && !result && <ProductGridSkeleton />}
          {!error && result && (
            result.products.length === 0 ? (
              <EmptyState title="No products found" message="Try a different search or remove some filters.">
                {hasFilters && <button type="button" className="btn" onClick={clearAll}>Clear filters</button>}
              </EmptyState>
            ) : (
              <>
                <div className="product-grid" style={{ opacity: loading ? 0.6 : 1 }}>
                  {result.products.map((p) => <ProductCard key={p._id} product={p} />)}
                </div>
                <Pagination
                  page={result.page}
                  pages={result.pages}
                  onChange={(n) => {
                    update({ page: n > 1 ? String(n) : '' }, { keepPage: true });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </>
            )
          )}
        </section>
      </div>
    </>
  );
};

export default Shop;
