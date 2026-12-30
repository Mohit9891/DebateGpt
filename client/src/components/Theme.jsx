import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';

const media = window.matchMedia('(prefers-color-scheme: dark)');
const key = 'debategpt.theme';
const preference = () => localStorage.getItem(key) || 'system';
const dark = () => preference() === 'dark' || (preference() === 'system' && media.matches);

function applyTheme() {
  document.documentElement.dataset.theme = dark() ? 'dark' : 'light';
  window.dispatchEvent(new Event('appearance'));
}
applyTheme();
media.addEventListener('change', applyTheme);
window.addEventListener('storage', event => { if (event.key === key) applyTheme(); });

function subscribe(refresh) {
  window.addEventListener('appearance', refresh);
  return () => window.removeEventListener('appearance', refresh);
}
function choose(value) {
  localStorage.setItem(key, value);
  applyTheme();
}

export default function Theme({ settings = false }) {
  const mode = useSyncExternalStore(subscribe, preference);
  const night = useSyncExternalStore(subscribe, dark);
  if (settings) return <select aria-label="Appearance" value={mode} onChange={e => choose(e.target.value)}>
    <option value="system">System</option>
    <option value="light">Light</option>
    <option value="dark">Dark</option>
  </select>;
  const Icon = night ? Sun : Moon;
  return <button className="icon-btn" aria-label={night ? 'Use light theme' : 'Use dark theme'}
    onClick={() => choose(night ? 'light' : 'dark')}><Icon size={19}/></button>;
}
