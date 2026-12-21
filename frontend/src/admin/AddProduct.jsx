import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import ProductForm from './ProductForm';

const AddProduct = () => {
  const navigate = useNavigate();
  const toast = useToast();

  const create = async (payload) => {
    const product = await api('/products', { method: 'POST', body: payload });
    toast.success(`Added ${product.name}`);
    navigate('/admin/products');
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Add product</h1>
          <p>New products appear in the store as soon as they are saved.</p>
        </div>
      </div>
      <ProductForm submitLabel="Add product" onSubmit={create} />
    </>
  );
};

export default AddProduct;
