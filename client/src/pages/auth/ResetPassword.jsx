import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import Button from '../../components/ui/Button';

const Icon = ({ children, className = 'h-4 w-4' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    {children}
  </svg>
);

const LockIcon = () => (
  <Icon className="h-4 w-4 text-slate-500">
    <path d="M7.5 11V8.8A4.5 4.5 0 0112 4.3a4.5 4.5 0 014.5 4.5V11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M6.5 11h11v8h-11v-8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M12 14v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </Icon>
);

const EyeIcon = () => (
  <Icon className="h-4 w-4 text-slate-500">
    <path d="M2.5 12s3.2-5.5 9.5-5.5S21.5 12 21.5 12 18.3 17.5 12 17.5 2.5 12 2.5 12Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.8" />
  </Icon>
);

const EyeOffIcon = () => (
  <Icon className="h-4 w-4 text-slate-500">
    <path d="M3 4l18 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M2.5 12s3.2-5.5 9.5-5.5c1.2 0 2.3.2 3.3.5M21.5 12s-3.2 5.5-9.5 5.5c-1.2 0-2.3-.2-3.3-.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M9.3 14.7A2.5 2.5 0 0114.7 9.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </Icon>
);

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const token = searchParams.get('token');

  useEffect(() => {
    if (!token) {
      setError('Invalid reset link. Please request a new password reset.');
    }
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword: password });
      setSuccess(true);
      setTimeout(() => {
        navigate('/login', {
          state: { message: 'Password reset successful. Please log in with your new password.' }
        });
      }, 2000);
    } catch (err) {
      setError(err.response?.data?.error || 'Password reset failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="font-sans min-h-screen bg-[radial-gradient(circle_at_top_right,_#d2e4ff_0%,_#faf9fc_45%,_#eeedf1_100%)] px-4 py-8 text-slate-900 sm:px-6 lg:px-8">
        <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-[32rem] flex-col items-center justify-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/70 p-2 shadow-[0_12px_30px_rgba(26,58,92,0.10)] backdrop-blur">
            <img src="/darklogo.png" alt="Madison 88" className="h-full w-full object-contain" loading="eager" />
          </div>
          <div className="w-full rounded-[28px] border border-white/70 bg-white/95 p-6 shadow-[0_30px_80px_rgba(26,58,92,0.12)] backdrop-blur sm:p-8">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Password Reset Successful</h2>
            <p className="mt-2 text-sm text-slate-500">Your password has been reset. Redirecting to login...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="font-sans min-h-screen bg-[radial-gradient(circle_at_top_right,_#d2e4ff_0%,_#faf9fc_45%,_#eeedf1_100%)] px-4 py-8 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-[32rem] flex-col items-center justify-center">
        <header className="mb-10 flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/70 p-2 shadow-[0_12px_30px_rgba(26,58,92,0.10)] backdrop-blur">
            <img src="/darklogo.png" alt="Madison 88" className="h-full w-full object-contain" loading="eager" />
          </div>
          <h1 className="text-3xl font-black tracking-tight text-brand-primary sm:text-4xl">Madison 88</h1>
          <p className="mt-2 text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-slate-500">
            Enterprise HRIS Access Management
          </p>
        </header>

        <main className="w-full rounded-[28px] border border-white/70 bg-white/95 p-6 shadow-[0_30px_80px_rgba(26,58,92,0.12)] backdrop-blur sm:p-8">
          <header className="mb-8">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Set Your Password</h2>
            <p className="mt-1 text-sm text-slate-500">Enter your new password below.</p>
          </header>

          {error ? (
            <div className="mb-4 rounded-2xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-text">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <label className="ml-1 block text-xs font-semibold uppercase tracking-wider text-slate-700" htmlFor="password">
                New Password
              </label>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
                  <LockIcon />
                </div>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full rounded-xl border-0 bg-slate-100 py-3.5 pl-11 pr-12 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none ring-1 ring-inset ring-slate-200 transition focus:bg-white focus:ring-2 focus:ring-brand-accent"
                  placeholder="Enter new password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute inset-y-0 right-0 flex items-center pr-4 text-slate-400 transition hover:text-brand-accent"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="ml-1 block text-xs font-semibold uppercase tracking-wider text-slate-700" htmlFor="confirmPassword">
                Confirm Password
              </label>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
                  <LockIcon />
                </div>
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="block w-full rounded-xl border-0 bg-slate-100 py-3.5 pl-11 pr-12 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none ring-1 ring-inset ring-slate-200 transition focus:bg-white focus:ring-2 focus:ring-brand-accent"
                  placeholder="Confirm new password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((current) => !current)}
                  className="absolute inset-y-0 right-0 flex items-center pr-4 text-slate-400 transition hover:text-brand-accent"
                  aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'}
                >
                  {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center rounded-xl bg-brand-primary px-4 py-4 text-sm font-bold text-white shadow-lg shadow-brand-primary/20 transition hover:bg-brand-accent active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={!token || loading}
            >
              {loading ? 'Setting Password...' : 'Set Password'}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="text-sm font-medium text-brand-accent transition hover:text-brand-primary"
              >
                Back to Login
              </button>
            </div>
          </form>
        </main>
      </div>

      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden opacity-40">
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-brand-highlight blur-[120px]" />
        <div className="absolute right-0 top-0 h-[32rem] w-[32rem] rounded-full bg-[#bee9ff] blur-[160px]" />
      </div>
    </div>
  );
}