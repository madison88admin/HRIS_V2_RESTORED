import React from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import ForgotPassword from './ForgotPassword';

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

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuthStore();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [showChoiceScreen, setShowChoiceScreen] = useState(false);
  const [loggedInUser, setLoggedInUser] = useState(null);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError('');
    setWarning('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setWarning('');

    try {
      await login(formData.email, formData.password);
      const { user } = useAuthStore.getState();
      const role = user?.role;
      const isFormerEmployee = user?.isFormerEmployee;

      // Check if user is admin/hr and isFormerEmployee - show choice screen
      if (['admin', 'hr'].includes(role) && isFormerEmployee) {
        setLoggedInUser(user);
        // If deactivated, skip choice screen — go directly to Employee Portal
        if (user.isActive === false) {
          sessionStorage.setItem('sessionMode', 'employee');
          navigate('/employee/dashboard');
          return;
        }
        setShowChoiceScreen(true);
        setLoading(false);
        return;
      }

      // Redirect based on role
      if (['admin', 'super-admin', 'hr'].includes(role)) {
        sessionStorage.setItem('sessionMode', 'admin');
        navigate('/admin/dashboard');
      }
      else if (role === 'employee') {
        navigate('/employee/dashboard');
      }
      else if (role === 'applicant') {
        navigate('/applicant/dashboard');
      }
      else {
        console.warn('Unknown role after login:', role);
        setError('Login failed: unknown account type. Contact HR.');
      }
    } catch (err) {
      // Extract error message
      let errorMessage = 'Login failed. Please try again.';
      if (err.response?.data?.error) {
        if (typeof err.response.data.error === 'object' && err.response.data.error.message) {
          errorMessage = err.response.data.error.message;
        } else if (typeof err.response.data.error === 'string') {
          errorMessage = err.response.data.error;
        }
      }

      // Check if this is a pending approval message
      const isPendingMessage = errorMessage.toLowerCase().includes('pending');
      if (isPendingMessage) {
        setWarning(errorMessage);
      } else {
        setError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleChoice = (mode) => {
    sessionStorage.setItem('sessionMode', mode);
    if (mode === 'employee') {
      navigate('/employee/dashboard');
    } else {
      navigate('/admin/dashboard');
    }
  };

  return (
    <div className="font-sans min-h-screen bg-[radial-gradient(circle_at_top_right,_#d2e4ff_0%,_#faf9fc_45%,_#eeedf1_100%)] px-4 py-8 text-slate-900 sm:px-6 lg:px-8">
      {/* Forgot Password Modal */}
      {showForgotPassword && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm">
          <div className="w-full max-w-[32rem] rounded-[28px] border border-white/70 bg-white/95 p-6 shadow-[0_30px_80px_rgba(26,58,92,0.12)] backdrop-blur sm:p-8">
            <ForgotPassword onBack={() => setShowForgotPassword(false)} />
          </div>
        </div>
      )}

      {/* Login Choice Screen */}
      {showChoiceScreen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm">
          <div className="w-full max-w-[32rem] rounded-[28px] border border-white/70 bg-white/95 p-8 shadow-[0_30px_80px_rgba(26,58,92,0.12)] backdrop-blur">
            <div className="mb-6 text-center">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Welcome back, {loggedInUser?.personalInfo?.firstName || 'User'}
              </h2>
              <p className="mt-2 text-sm text-slate-500">How would you like to log in?</p>
            </div>
            <div className="space-y-3">
              <button
                onClick={() => handleChoice('employee')}
                className="w-full flex items-center justify-center gap-3 rounded-2xl border-2 border-slate-200 bg-white px-6 py-4 text-sm font-semibold text-slate-900 transition-all hover:border-brand-accent hover:bg-brand-accent/5"
              >
                <span className="text-2xl">👤</span>
                Employee Portal
              </button>
              <button
                onClick={() => handleChoice('admin')}
                className="w-full flex items-center justify-center gap-3 rounded-2xl border-2 border-slate-200 bg-white px-6 py-4 text-sm font-semibold text-slate-900 transition-all hover:border-brand-accent hover:bg-brand-accent/5"
              >
                <span className="text-2xl">🔧</span>
                Admin Console
              </button>
            </div>
          </div>
        </div>
      )}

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
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Sign In</h2>
            <p className="mt-1 text-sm text-slate-500">Access your HRIS dashboard and workforce tools.</p>
          </header>

          {error ? (
            <div className="mb-4 rounded-2xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-text">
              {error}
            </div>
          ) : warning ? (
            <div className="mb-4 rounded-2xl border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning-text">
              {warning}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-5">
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
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="name@madison88.com"
                  autoComplete="email"
                  required
                  className="block w-full rounded-xl border-0 bg-slate-100 py-3.5 pl-11 pr-4 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none ring-1 ring-inset ring-slate-200 transition focus:bg-white focus:ring-2 focus:ring-brand-accent"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700" htmlFor="password">
                  Security Key
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotPassword(true)}
                  className="text-xs font-medium text-brand-accent transition hover:text-brand-primary"
                >
                  Forgot?
                </button>
              </div>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
                  <LockIcon />
                </div>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  required
                  className="block w-full rounded-xl border-0 bg-slate-100 py-3.5 pl-11 pr-12 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm outline-none ring-1 ring-inset ring-slate-200 transition focus:bg-white focus:ring-2 focus:ring-brand-accent"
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

            <label className="flex cursor-pointer items-center gap-3 px-1 text-sm text-slate-500">
              <input
                type="checkbox"
                id="remember-me"
                name="rememberMe"
                className="h-4 w-4 rounded border-slate-300 text-brand-accent focus:ring-brand-accent"
              />
              <span>Keep me logged in for 30 days</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center rounded-xl bg-brand-primary px-4 py-4 text-sm font-bold text-white shadow-lg shadow-brand-primary/20 transition hover:bg-brand-accent active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Logging in...' : 'Continue to Workspace'}
            </button>
          </form>
        </main>

        <footer className="mt-10 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-400">
          <a href="#" className="transition hover:text-brand-primary">Privacy Policy</a>
          <span>•</span>
          <a href="#" className="transition hover:text-brand-primary">Security Standards</a>
          <span>•</span>
          <a href="https://m88itsm.netlify.app/login" className="transition hover:text-brand-primary">Contact Support</a>
        </footer>
      </div>

      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden opacity-40">
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-brand-highlight blur-[120px]" />
        <div className="absolute right-0 top-0 h-[32rem] w-[32rem] rounded-full bg-[#bee9ff] blur-[160px]" />
      </div>
    </div>
  );
}
