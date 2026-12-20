import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import PasswordInput from '../components/PasswordInput';
import '../styles/auth.css';

// Mirrors the server's rules so most mistakes are caught before submitting.
function validate({ name, email, password }) {
  const errors = {};
  if (!name.trim()) errors.name = 'Enter your name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = 'Enter a valid email address';
  if (password.length < 8) errors.password = 'Use at least 8 characters';
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.password = 'Include at least one letter and one number';
  return errors;
}

const Register = () => {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [touched, setTouched] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const errors = validate(form);
  const showError = (field) => (touched[field] ? errors[field] : undefined);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const blur = (field) => () => setTouched({ ...touched, [field]: true });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched({ name: true, email: true, password: true });
    if (Object.keys(errors).length) return;
    setError('');
    setSubmitting(true);
    try {
      const data = await api('/auth/register', { method: 'POST', body: form });
      navigate('/verify-email', { state: { email: data.email, from: location.state?.from, sent: true } });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Create your account</h1>
        <p className="muted">We'll email you a code to confirm your address.</p>
        <form onSubmit={handleSubmit} className="form" noValidate>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <div className="field">
            <label htmlFor="reg-name">Full name</label>
            <input
              id="reg-name"
              className="input"
              autoComplete="name"
              value={form.name}
              onChange={set('name')}
              onBlur={blur('name')}
              aria-invalid={Boolean(showError('name'))}
              aria-describedby="reg-name-error"
            />
            {showError('name') && <span id="reg-name-error" className="error">{errors.name}</span>}
          </div>
          <div className="field">
            <label htmlFor="reg-email">Email</label>
            <input
              id="reg-email"
              type="email"
              className="input"
              autoComplete="email"
              value={form.email}
              onChange={set('email')}
              onBlur={blur('email')}
              aria-invalid={Boolean(showError('email'))}
              aria-describedby="reg-email-error"
            />
            {showError('email') && <span id="reg-email-error" className="error">{errors.email}</span>}
          </div>
          <div className="field">
            <label htmlFor="reg-password">Password</label>
            <PasswordInput
              id="reg-password"
              autoComplete="new-password"
              value={form.password}
              onChange={set('password')}
              onBlur={blur('password')}
              aria-invalid={Boolean(showError('password'))}
              aria-describedby="reg-password-hint"
            />
            <span id="reg-password-hint" className={showError('password') ? 'error' : 'hint'}>
              {showError('password') || 'At least 8 characters, with a letter and a number.'}
            </span>
          </div>
          <button type="submit" className="btn btn-block" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <p className="auth-footer">
          Already have an account? <Link to="/login" state={location.state} className="link">Log in</Link>
        </p>
      </div>
    </div>
  );
};

export default Register;
