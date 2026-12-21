import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { ErrorState, Loader } from '../components/Feedback';
import ProductForm from './ProductForm';

const EditProduct = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: product, error, loading, reload } = useApi(`/products/${id}`);

  if (loading) return <Loader label="Loading product…" />;
  if (error) {
    return error.status === 404 || error.status === 400 ? (
      <div className="empty-state">
        <h3>Product not found</h3>
        <p>It may have been deleted.</p>
        <Link to="/admin/products" className="btn">Back to products</Link>
      </div>
    ) : <ErrorState message={error.message} onRetry={reload} />;
  }
  if (!product) return null;

  const save = async (payload) => {
    const updated = await api(`/products/${id}`, { method: 'PUT', body: payload });
    toast.success(`Saved ${updated.name}`);
    navigate('/admin/products');
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Edit product</h1>
          <p><Link to={`/product/${id}`} className="link">View in store</Link></p>
        </div>
      </div>
      {/* key: a fresh form if another product is opened. */}
      <ProductForm key={product._id} initial={product} submitLabel="Save changes" onSubmit={save} />
    </>
  );
};

export default EditProduct;
