/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { knowledgeApi, workspaceApi } from '../api/client';

const WorkspaceContext = createContext(null);
export function WorkspaceProvider({ children }) {
  const { user } = useAuth();
  return <WorkspaceStore key={user?.id || 'guest'} user={user}>{children}</WorkspaceStore>;
}
function WorkspaceStore({ user, children }) {
  const [collection, setCollection] = useState({ documents: [], bookmarks: [], evidence: [] });
  const [reducedMotion, setReducedMotion] = useState(() => user ? !!user.preferences?.reducedMotion : localStorage.getItem('debategpt.reducedMotion') === 'true');
  const [toast, setToast] = useState('');
  const [avatarsEnabled, setAvatarsEnabled] = useState(() => localStorage.getItem('debategpt.avatars') !== 'off');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!!user);
  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try { setCollection(await workspaceApi.get()); setError(''); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { if (user) { workspaceApi.get().then(setCollection).catch(e => setError(e.message)).finally(() => setLoading(false)); } }, [user]);
  useEffect(() => { document.documentElement.dataset.reducedMotion = String(reducedMotion); }, [reducedMotion]);
  useEffect(() => {
    if (!collection.documents.some(d => d.status === 'processing')) return;
    const timer = setTimeout(refresh, 3000);
    return () => clearTimeout(timer);
  }, [collection, refresh, loading]);
  const update = (field, value) => {
    if (field === 'avatarsEnabled') { setAvatarsEnabled(value); localStorage.setItem('debategpt.avatars', value ? 'on' : 'off'); }
    if (field === 'reducedMotion') { setReducedMotion(value); if (!user) localStorage.setItem('debategpt.reducedMotion', String(value)); }
  };
  async function toggleBookmark(debate) {
    if (!user) { setToast('Sign in to save bookmarks across devices.'); return; }
    try {
      if (collection.bookmarks.some(d => d._id === debate._id)) await workspaceApi.remove('bookmark', debate._id);
      else await workspaceApi.save('bookmark', debate._id);
      await refresh();
    } catch (e) { setToast(e.message); }
  }
  async function saveEvidence(source) {
    if (!user) { setToast('Sign in to save evidence to your account.'); return; }
    if (!source.chunkId) { setToast('This legacy reference has no source ID. Start a new debate to save current evidence.'); return; }
    try { await workspaceApi.save('evidence', source.chunkId); await refresh(); setToast('Evidence saved to your account library.'); }
    catch (e) { setToast(e.message); }
  }
  async function removeItem(kind, item) {
    if (kind === 'documents') await knowledgeApi.remove(item._id);
    else await workspaceApi.remove(kind === 'bookmarks' ? 'bookmark' : 'evidence', item._id || item.chunkId);
    await refresh();
  }
  return <WorkspaceContext.Provider value={{ data: { ...collection, reducedMotion, avatarsEnabled }, update, notify: setToast, toggleBookmark, saveEvidence, refresh, removeItem, loading, error }}>{children}{toast && <div className="toast" role="status">{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}>×</button></div>}</WorkspaceContext.Provider>;
}
export const useWorkspace = () => useContext(WorkspaceContext);
