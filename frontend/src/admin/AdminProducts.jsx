import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useListQuery } from '../hooks/useListQuery';
import { useToast } from '../context/ToastContext';
import ConfirmDialog from '../components/ConfirmDialog';
import SearchInput from '../components/SearchInput';
import { EmptyState, ErrorState, Loader, Pagination } from '../components/Feedback';
import { formatPrice } from '../utils/format';

const PAGE_SIZE = 20;
const DEFAULTS = { search: '', category: '', sort: 'newest' };
const SORTS = [
  ['newest', 'Newest'],
  ['name', 'Name A–Z'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
  ['stock_asc', 'Stock: lowest first'],
  ['stock_desc', 'Stock: highest first'],
];

const StockCell = ({ stock }) => {
  if (stock === 0) return <span className="badge badge-danger">Out of stock</span>;
  if (stock <= 5) return <span className="badge badge-warning">{stock} left</span>;
  return <span>{stock}</span>;
};

const AdminProducts = () => {
  const toast = useToast();
  const { values, update, queryString } = useListQuery(DEFAULTS);
  const { data, previous, error, loading, reload } = useApi(`/products${queryString({ limit: PAGE_SIZE })}`);
  const categories = useApi('/products/categories');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const result = data || (loading ? previous : null);
  const filtered = Boolean(values.search || values.category);

  const remove = async () => {
    setDeleting(true);
    try {
      await api(`/products/${toDelete._id}`, { method: 'DELETE' });
      toast.success(`Deleted ${toDelete.name}`);
      setToDelete(null);
      // Step back a page if this emptied the current one.
      if (result.products.length === 1 && values.page > 1) update({ page: values.page - 1 });
      else reload();
    } catch (err) {
      toast.error(err.message);
      setToDelete(null);
      reload();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Products</h1>
          {result && <p>{result.total} product{result.total === 1 ? '' : 's'}{filtered ? ' match' : ''}</p>}
        </div>
        <Link to="/admin/products/new" className="btn">Add product</Link>
      </div>

      <div className="admin-toolbar" role="search">
        <SearchInput id="product-search" label="Search" placeholder="Name, category or description" value={values.search} onSearch={(search) => update({ search })} />
        <div className="field">
          <label htmlFor="product-category">Category</label>
          <select id="product-category" className="select" value={values.category} onChange={(e) => update({ category: e.target.value })}>
            <option value="">All categories</option>
            {(categories.data || []).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="product-sort">Sort</label>
          <select id="product-sort" className="select" value={values.sort} onChange={(e) => update({ sort: e.target.value })}>
            {SORTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </div>
        {filtered && <button type="button" className="btn btn-ghost" onClick={() => update({ search: '', category: '' })}>Clear</button>}
      </div>

      {error && <ErrorState message={error.message} onRetry={reload} />}
      {!error && !result && <Loader label="Loading products…" />}
      {!error && result && result.products.length === 0 && (
        filtered
          ? <EmptyState title="No matching products" message="Try another search or category." />
          : <EmptyState title="No products yet" message="Add your first product to start selling." actionLabel="Add product" actionTo="/admin/products/new" />
      )}
      {!error && result && result.products.length > 0 && (
        <>
          <div className="table-wrap" aria-busy={loading} style={{ opacity: loading ? 0.6 : 1 }}>
            <table className="table">
              <thead>
                <tr><th>Product</th><th>Category</th><th className="num">Price</th><th className="num">Stock</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {result.products.map((p) => (
                  <tr key={p._id}>
                    <td>
                      <div className="cell-product">
                        <img src={p.imageUrl} alt="" loading="lazy" />
                        <span>
                          <Link to={`/product/${p._id}`} className="link">{p.name}</Link>
                          {p.numReviews > 0 && <span className="cell-sub">{p.ratings.toFixed(1)} ★ · {p.numReviews} review{p.numReviews === 1 ? '' : 's'}</span>}
                        </span>
                      </div>
                    </td>
                    <td>{p.category}</td>
                    <td className="num">{formatPrice(p.price)}</td>
                    <td className="num"><StockCell stock={p.stock} /></td>
                    <td>
                      <div className="actions">
                        <Link to={`/admin/products/${p._id}/edit`} className="btn btn-secondary btn-sm" aria-label={`Edit ${p.name}`}>Edit</Link>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setToDelete(p)} aria-label={`Delete ${p.name}`}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-meta">
            <span>Page {result.page} of {result.pages}</span>
            <Pagination page={result.page} pages={result.pages} onChange={(page) => update({ page })} />
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        title={`Delete ${toDelete?.name || 'product'}?`}
        message="It will be removed from the store, from shoppers' wishlists, and its reviews will be deleted. Past orders keep their copy of the product details. This can't be undone."
        confirmLabel="Delete product"
        danger
        busy={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={remove}
      />
    </>
  );
};

export default AdminProducts;
