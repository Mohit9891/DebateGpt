import { useEffect, useRef, useState } from 'react';

export function useReplyStream() {
  const controller = useRef(null);
  const [draft, setDraft] = useState('');
  useEffect(() => () => controller.current?.abort(), []);
  function begin() {
    setDraft('');
    controller.current = new AbortController();
    return { signal: controller.current.signal, onDelta: delta => setDraft(text => text + delta) };
  }
  return { draft, begin, cancel: () => controller.current?.abort() };
}
