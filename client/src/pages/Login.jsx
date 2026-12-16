import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ErrorNotice } from '../components/ui';
import ThinkerArt from '../components/ThinkerArt';
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
export default function Login() {
  const navigate = useNavigate(); const [params] = useSearchParams(); const { user, loginWithGoogle } = useAuth(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const ref = useRef(null);
  const requested = params.get('next') || '/dashboard'; const next = requested.startsWith('/') && !requested.startsWith('//') ? requested : '/dashboard';
  const callback = useRef(loginWithGoogle); callback.current = loginWithGoogle;
  useEffect(() => { if (user) navigate(next, { replace: true }); }, [user, navigate, next]);
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || user) return;
    let active = true;
    function render() {
      if (!active || !window.google?.accounts?.id || !ref.current) return;
      window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: async response => { if (!active) return; setBusy(true); setError(''); try { await callback.current(response.credential); } catch (e) { if (active) setError(e.message); } finally { if (active) setBusy(false); } } });
      window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 260 });
    }
    let script = document.getElementById('google-gsi');
    if (!script) { script = document.createElement('script'); script.id = 'google-gsi'; script.src = 'https://accounts.google.com/gsi/client'; script.async = true; document.head.appendChild(script); }
    const failed = () => { if (active) setError('Google sign-in could not load. Check your connection and reload.'); };
    script.addEventListener('load', render); script.addEventListener('error', failed); render();
    return () => { active = false; script.removeEventListener('load', render); script.removeEventListener('error', failed); };
  }, [user]);
  return <div className="login-layout"><div className="login-art"><ThinkerArt/><h2>Bring an open mind.<br/>We’ll bring the other side.</h2></div><section className="card login-card"><span className="eyebrow">YOUR NEXT CHAPTER</span><h1>Good to have<br/>you here.</h1><p>Sign in to revisit your debates, explore research, and keep the conversation going.</p>{GOOGLE_CLIENT_ID ? <div ref={ref} className="google-button"/> : <ErrorNotice message="Google sign-in is not configured. Set VITE_GOOGLE_CLIENT_ID in the frontend deployment environment."/>}{busy && <p role="status">Signing you in…</p>}<ErrorNotice message={error}/><hr/><Link className="text-link" to="/setup">Just exploring? Start as a guest ↗</Link><small>Your profile is managed by Google. We never ask for your password.</small></section></div>;
}
