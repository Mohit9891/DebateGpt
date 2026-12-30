import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useDebate } from '../context/DebateContext';
import { ErrorNotice, Modal } from './ui';

export default function DeleteAccount() {
  const { user, logout } = useAuth(); const { resetDebate } = useDebate(); const navigate = useNavigate();
  const [open, setOpen] = useState(false); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (!user) return null;
  async function remove() {
    setBusy(true); setError('');
    try {
      await authApi.remove();
      localStorage.removeItem(`debategpt.workspace.${user.id}`);
      localStorage.removeItem('debate_session_id');
      for (const key of Object.keys(sessionStorage)) if (key.startsWith('debategpt.pending.')) sessionStorage.removeItem(key);
      resetDebate(); logout(); navigate('/');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <section className="card settings-card" style={{ marginTop: 24 }}><h2>Delete your account</h2><p>This removes your profile, owned debates and messages, documents and chunks, saved items, and linked feedback from the live database. Backups expire according to the hosting provider’s retention policy. Your Google account is unaffected.</p><button className="btn secondary" onClick={() => setOpen(true)}>Delete my DebateGPT account</button>{open && <Modal title="Delete your account permanently?" onClose={() => { if (!busy) setOpen(false); }}><p>All account data listed above will be deleted. This cannot be undone. Type DELETE to confirm.</p><label htmlFor="delete-confirm">Confirmation</label><input id="delete-confirm" value={text} onChange={e => setText(e.target.value)} autoComplete="off"/><ErrorNotice message={error}/><div className="actions" style={{ marginTop: 20 }}><button className="btn secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</button><button className="btn" disabled={text !== 'DELETE' || busy} onClick={remove}>{busy ? 'Deleting…' : 'Permanently delete account'}</button></div></Modal>}</section>;
}
