import Theme from '../components/Theme';
import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChartColumn, Bell, BookOpen, ChevronDown, Home, Library, Menu, MessageSquare, Plus, Settings, Swords, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Dropdown, SearchBar, UpgradeBanner } from '../components/ui';
const links = [['/dashboard', Home, 'Home'], ['/setup', Swords, 'Debate Arena'], ['/personas', Users, 'AI Personas'], ['/research', BookOpen, 'Research Mode'], ['/history', MessageSquare, 'My Debates'], ['/analytics', ChartColumn, 'Analytics'], ['/library', Library, 'Library'], ['/settings', Settings, 'Settings']];
export function Brand() { return <Link to="/" className="brand"><span className="brand-icon"><MessageSquare size={23}/></span>Debate<span>GPT</span><span className="brand-dot">.</span></Link>; }
export function AppSidebar({ close }) {
  const { user, logout } = useAuth(); const location = useLocation();
  return <><div className="sidebar-brand"><Brand/><button className="icon-btn mobile-only" aria-label="Close navigation" onClick={close}><X size={20}/></button></div><p className="sidebar-tagline">Think. Argue. Explore.</p><Link to="/setup" className="btn sidebar-new" onClick={close}><Plus size={18}/> New debate</Link><span className="nav-label">YOUR WORKSPACE</span><nav aria-label="Main navigation">{links.map(([to, Icon, label]) => <NavLink key={to} to={to} onClick={close} className={({ isActive }) => `nav-item ${isActive || (to === '/setup' && location.pathname.startsWith('/chat')) ? 'active' : ''}`}><Icon size={19}/>{label}{to === '/research' && <span className="nav-tag">RAG</span>}</NavLink>)}</nav><div className="sidebar-bottom"><UpgradeBanner/><Dropdown label={<div className="account-row"><span className="avatar">{user?.name?.[0] || 'G'}</span><span><strong>{user?.name || 'Guest explorer'}</strong><small>{user ? 'Your workspace' : 'No account needed to try'}</small></span><ChevronDown size={15}/></div>}><Link to="/settings">Account settings</Link>{user ? <button onClick={logout}>Sign out</button> : <Link to="/login">Sign in with Google</Link>}</Dropdown></div></>;
}
export function TopNavbar({ open }) {
  const [search, setSearch] = useState(''); const navigate = useNavigate(); const { user } = useAuth();
  return <header className="topbar"><button className="icon-btn mobile-only" aria-label="Open navigation" onClick={open}><Menu size={22}/></button><form onSubmit={e => { e.preventDefault(); navigate(`/history?q=${encodeURIComponent(search)}`); }}><SearchBar value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a debate, revisit an idea…"/></form><div className="actions"><Theme/><Dropdown label={<span className="icon-btn"><Bell size={19}/><span className="sr-only">Notifications</span></span>}><strong>You're all caught up.</strong><p>Notifications aren't connected yet. Upload status appears in Research Mode.</p></Dropdown><Link className="avatar" aria-label="Your profile" to="/settings">{user?.name?.[0] || 'G'}</Link></div></header>;
}
export default function AppShell() {
  const [open, setOpen] = useState(false); const location = useLocation();
  return <div className="app-shell"><a href="#main-content" className="skip-link">Skip to content</a><aside className="sidebar desktop-sidebar"><AppSidebar/></aside>{open && <MobileNavigation close={() => setOpen(false)}/>}<div className="app-main"><TopNavbar open={() => setOpen(true)}/><main id="main-content" className="page-content" key={location.pathname}><Outlet/></main><footer className="app-footer"><span>DebateGPT · A place for better questions.</span><Link to="/feedback">Share feedback ↗</Link></footer></div></div>;
}
function MobileNavigation({ close }) {
  const ref = useRef(null); useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="sidebar mobile-dialog" aria-label="Navigation" onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}><AppSidebar close={close}/></dialog>;
}
