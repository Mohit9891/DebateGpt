/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
const WorkspaceContext = createContext(null);
export function WorkspaceProvider({ children }) {
  const { user } = useAuth();
  const key = `debategpt.workspace.${user?.id || 'guest'}`;
  return <WorkspaceStore key={key} storageKey={key}>{children}</WorkspaceStore>;
}
function WorkspaceStore({ storageKey, children }) {
  const [data, setData] = useState(() => { try { return JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { return {}; } });
  const [toast, setToast] = useState('');
  useEffect(() => { document.documentElement.dataset.reducedMotion = String(!!data.reducedMotion); }, [data.reducedMotion]);
  const notify = message => setToast(message);
  const update = (field, value) => setData(previous => {
    const next = { ...previous, [field]: typeof value === 'function' ? value(previous[field] || []) : value };
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { setToast('Browser storage is full. This change will last for this visit only.'); }
    return next;
  });
  const toggleBookmark = debate => update('bookmarks', list => list.some(d => d._id === debate._id) ? list.filter(d => d._id !== debate._id) : [debate, ...list]);
  const saveEvidence = source => { update('evidence', list => list.some(s => s.chunk === source.chunk && s.source === source.source) ? list : [{ ...source, savedAt: new Date().toISOString() }, ...list]); notify('Evidence saved in this browser’s library.'); };
  return <WorkspaceContext.Provider value={{ data, update, notify, toggleBookmark, saveEvidence }}>{children}{toast && <div className="toast" role="status">{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}>×</button></div>}</WorkspaceContext.Provider>;
}
export const useWorkspace = () => useContext(WorkspaceContext);
