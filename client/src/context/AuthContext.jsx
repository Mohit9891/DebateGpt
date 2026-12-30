/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from "react";
import { authApi, getSessionId } from "../api/client.js";
import { useDebate } from './DebateContext';

export const AuthContext = createContext({ user: null, loading: true });

export function AuthProvider({ children }) {
  const { resetDebate, setVoiceMode } = useDebate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('debate_jwt')));

  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const token = localStorage.getItem('debate_jwt');
    if (!token) return;
    let active = true;
    authApi.me().then(({ user }) => {
      if (!active || token !== localStorage.getItem('debate_jwt')) return;
      setUser(user);
      setVoiceMode(!!user.preferences?.voiceMode);
    }).catch(error => {
      if (active && error.status !== 401) setUnavailable(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [setVoiceMode]);

  const loginWithGoogle = async (idToken) => {
    const data = await authApi.google({ idToken, sessionId: getSessionId() });
    localStorage.setItem("debate_jwt", data.token);
    setVoiceMode(!!data.user.preferences?.voiceMode);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    resetDebate();
    localStorage.removeItem("debate_jwt");
    localStorage.removeItem('debate_session_id');
    for (const key of Object.keys(sessionStorage)) if (key.startsWith('debategpt.pending.')) sessionStorage.removeItem(key);
    setUser(null);
  };

  useEffect(() => {
    const expired = () => { logout(); window.location.assign('/login'); };
    const sync = e => { if (e.key === 'debate_jwt') window.location.reload(); };
    window.addEventListener('session-expired', expired);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('session-expired', expired);
      window.removeEventListener('storage', sync);
    };
  });
  if (loading) return <main role="status" className="card">Restoring your account...</main>;
  if (unavailable) return <main className="card" role="alert">Unable to restore your account. Your login is still saved.
    <button className="btn" onClick={() => window.location.reload()}>Retry connection</button>
    <button className="btn secondary" onClick={() => { logout(); setUnavailable(false); }}>Sign out</button>
  </main>;
  return (
    <AuthContext.Provider value={{ user, loading, loginWithGoogle, logout, isLoggedIn: Boolean(user) }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
