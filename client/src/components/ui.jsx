import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bookmark, Check, FileText, MessageSquare, Search, Sparkles, X } from 'lucide-react';
export function PageHeader({ eyebrow, title, subtitle, children }) {
  return <header className="page-header"><div><span className="eyebrow">{eyebrow || 'THINK. ARGUE. EXPLORE.'}</span><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{children && <div className="actions">{children}</div>}</header>;
}
export function SearchBar({ value, onChange, placeholder = 'Search your debates…' }) {
  return <label className="search"><Search size={18}/><input aria-label={placeholder} placeholder={placeholder} value={value} onChange={onChange}/></label>;
}
export function StatCard({ icon: Icon = MessageSquare, label, value, detail }) {
  return <article className="stat-card"><span className="icon-tile"><Icon size={20}/></span><span className="muted">{label}</span><strong>{value ?? '—'}</strong>{detail && <small>{detail}</small>}</article>;
}
export function EmptyState({ title = 'A little space for your next big idea.', description, action, to = '/setup' }) {
  return <div className="empty-state"><span className="empty-icon"><MessageSquare size={30}/><Sparkles size={16}/></span><h3>{title}</h3><p>{description}</p>{action && <Link className="btn secondary" to={to}>{action}<ArrowUpRight size={16}/></Link>}</div>;
}
export function LoadingSkeleton({ count = 3 }) {
  return <div className="stack" role="status" aria-label="Loading">{Array.from({ length: count }, (_, i) => <div className="skeleton" key={i}/>)}<span className="sr-only">Loading…</span></div>;
}
export function ErrorNotice({ message, retry }) {
  return message ? <div className="error-notice" role="alert">{message}{retry && <button className="text-btn" onClick={retry}>Try again</button>}</div> : null;
}
export function Modal({ title, children, onClose }) {
  const ref = useRef(null); const id = useId();
  useEffect(() => { const el = ref.current; el.showModal(); return () => el.close(); }, []);
  return <dialog ref={ref} className="modal" aria-labelledby={id} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}><div className="section-heading"><h2 id={id}>{title}</h2><button className="icon-btn" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>{children}</dialog>;
}
export function Dropdown({ label, children }) {
  return <details className="dropdown"><summary aria-label={typeof label === 'string' ? label : 'Account menu'}>{label}</summary><div className="dropdown-panel">{children}</div></details>;
}
export function UpgradeBanner() {
  return <div className="upgrade-banner"><Sparkles size={22}/><h3>Room for bigger ideas.</h3><p>Meet the next chapter of DebateGPT.</p><Link to="/pricing">Explore Pro <ArrowUpRight size={15}/></Link><small>Plans preview · not yet on sale</small></div>;
}
export function DebateCard({ debate, saved, onSave }) {
  return <article className="debate-card"><span className={`persona-mark ${debate.personalityId}`}><MessageSquare size={22}/></span><div className="debate-card-content"><Link to={`/chat/${debate._id}`}><h3>{debate.title || debate.topic}</h3></Link><div className="metadata"><span className="capitalize">{debate.persona?.name || debate.personalityId}</span><span>{new Date(debate.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>{Number.isFinite(debate.turns) && <span>{debate.turns} turns</span>}</div></div><span className={`badge ${debate.status === 'active' ? 'green' : ''}`}>{debate.status === 'active' ? 'In progress' : 'Completed'}</span>{onSave && <button className={`icon-btn ${saved ? 'selected' : ''}`} aria-label={saved ? 'Remove bookmark' : 'Bookmark debate'} aria-pressed={saved} onClick={() => onSave(debate)}><Bookmark size={18} fill={saved ? 'currentColor' : 'none'}/></button>}<Link className="icon-btn" aria-label={`View ${debate.title || debate.topic}`} to={`/chat/${debate._id}`}><ArrowUpRight size={19}/></Link></article>;
}
export function EvidenceCard({ source, onSave }) {
  const safeUrl = /^https?:\/\//i.test(source.sourceUrl || '') ? source.sourceUrl : null;
  return <article className="evidence-card"><div className="section-heading"><strong><FileText size={15}/> {source.source || 'Reference material'}</strong>{onSave && <button className="icon-btn" aria-label="Save evidence to library" onClick={() => onSave(source)}><Bookmark size={16}/></button>}</div><p>{source.chunk}</p>{safeUrl && <a href={safeUrl} target="_blank" rel="noreferrer">Read original source <ArrowUpRight size={14}/></a>}</article>;
}
export function PricingCard({ name, price, description, features, featured, onChoose }) {
  return <article className={`pricing-card ${featured ? 'featured' : ''}`}>{featured && <span className="plan-ribbon">FOR THE CURIOUS MIND</span>}<span className="eyebrow">{name}</span><h2>{price}<small>{price !== 'Custom' && '/month'}</small></h2><p>{description}</p><button className={`btn ${featured ? '' : 'secondary'}`} onClick={onChoose}>{name === 'Free' ? 'Start exploring' : name === 'Pro' ? 'Explore Pro' : 'Team enquiries'}<ArrowUpRight size={16}/></button><ul>{features.map(f => <li key={f}><Check size={16}/>{f}</li>)}</ul></article>;
}
