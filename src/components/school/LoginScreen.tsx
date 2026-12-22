import { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Phone,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  claimMasterAdmin,
  loginWithCredentials,
} from '../../services/schoolApi';
import type { AuthSessionUser, AuthStatusResponse } from '../../types/school';
import { APP_LOGO_SRC, PWAInstallButton } from './PWAInstallUI';
import { SUPPORT_CONTACT, UserGuideModule } from './UserGuideModule';

interface LoginScreenProps {
  status: AuthStatusResponse | null;
  statusError: string | null;
  sessionNotice: string | null;
  onAuthenticated: (user: AuthSessionUser) => void;
  onRetryStatus: () => void;
}

export function LoginScreen({
  status,
  statusError,
  sessionNotice,
  onAuthenticated,
  onRetryStatus,
}: LoginScreenProps) {
  const isFirstRunSetup = Boolean(
    status &&
      status.mongoConfigured &&
      !status.adminConfigured &&
      !status.envAdminConfigured &&
      !status.adminClaimed,
  );

  const [loginId, setLoginId] = useState(isFirstRunSetup ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showGuideModal, setShowGuideModal] = useState(false);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { user } = await loginWithCredentials(loginId.trim(), password);
      setPassword('');
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError('Admin password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const { user } = await claimMasterAdmin(loginId.trim(), password);
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to set up Master Admin account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <img
            src={APP_LOGO_SRC}
            alt="Result Sheet 2026-27 logo"
            referrerPolicy="no-referrer"
            className="mx-auto mb-3 h-20 w-20 rounded-2xl border border-emerald-900/15 object-cover shadow-md shadow-emerald-950/15"
          />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Result Sheet 2026-27
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Multi-School Examination &amp; Result Management Software
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs">
          {!status && !statusError ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Checking server status...
            </div>
          ) : statusError ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{statusError}</span>
              </div>
              <button
                type="button"
                onClick={onRetryStatus}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Connection
              </button>
            </div>
          ) : status && !status.mongoConfigured ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="space-y-1">
                  <p className="font-semibold">Database Not Connected</p>
                  <p>
                    Multi-school accounts require MongoDB. Please configure{' '}
                    <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                      MONGODB_URI
                    </code>{' '}
                    in Settings → Secrets, then click Retry.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onRetryStatus}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-medium text-white hover:bg-emerald-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Connection
              </button>
            </div>
          ) : isFirstRunSetup ? (
            <form onSubmit={(e) => void handleAdminSetup(e)} className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <div>
                  <p className="font-semibold">First-Time Owner Setup</p>
                  <p className="mt-0.5 text-emerald-900">
                    Create your Master Admin Login ID and Password. Only the Master Admin can add schools, reset passwords, and update school profiles.
                  </p>
                </div>
              </div>

              {(error || sessionNotice) && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error || sessionNotice}</span>
                </div>
              )}

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium text-slate-700">Master Admin Login ID</span>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="admin"
                  className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium text-slate-700">Create Admin Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 pr-10 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium text-slate-700">Confirm Admin Password</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting ? 'Setting Up...' : 'Create Master Admin Account'}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-slate-900">Sign In</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Enter the Login ID and Password assigned to your school (or Master Admin credentials).
                </p>
              </div>

              {(error || sessionNotice) && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error || sessionNotice}</span>
                </div>
              )}

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium text-slate-700">Login ID</span>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  autoFocus
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="Enter your school Login ID"
                  className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium text-slate-700">Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 pr-10 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                <Lock className="h-3.5 w-3.5" />
                {submitting ? 'Signing In...' : 'Sign In'}
              </button>

              <p className="pt-1 text-center text-[11px] text-slate-500">
                School profiles and login credentials are managed by the software administrator.
              </p>
            </form>
          )}
        </div>

        <div className="mt-4 flex flex-col items-center gap-2.5 text-center">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <PWAInstallButton variant="subtle" />
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <HelpCircle className="h-3.5 w-3.5 text-emerald-800" />
              User Guide
            </button>
          </div>
          <a
            href={SUPPORT_CONTACT.telHref}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 hover:text-emerald-800"
          >
            <Phone className="h-3 w-3 text-emerald-800" />
            <span>
              Support: <strong className="text-slate-800">{SUPPORT_CONTACT.name}</strong> ·{' '}
              <span className="font-mono font-semibold text-emerald-800">{SUPPORT_CONTACT.phone}</span>
            </span>
          </a>
          <p className="text-[11px] text-slate-400">
            Each school&apos;s students, marks, results, and certificates stay completely private and separated.
          </p>
        </div>
      </div>

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Complete User Guide and Support"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-2.5 sm:p-5"
        >
          <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Complete User Guide &amp; Support
                </h2>
                <p className="text-[11px] text-slate-500">
                  Step-by-step instructions for Result Sheet 2026-27
                </p>
              </div>
              <button
                type="button"
                aria-label="Close user guide"
                onClick={() => setShowGuideModal(false)}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5">
              <UserGuideModule compactHeader />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
