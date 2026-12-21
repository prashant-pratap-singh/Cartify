import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi';

// Mirrors backend/controllers/productController.js and uploadMiddleware.js.
const LIMITS = { name: 120, description: 5000, category: 60, price: 10_000_000, stock: 1_000_000 };
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Only preview links the browser can actually load.
const webUrl = (s) => {
  try {
    return ['https:', 'http:'].includes(new URL(s).protocol) ? s : '';
  } catch {
    return '';
  }
};

const EMPTY = { name: '', description: '', price: '', category: '', stock: '', imageUrl: '' };

function validateProduct(values, { file, imageMode, requireImage }) {
  const e = {};
  const t = (k) => String(values[k] ?? '').trim();
  if (!t('name')) e.name = 'Enter a product name';
  else if (t('name').length > LIMITS.name) e.name = `At most ${LIMITS.name} characters`;
  if (!t('description')) e.description = 'Enter a description';
  else if (t('description').length > LIMITS.description) e.description = `At most ${LIMITS.description} characters`;
  if (!t('category')) e.category = 'Enter a category';
  else if (t('category').length > LIMITS.category) e.category = `At most ${LIMITS.category} characters`;
  const price = Number(t('price'));
  if (t('price') === '' || !Number.isFinite(price) || price < 0) e.price = 'Enter a price of ₹0 or more';
  else if (price > LIMITS.price) e.price = 'Price is too high';
  else if (Math.round(price * 100) !== price * 100) e.price = 'Use at most 2 decimal places';
  const stock = Number(t('stock'));
  if (t('stock') === '' || !Number.isInteger(stock) || stock < 0) e.stock = 'Enter a whole number of 0 or more';
  else if (stock > LIMITS.stock) e.stock = 'Stock is too high';

  if (imageMode === 'file') {
    if (file && !IMAGE_TYPES.includes(file.type)) e.image = 'Use a JPEG, PNG, WebP or GIF image';
    else if (file && file.size > MAX_IMAGE_BYTES) e.image = 'Images must be 5 MB or smaller';
    else if (!file && requireImage) e.image = 'Choose an image';
  } else if (t('imageUrl')) {
    try {
      const u = new URL(t('imageUrl'));
      if (!['https:', 'http:'].includes(u.protocol)) e.image = 'Use an https:// link';
    } catch {
      e.image = 'Enter a valid image link';
    }
  } else if (requireImage) {
    e.image = 'Enter an image link';
  }
  return e;
}

/**
 * Shared create/edit form. `onSubmit(payload)` receives FormData when a file
 * is chosen, otherwise a plain object; it should throw an ApiError on failure.
 */
