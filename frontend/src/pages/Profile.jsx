import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import '../styles/profile.css';

function AccountDetails() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setError('Enter a name of up to 80 characters');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const me = await api('/auth/me', { method: 'PUT', body: { name: trimmed } });
      updateUser({ name: me.name });
      setEditing(false);
      toast.success('Name updated');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card" aria-labelledby="account-heading">
      <div className="row-between">
        <h2 id="account-heading" className="card-title">Account details</h2>
        {!editing && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setName(user.name); setEditing(true); }}>
            Edit name
          </button>
        )}
      </div>

      {editing ? (
        <form className="form" onSubmit={save} noValidate>
          <div className="field">
            <label htmlFor="profile-name">Full name</label>
            <input
              id="profile-name"
              className="input"
              value={name}
              maxLength={80}
              autoComplete="name"
              autoFocus
              onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'profile-name-error' : undefined}
            />
            {error && <span id="profile-name-error" className="error">{error}</span>}
          </div>
          <div className="row">
            <button type="submit" className="btn" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setEditing(false); setError(''); }} disabled={saving}>Cancel</button>
          </div>
        </form>
      ) : (
        <dl className="detail-list">
          <dt>Name</dt><dd>{user.name}</dd>
          <dt>Email</dt><dd>{user.email}</dd>
          <dt>Account type</dt><dd>{user.role === 'admin' ? 'Administrator' : 'Customer'}</dd>
        </dl>
      )}
    </section>
  );
}

const Profile = () => {
  const { user } = useAuth();
  const initial = user.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <>
      <div className="page-header">
        <div>
          <h1>My account</h1>
          <p>Manage your details, password and saved addresses.</p>
        </div>
      </div>

      <div className="account-layout">
        <aside className="account-side">
          <div className="card account-identity">
            <span className="avatar" aria-hidden="true">{initial}</span>
            <div>
              <strong>{user.name}</strong>
              <div className="email">{user.email}</div>
            </div>
          </div>
          <nav className="card account-links" aria-label="Account">
            <Link to="/orders">My orders</Link>
            <Link to="/wishlist">Wishlist</Link>
            {user.role === 'admin' && <Link to="/admin">Admin dashboard</Link>}
          </nav>
        </aside>

        <div className="account-main">
          <AccountDetails />
        </div>
      </div>
    </>
  );
};

export default Profile;
