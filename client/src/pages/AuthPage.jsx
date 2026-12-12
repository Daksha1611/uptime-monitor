import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate({ name, email, password }, isRegister) {
  const errors = {};
  if (isRegister && !name.trim()) errors.name = 'Name is required';
  if (!EMAIL_RE.test(email.trim())) errors.email = 'Enter a valid email';
  if (isRegister && password.length < 8) errors.password = 'Password must be at least 8 characters';
  if (!isRegister && !password) errors.password = 'Password is required';
  return errors;
}

export default function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const redirectTo = location.state?.from?.pathname || '/';
  if (user) return <Navigate to={redirectTo} replace />;

  const update = (field) => (e) => {
    setValues((v) => ({ ...v, [field]: e.target.value }));
    setErrors((errs) => ({ ...errs, [field]: undefined }));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    const clientErrors = validate(values, isRegister);
    setErrors(clientErrors);
    setFormError('');
    if (Object.keys(clientErrors).length) return;

    setSubmitting(true);
    try {
      if (isRegister) await register(values);
      else await login({ email: values.email, password: values.password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const fieldErrors = err.fieldErrors?.() ?? {};
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) setFormError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-card">
      <h1>{isRegister ? 'Create your account' : 'Welcome back'}</h1>
      <p className="muted">
        {isRegister
          ? 'Monitor your websites and APIs and get a clear record of every outage.'
          : 'Log in to see the status of your monitors.'}
      </p>
      <form onSubmit={handleSubmit} noValidate>
        {isRegister && (
          <div className="field">
            <label htmlFor="name">Name</label>
            <input id="name" value={values.name} onChange={update('name')} autoComplete="name" />
            {errors.name && <p className="field-error">{errors.name}</p>}
          </div>
        )}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={values.email}
            onChange={update('email')}
            autoComplete="email"
          />
          {errors.email && <p className="field-error">{errors.email}</p>}
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={values.password}
            onChange={update('password')}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
          />
          {errors.password && <p className="field-error">{errors.password}</p>}
        </div>
        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Log in'}
        </button>
      </form>
      <p className="auth-switch">
        {isRegister ? (
          <>
            Already have an account? <Link to="/login">Log in</Link>
          </>
        ) : (
          <>
            New here? <Link to="/register">Create an account</Link>
          </>
        )}
      </p>
    </div>
  );
}
