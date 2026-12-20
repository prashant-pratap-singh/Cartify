import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import PasswordInput from '../components/PasswordInput';
import AddressBook from '../components/AddressBook';
import '../styles/auth.css';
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

const EMPTY_PASSWORDS = { current: '', next: '', confirm: '' };

// Same rule as the server: 8–128 characters with a letter and a digit.
function passwordProblem(p) {
  if (p.length < 8) return 'Use at least 8 characters';
  if (p.length > 128) return 'Use at most 128 characters';
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Include at least one letter and one number';
  return '';
}

function ChangePassword() {
  const { updateUser } = useAuth();
  const toast = useToast();
  const [values, setValues] = useState(EMPTY_PASSWORDS);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setValues({ ...values, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!values.current) next.current = 'Enter your current password';
    const problem = passwordProblem(values.next);
    if (problem) next.next = problem;
    else if (values.next === values.current) next.next = 'Choose a password different from your current one';
    if (values.confirm !== values.next) next.confirm = 'Passwords do not match';
    setErrors(next);
    setServerError('');
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const session = await api('/auth/me/password', {
        method: 'PUT',
        body: { currentPassword: values.current, newPassword: values.next },
      });
      // Older tokens are revoked by the change; keep this tab signed in.
      updateUser({ token: session.token });
      setValues(EMPTY_PASSWORDS);
      toast.success('Password updated. Other devices will need to log in again.');
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = (key, id, label, autoComplete, hint) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <PasswordInput
        id={id}
        value={values[key]}
        onChange={set(key)}
        autoComplete={autoComplete}
        aria-invalid={Boolean(errors[key])}
        aria-describedby={errors[key] ? `${id}-error` : hint ? `${id}-hint` : undefined}
      />
      {errors[key] ? <span id={`${id}-error`} className="error">{errors[key]}</span>
        : hint && <span id={`${id}-hint`} className="hint">{hint}</span>}
    </div>
  );

  return (
    <section className="card" aria-labelledby="password-heading">
      <h2 id="password-heading" className="card-title">Change password</h2>
      <form className="form" onSubmit={submit} noValidate>
        {serverError && <div className="alert alert-error" role="alert">{serverError}</div>}
        {field('current', 'current-password', 'Current password', 'current-password')}
        <div className="form-grid">
          {field('next', 'new-password', 'New password', 'new-password', 'At least 8 characters, with a letter and a number')}
          {field('confirm', 'confirm-password', 'Confirm new password', 'new-password')}
        </div>
        <div><button type="submit" className="btn" disabled={saving}>{saving ? 'Updating…' : 'Update password'}</button></div>
      </form>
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
          <AddressBook />
          <ChangePassword />
        </div>
      </div>
    </>
  );
};

export default Profile;
