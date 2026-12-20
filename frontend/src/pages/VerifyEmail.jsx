import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import '../styles/auth.css';

const RESEND_COOLDOWN = 60;

const VerifyEmail = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { login } = useAuth();
  const toast = useToast();

  const [email, setEmail] = useState(location.state?.email || '');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  // A code was just sent by register/login, so start with the cooldown.
  const [cooldown, setCooldown] = useState(location.state?.sent ? RESEND_COOLDOWN : 0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await api('/auth/verify-email', { method: 'POST', body: { email, otp: code } });
      login(data);
      toast.success('Email verified. Welcome to Cartify!');
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err.message);
      if (err.code === 'ALREADY_VERIFIED') navigate('/login', { replace: true, state: { from: location.state?.from } });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setResending(true);
    try {
      await api('/auth/resend-otp', { method: 'POST', body: { email } });
      setCode('');
      setCooldown(RESEND_COOLDOWN);
      toast.success('A new code is on its way.');
    } catch (err) {
      setError(err.message);
      if (err.details?.retryAfter) setCooldown(Math.min(err.details.retryAfter, 3600));
    } finally {
      setResending(false);
    }
  };

  const knownEmail = Boolean(location.state?.email);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Check your email</h1>
        <p className="muted">
          {knownEmail ? (
            <>We sent a 6-digit code to <strong>{email}</strong>. It expires in 10 minutes.</>
          ) : (
            'Enter your email and the 6-digit code we sent you.'
          )}
        </p>
        <form onSubmit={handleVerify} className="form" noValidate>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          {!knownEmail && (
            <div className="field">
              <label htmlFor="verify-email">Email</label>
              <input
                id="verify-email"
                type="email"
                className="input"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="verify-code">Verification code</label>
            <input
              id="verify-code"
              className="input otp-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              autoFocus
            />
          </div>
          <button type="submit" className="btn btn-block" disabled={submitting || code.length !== 6 || !email}>
            {submitting ? 'Verifying…' : 'Verify email'}
          </button>
        </form>
        <p className="auth-footer">
          Didn't get it?{' '}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleResend}
            disabled={resending || cooldown > 0 || !email}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : resending ? 'Sending…' : 'Resend code'}
          </button>
        </p>
        <p className="auth-footer">
          <Link to="/login" className="link">Back to log in</Link>
        </p>
      </div>
    </div>
  );
};

export default VerifyEmail;
