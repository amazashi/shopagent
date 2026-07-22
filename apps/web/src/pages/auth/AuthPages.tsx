import { Lock, Mail, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthShell } from '../../components/auth/AuthShell';
import { getAuthErrorMessage, useAuth } from '@/features/auth/AuthProvider';
import { useI18n } from '../../i18n/context';
import { mockDefaults } from '@/mocks/data/seed';
import { env } from '@/config/env';

export function LoginPage() {
  const { locale } = useI18n();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [remember, setRemember] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const redirectTo = searchParams.get('redirect') || '/ecommerce/video';

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');

    try {
      await login(email, password, remember);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err, locale));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <form className="auth-form" onSubmit={handleSubmit}>
        <h1 className="auth-logo">LOGO</h1>

        {error && <p className="auth-error">{error}</p>}

        <label className="auth-field">
          <Mail size={15} className="auth-field-icon" strokeWidth={1.75} />
          <input
            className="auth-input"
            type="email"
            name="email"
            placeholder={locale === 'zh' ? 'Email' : 'Email'}
            autoComplete="email"
            defaultValue={env.enableMock ? 'demo@shopagent.test' : ''}
            required
          />
        </label>

        <label className="auth-field">
          <Lock size={15} className="auth-field-icon" strokeWidth={1.75} />
          <input
            className="auth-input"
            type="password"
            name="password"
            placeholder={locale === 'zh' ? 'Password' : 'Password'}
            autoComplete="current-password"
            defaultValue={env.enableMock ? mockDefaults.testPassword : ''}
            required
          />
        </label>

        <button type="submit" className="auth-submit" disabled={submitting}>
          {submitting
            ? locale === 'zh'
              ? 'Logging in...'
              : 'Logging in...'
            : locale === 'zh'
              ? 'Log In'
              : 'Log In'}
        </button>

        <div className="auth-options">
          <label className="auth-remember">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            <span className="auth-remember-track" aria-hidden />
            <span>{locale === 'zh' ? 'Remember Me' : 'Remember Me'}</span>
          </label>
          <a href="#forgot" className="auth-link">
            {locale === 'zh' ? 'Forgot Password?' : 'Forgot Password?'}
          </a>
        </div>

        {env.enableMock && (
          <p className="auth-mock-hint">
            {locale === 'zh' ? (
              <>
                Mock 账号：分享已开通 <code>{mockDefaults.shareUser.email}</code> · 未开通{' '}
                <code>{mockDefaults.basicUser.email}</code>（密码均为 {mockDefaults.testPassword}）
              </>
            ) : (
              <>
                Mock: share enabled <code>{mockDefaults.shareUser.email}</code> · disabled{' '}
                <code>{mockDefaults.basicUser.email}</code> (password {mockDefaults.testPassword})
              </>
            )}
          </p>
        )}

        <p className="auth-switch">
          <Link to="/register">{locale === 'zh' ? 'Sign Up' : 'Sign Up'}</Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { locale } = useI18n();
  const { register } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    const invitationCode = String(form.get('invitationCode') ?? '').trim();

    try {
      await register(email, password, invitationCode);
      navigate('/ecommerce/video', { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err, locale));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <form className="auth-form" onSubmit={handleSubmit}>
        <h1 className="auth-logo">LOGO</h1>

        {error && <p className="auth-error">{error}</p>}

        <label className="auth-field">
          <Mail size={15} className="auth-field-icon" strokeWidth={1.75} />
          <input
            className="auth-input"
            type="email"
            name="email"
            placeholder={locale === 'zh' ? 'Email' : 'Email'}
            autoComplete="email"
            required
          />
        </label>

        <label className="auth-field">
          <Lock size={15} className="auth-field-icon" strokeWidth={1.75} />
          <input
            className="auth-input"
            type="password"
            name="password"
            placeholder={locale === 'zh' ? 'Password' : 'Password'}
            autoComplete="new-password"
            required
          />
        </label>

        <label className="auth-field">
          <Ticket size={15} className="auth-field-icon" strokeWidth={1.75} />
          <input
            className="auth-input"
            type="text"
            name="invitationCode"
            placeholder={locale === 'zh' ? 'Invitation Code' : 'Invitation Code'}
            defaultValue={env.enableMock ? mockDefaults.invitationCode : ''}
            required
          />
        </label>

        <button type="submit" className="auth-submit" disabled={submitting}>
          {submitting
            ? locale === 'zh'
              ? 'Signing up...'
              : 'Signing up...'
            : locale === 'zh'
              ? 'Sign Up'
              : 'Sign Up'}
        </button>

        <p className="auth-switch">
          <Link to="/login">{locale === 'zh' ? 'Sign In' : 'Sign In'}</Link>
        </p>
      </form>
    </AuthShell>
  );
}
