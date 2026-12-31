import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApiForm } from '../useApiForm';
import { FormAlert } from '../FormAlert';
import { currentYear } from '../../../lib/currentYear';
import { clearSession } from '../../../lib/useSession';
import styles from './StudentLogin.module.css';
import { normalizeIdentifier } from '../../../lib/text';

export function StudentLoginPage() {
  const [visible, setVisible] = useState(false);
  const navigate = useNavigate();
  const { message, tone, pending, retryIn, retryLabel, errorSeq, submit } = useApiForm('auth/students/login', () => { clearSession(); navigate('/student/dashboard'); });
  const [matricNo, setMatricNo] = useState('');
  const [password, setPassword] = useState('');
  const icon = visible ? '/assets/icons/password-hide.svg' : '/assets/icons/password-reveal.svg';
  const label = visible ? 'Hide password' : 'Show password';
  return <div className={`${styles.loginPage} log-in-body`}>
    <header><nav className="log-in-nav"><Link to="/" className="logo-link"><div><img src="/assets/logos/NACOS-logo.svg" alt="NACOS Logo" /></div><div><img src="/assets/logos/DELSU-logo.svg" alt="DELSU Logo" /></div><p className="log-in-nav-logo-name">NACOS DUES</p></Link></nav></header>
    <main className="log-in-section"><div className="log-in-section-intro"><h1>Welcome Back</h1><p>Log in to view your dues and payment history</p></div>
      <form onSubmit={submit} aria-busy={pending}>
        {message && <FormAlert id="auth-alert" message={message} tone={tone} focusKey={errorSeq} />}
        <label htmlFor="matric-no">Matric Number or Email</label><input type="text" name="identifier" id="matric-no" placeholder="e.g. FOC/25/26/340417" autoComplete="username" required value={matricNo} aria-invalid={message && tone === 'error' ? true : undefined} aria-describedby={message ? 'auth-alert' : undefined} onChange={(event) => setMatricNo(normalizeIdentifier(event.target.value))} />
        <label htmlFor="login-password">Password</label><div className="password-input-wrapper"><input type={visible ? 'text' : 'password'} name="password" id="login-password" autoComplete="current-password" required value={password} aria-invalid={message && tone === 'error' ? true : undefined} aria-describedby={message ? 'auth-alert' : undefined} onChange={(event) => setPassword(event.target.value)} /><button type="button" className="password-toggle-btn" aria-label={label} title={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible((value) => !value)}><img src={icon} alt="" className="password-toggle-icon" /></button></div>
        <Link to="/forgot-password?role=student" className="forgot-password">Forgot Password?</Link><div className="log-in-buttons"><button type="submit" disabled={pending || retryIn > 0}>{pending ? <><span className="auth-spinner" aria-hidden /> Signing in…</> : retryIn ? `Try again in ${retryLabel}` : 'Continue'}</button></div>
        <div className="admin-login"><Link to="/create-account">New here? Create account</Link><Link to="/admin-login">NACOS staff? Admin login</Link></div>
      </form>
    </main>
    <footer><p>© {currentYear()} NACOS · Delta State University.</p></footer>
  </div>;
}