const ProductForm = ({ initial, submitLabel, onSubmit }) => {
  const editing = Boolean(initial);
  const categories = useApi('/products/categories');
  const [values, setValues] = useState(() => (initial
    ? { name: initial.name, description: initial.description, price: String(initial.price), category: initial.category, stock: String(initial.stock), imageUrl: '' }
    : EMPTY));
  const [imageMode, setImageMode] = useState('file');
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

  const filePreview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (filePreview) URL.revokeObjectURL(filePreview); }, [filePreview]);
  const linkPreview = webUrl(values.imageUrl.trim());
  const preview = imageMode === 'file' ? filePreview || initial?.imageUrl : linkPreview || initial?.imageUrl;

  const set = (k) => (e) => setValues({ ...values, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const found = validateProduct(values, { file, imageMode, requireImage: !editing });
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length) {
      const first = Object.keys(found)[0];
      document.getElementById(first === 'image' ? (imageMode === 'file' ? 'pf-file' : 'pf-imageUrl') : `pf-${first}`)?.focus();
      return;
    }
    const fields = {
      name: values.name.trim(),
      description: values.description.trim(),
      category: values.category.trim(),
      price: Number(values.price),
      stock: Number(values.stock),
    };
    let payload = fields;
    if (imageMode === 'file' && file) {
      payload = new FormData();
      Object.entries(fields).forEach(([k, v]) => payload.append(k, String(v)));
      payload.append('image', file);
    } else if (imageMode === 'url' && values.imageUrl.trim()) {
      payload = { ...fields, imageUrl: values.imageUrl.trim() };
    }

    setSaving(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setServerError(err.code === 'UPLOADS_DISABLED'
        ? 'Image uploads are not configured on this server. Switch to "Image link" and paste an https:// image URL.'
        : err.message);
      setSaving(false);
    }
  };

  const field = (name, label, input, hint) => (
    <div className="field">
      <label htmlFor={`pf-${name}`}>{label}</label>
      {input}
      {errors[name] ? <span id={`pf-${name}-error`} className="error">{errors[name]}</span> : hint && <span className="hint">{hint}</span>}
    </div>
  );
  const invalid = (name) => ({ 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? `pf-${name}-error` : undefined });

  return (
    <form className="product-form" onSubmit={submit} noValidate>
      <div className="card form">
        {serverError && <div className="alert alert-error" role="alert">{serverError}</div>}
        <fieldset disabled={saving} className="form">
          {field('name', 'Name', <input id="pf-name" className="input" value={values.name} onChange={set('name')} maxLength={LIMITS.name} {...invalid('name')} />)}
          {field('description', 'Description',
            <textarea id="pf-description" className="textarea" rows={6} value={values.description} onChange={set('description')} maxLength={LIMITS.description} {...invalid('description')} />,
            `${values.description.length}/${LIMITS.description}`)}
          <div className="form-grid">
            {field('price', 'Price (₹)', <input id="pf-price" className="input" type="number" inputMode="decimal" min="0" step="0.01" value={values.price} onChange={set('price')} {...invalid('price')} />)}
            {field('stock', 'Stock', <input id="pf-stock" className="input" type="number" inputMode="numeric" min="0" step="1" value={values.stock} onChange={set('stock')} {...invalid('stock')} />)}
          </div>
          {field('category', 'Category', (
            <>
              <input id="pf-category" className="input" list="pf-categories" value={values.category} onChange={set('category')} maxLength={LIMITS.category} {...invalid('category')} />
              <datalist id="pf-categories">{(categories.data || []).map((c) => <option key={c} value={c} />)}</datalist>
            </>
          ), 'Pick an existing category or type a new one')}
        </fieldset>
      </div>

      <div className="card form">
        <h2 className="card-title">Image</h2>
        <fieldset disabled={saving} className="form">
          <legend className="sr-only">Image source</legend>
          <div className="segmented" role="radiogroup" aria-label="Image source">
            {[['file', 'Upload file'], ['url', 'Image link']].map(([mode, label]) => (
              <label key={mode} className={imageMode === mode ? 'on' : ''}>
                <input type="radio" name="image-mode" value={mode} checked={imageMode === mode} onChange={() => { setImageMode(mode); setErrors({ ...errors, image: undefined }); }} />
                {label}
              </label>
            ))}
          </div>
          {/* Distinct keys: the file input is uncontrolled, the link input is
              controlled, so React must not reuse one element for both. */}
          {imageMode === 'file' ? (
            <div className="field" key="file">
              <label htmlFor="pf-file">Image file</label>
              <input id="pf-file" className="input" type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => setFile(e.target.files[0] || null)} {...invalid('image')} />
              {errors.image ? <span className="error" id="pf-image-error">{errors.image}</span> : <span className="hint">JPEG, PNG, WebP or GIF, up to 5 MB.{editing && ' Leave empty to keep the current image.'}</span>}
            </div>
          ) : (
            <div className="field" key="url">
              <label htmlFor="pf-imageUrl">Image link</label>
              <input id="pf-imageUrl" className="input" type="url" placeholder="https://…" value={values.imageUrl} onChange={set('imageUrl')} {...invalid('image')} />
              {errors.image ? <span className="error" id="pf-image-error">{errors.image}</span> : editing && <span className="hint">Leave empty to keep the current image.</span>}
            </div>
          )}
          {preview && <img className="image-preview" src={preview} alt="Preview of the product image" />}
        </fieldset>
      </div>

      <div className="row">
        <button type="submit" className="btn btn-lg" disabled={saving}>{saving ? 'Saving…' : submitLabel}</button>
        <Link to="/admin/products" className="btn btn-ghost btn-lg">Cancel</Link>
      </div>
    </form>
  );
};

export default ProductForm;
