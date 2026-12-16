import { useEffect, useState } from 'react';
export function useRemote(loader, enabled = true) {
  const [state, setState] = useState({ data: null, loading: enabled, error: '' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    Promise.resolve().then(() => { if (active) setState(s => ({ ...s, loading: true, error: '' })); return loader(); }).then(data => { if (active) setState({ data, loading: false, error: '' }); }).catch(e => { if (active) setState({ data: null, loading: false, error: e.message }); });
    return () => { active = false; };
  }, [loader, enabled, revision]);
  return { ...state, loading: enabled && state.loading, retry: () => setRevision(v => v + 1) };
}
