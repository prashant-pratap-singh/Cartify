import { useState } from 'react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import AddressForm from './AddressForm';
import ConfirmDialog from './ConfirmDialog';
import { ErrorState, Loader } from './Feedback';
import { EMPTY_ADDRESS, formatAddress, validateAddress } from '../utils/address';

const MAX_ADDRESSES = 5;
const URL = '/auth/me/addresses';
const FIELDS = Object.keys(EMPTY_ADDRESS);
const pick = (a) => Object.fromEntries(FIELDS.map((k) => [k, a[k] || '']));

const AddressBook = () => {
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi(URL);
  const [editing, setEditing] = useState(null); // null | 'new' | address id
  const [draft, setDraft] = useState(EMPTY_ADDRESS);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState('');
  const [toDelete, setToDelete] = useState(null);

  const addresses = data || [];

  const startAdd = () => {
    setDraft({ ...EMPTY_ADDRESS, fullName: user.name });
    setEditing('new');
    setFieldErrors({});
    setFormError('');
  };
  const startEdit = (a) => {
    setDraft(pick(a));
    setEditing(a._id);
    setFieldErrors({});
    setFormError('');
  };
  const stop = () => setEditing(null);

  // Every address endpoint returns the full, updated list.
  const run = async (key, request, message) => {
    setBusy(key);
    try {
      setData(await request());
      toast.success(message);
      return true;
    } catch (err) {
      toast.error(err.message);
      if (err.status === 404) reload();
      return false;
    } finally {
      setBusy('');
    }
  };

  const save = async (e) => {
    e.preventDefault();
    const errors = validateAddress(draft);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      document.getElementById(`book-${Object.keys(errors)[0]}`)?.focus();
      return;
    }
    setBusy('save');
    setFormError('');
    try {
      const body = pick(draft);
      const list = editing === 'new'
        ? await api(URL, { method: 'POST', body })
        : await api(`${URL}/${editing}`, { method: 'PUT', body });
      setData(list);
      toast.success('Address saved');
      stop();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy('');
    }
  };

  const form = (
    <form className="card" onSubmit={save} noValidate aria-labelledby="address-form-title">
      <h3 id="address-form-title" className="card-title">{editing === 'new' ? 'New address' : 'Edit address'}</h3>
      {formError && <div className="alert alert-error" role="alert">{formError}</div>}
      <fieldset disabled={busy === 'save'}>
        <AddressForm value={draft} onChange={setDraft} errors={fieldErrors} idPrefix="book" />
      </fieldset>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="submit" className="btn" disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : 'Save address'}</button>
        <button type="button" className="btn btn-ghost" onClick={stop} disabled={busy === 'save'}>Cancel</button>
      </div>
    </form>
  );

  return (
    <section className="card" aria-labelledby="addresses-heading">
      <div className="row-between">
        <div>
          <h2 id="addresses-heading" className="card-title">Saved addresses</h2>
          <p className="subtle">Used to fill in checkout. You can save up to {MAX_ADDRESSES}.</p>
        </div>
        {!editing && data && addresses.length < MAX_ADDRESSES && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={startAdd}>Add address</button>
        )}
      </div>

      <div className="stack" style={{ marginTop: 16 }}>
        {loading && <Loader label="Loading addresses…" />}
        {error && <ErrorState message={error.message} onRetry={reload} />}
        {editing === 'new' && form}
        {data && addresses.length === 0 && editing !== 'new' && (
          <p className="muted">No saved addresses yet. Add one to check out faster.</p>
        )}

        {addresses.length > 0 && (
          <ul className="address-book" role="list">
            {addresses.map((a) => (editing === a._id ? (
              <li key={a._id} style={{ gridColumn: '1 / -1' }}>{form}</li>
            ) : (
              <li key={a._id} className={`address-card${a.isDefault ? ' is-default' : ''}`}>
                <strong>
                  {a.fullName}
                  {a.isDefault && <span className="badge badge-accent" style={{ marginLeft: 8 }}>Default</span>}
                </strong>
                <span>{formatAddress(a)}</span>
                <span>{a.phone}</span>
                <div className="row">
                  {!a.isDefault && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={Boolean(busy) || Boolean(editing)}
                      aria-label={`Make default: ${a.street}`}
                      onClick={() => run(`default-${a._id}`, () => api(`${URL}/${a._id}/default`, { method: 'PUT' }), 'Default address updated')}
                    >
                      Make default
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(busy) || Boolean(editing)} aria-label={`Edit address: ${a.street}`} onClick={() => startEdit(a)}>
                    Edit
                  </button>
                  <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(busy) || Boolean(editing)} aria-label={`Delete address: ${a.street}`} onClick={() => setToDelete(a)}>
                    Delete
                  </button>
                </div>
              </li>
            )))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete this address?"
        message={toDelete ? `${toDelete.fullName}, ${formatAddress(toDelete)}` : ''}
        confirmLabel="Delete"
        danger
        busy={busy === 'delete'}
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          await run('delete', () => api(`${URL}/${toDelete._id}`, { method: 'DELETE' }), 'Address deleted');
          setToDelete(null);
        }}
      />
    </section>
  );
};

export default AddressBook;
