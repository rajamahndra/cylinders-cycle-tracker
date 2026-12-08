import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { ApiError, api, errorMessage, json, type Session } from './api';
import { Inventory } from './Inventory';

import { Brand } from './ui';

function CylinderArt() {
  return (
    <svg className="cylinder-art" viewBox="0 0 456 206" aria-hidden="true">
      <defs>
        <pattern id="art-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0v20" fill="none" stroke="#283954" strokeWidth=".6" />
        </pattern>
        <g id="cylinder-shape" strokeWidth="1.4" strokeLinejoin="round">
          <path d="M23 30V14h24v16l-6 4v8H29v-8zM28 14V8h14v6M35 8V3m-8 0h16" fill="#1c2c45" />
          <path d="M29 42h12v7c15 5 24 16 24 29v82c0 10-60 10-60 0V78c0-13 9-24 24-29z" />
          <path d="M5 81c0 10 60 10 60 0M5 143c0 10 60 10 60 0M15 95v33" fill="none" />
          <path d="M24 109h22m-22 7h13" fill="none" strokeLinecap="round" />
        </g>
      </defs>
      <rect x="58" y="15" width="338" height="161" rx="11" fill="url(#art-grid)" stroke="#354a67" />
      <path d="M58 40h338M14 185h428" stroke="#354a67" />
      <circle cx="74" cy="28" r="2.5" fill="#8fb7ec" />
      <circle cx="84" cy="28" r="2.5" fill="#546c8c" />
      <circle cx="94" cy="28" r="2.5" fill="#546c8c" />
      <path d="M88 149h43l14-16m182-34h26l12-13h44" fill="none" stroke="#5d7da7" strokeDasharray="4 4" />
      <circle cx="88" cy="149" r="4" fill="#85a8d9" />
      <circle cx="409" cy="86" r="4" fill="#85a8d9" />
      <use href="#cylinder-shape" transform="translate(134 56) scale(.76)" fill="#172842" stroke="#607da6" />
      <use href="#cylinder-shape" transform="translate(271 47) scale(.82)" fill="#1b304c" stroke="#789acc" />
      <use href="#cylinder-shape" transform="translate(188 13)" fill="#243e61" stroke="#a2c7ff" />
    </svg>
  );
}

function Login({ signedIn }: { signedIn: (session: Session) => void }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState({ username: false, password: false });

  function fieldProps(name: keyof typeof missing) {
    return {
      id: name,
      name,
      required: true,
      'aria-invalid': missing[name],
      'aria-describedby': missing[name] ? `login-${name}-error` : undefined,
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        const value = event.currentTarget.value;
        if (missing[name] && (name === 'username' ? value.trim() : value)) {
          setMissing((previous) => ({ ...previous, [name]: false }));
        }
      },
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const missingUsername = !String(fields.get('username') ?? '').trim();
    const missingPassword = !fields.get('password');
    setMissing({ username: missingUsername, password: missingPassword });
    setError('');
    if (missingUsername || missingPassword) {
      const field = event.currentTarget.elements.namedItem(missingUsername ? 'username' : 'password');
      if (field instanceof HTMLInputElement) field.focus();
      return;
    }
    setBusy(true);
    try {
      signedIn(await api<Session>('/auth/login', json('POST', Object.fromEntries(fields))));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="konten" tabIndex={-1}>
      <section className="login hero" data-enter aria-labelledby="login-title">
        <aside className="login-panel">
          <Brand />
          <div className="login-story">
            <p className="login-headline">
              Gas cylinder tracking <br />
              in one place.
            </p>
            <p>Workspace for the Samator operations team.</p>
            <ul>
              <li>Find cylinders by serial number or recipient</li>
              <li>Update fill, delivery, and return status</li>
              <li>Record the recipient when a cylinder is delivered</li>
            </ul>
          </div>
          <CylinderArt />
        </aside>
        <div className="login-main">
          <div className="login-wrap">
            <h1 id="login-title">Sign in to Cylinder Inventory</h1>
            <p className="muted login-intro">Use the username and password provided by your administrator.</p>
            <form noValidate onSubmit={submit}>
              <label htmlFor="username">Username</label>
              <input {...fieldProps('username')} autoComplete="username" maxLength={120} />
              {missing.username && (
                <p id="login-username-error" className="field-error" role="alert">
                  Username is required.
                </p>
              )}
              <label htmlFor="password">Password</label>
              <div className="password-field">
                <input {...fieldProps('password')} type={visible ? 'text' : 'password'} autoComplete="current-password" maxLength={256} />
                <button className="icon-button" type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>
                  {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
              {missing.password && (
                <p id="login-password-error" className="field-error" role="alert">
                  Password is required.
                </p>
              )}
              {error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )}
              <button className="button primary login-submit" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={18} aria-hidden="true" />
              </button>
            </form>
            <p className="login-help muted">Need access? Contact your administrator.</p>
          </div>
        </div>
      </section>
    </main>
  );
}

export function App() {
  const [session, setSession] = useState<Session | null>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const signedOut = useCallback(() => setSession(null), []);
  useEffect(() => {
    const controller = new AbortController();
    api<Session>('/auth/session', { signal: controller.signal })
      .then(setSession)
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiError && failure.status === 401) setSession(null);
        else setError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <>
      <a href="#konten" className="skip-link">
        Skip to content
      </a>
      {session === undefined ? (
        <main id="konten" tabIndex={-1} className="session-state">
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button
                className="button"
                onClick={() => {
                  setError('');
                  retry(attempt + 1);
                }}
              >
                Try again
              </button>
            </>
          ) : (
            <div className="session-skeleton" role="status">
              <span className="sr-only">Checking your session…</span>
              <span className="skeleton" />
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
          )}
        </main>
      ) : session ? (
        <Inventory username={session.username} signedOut={signedOut} />
      ) : (
        <Login signedIn={setSession} />
      )}
    </>
  );
}
