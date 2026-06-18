import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../lib/api';

const Icon = ({ children, className = 'h-4 w-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    {children}
  </svg>
);

const MailIcon = () => (
  <Icon className="h-4 w-4 text-slate-500">
    <path d="M4.5 7.5h15v9h-15v-9Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="m5.5 8.5 6.5 5 6.5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </Icon>
);

const CheckCircleIcon = () => (
  <Icon className="h-16 w-16 text-green-600">
    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.8" fill="none" />
    <path d="M8 12l2 2 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </Icon>
);

const ArrowLeftIcon = () => (
  <Icon className="h-4 w-4">
    <path d="M19 12H5M12 19l-7-7 7-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </Icon>
);

export default function ForgotPassword({ onBack }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await api.post('/auth/forgot-password', { email });
      setSuccess(true);
    } catch (err) {
      const errorMsg = err.response?.data?.error || 'Failed to send reset email. Please try again.';
      setError(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="space-y-6 text-center">
        <div className="flex justify-center">
          <CheckCircleIcon />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900">Check Your Email</h3>
          <p className="mt-2 text-sm text-slate-500">
            We've sent a password reset link to <strong>{email}</strong>. Click the link in the email to set a new password.
          </p>
        </div>
        <p className="text-xs text-slate-400">
          The link will expire in 24 hours. If you don't receive an email, check your spam folder.
        </p>
        <button
          onClick={() => {
            setSuccess(false);
            setEmail('');
            onBack?.();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          <ArrowLeftIcon />
          Back to Login
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-lg font-bold text-slate-900">Forgot Your Password?</h3>
        <p className="mt-1 text-sm text-slate-500">
          Enter your email address and we'll send you a link to reset your password.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-text">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <label className="ml-1 block text-xs font-semibold uppercase tracking-wider text-slate-700" htmlFor="email">
            Corporate Email
          </label>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
              <MailIcon />
            </div>
            <input
              id="email"
              type="email"
              name="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError('');
              }}
              placeholder="name@madison88.com"
              autoComplete="email"
              required
              className="block w-full rounded-xl border-0 bg-slate-100 py-3.5 pl-11 pr-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none ring-1 ring-inset ring-slate-200 transition focus:bg-white focus:ring-2 focus:ring-brand-accent"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || !email}
          className="flex w-full items-center justify-center rounded-xl bg-brand-primary px-4 py-4 text-sm font-bold text-white shadow-lg shadow-brand-primary/20 transition hover:bg-brand-accent active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? 'Sending Reset Link...' : 'Send Reset Link'}
        </button>

        <button
          type="button"
          onClick={onBack}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          <ArrowLeftIcon />
          Back to Login
        </button>
      </form>
    </div>
  );
}
