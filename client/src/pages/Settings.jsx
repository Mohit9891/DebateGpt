import Theme from '../components/Theme';
import { AvatarControls } from '../components/PersonaAvatar';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useDebate } from '../context/DebateContext';
import { useState } from 'react';
import { analyticsApi, authApi } from '../api/client';
import { useRemote } from '../hooks/useRemote';
import { ErrorNotice, PageHeader, StatCard } from '../components/ui';
import DeleteAccount from '../components/DeleteAccount';

export default function Settings() {
  const [params, setParams] = useSearchParams(); const tab = params.get('tab') || 'profile';
  const { user, logout } = useAuth(); const { data, update, notify } = useWorkspace();
  const { voiceMode, setVoiceMode } = useDebate(); const stats = useRemote(analyticsApi.get, !!user);
  const [saving, setSaving] = useState(false);
  async function save(voice, motion) {
    setSaving(true);
    try {
      update('reducedMotion', motion);
      setVoiceMode(voice);
      if (user) await authApi.preferences({ voiceMode: voice, reducedMotion: motion });
      notify(user ? 'Preferences saved to your account.' : 'Preferences updated.');
    } catch (error) {
      update('reducedMotion', data.reducedMotion);
      setVoiceMode(voiceMode);
      notify(error.message);
    }
    finally { setSaving(false); }
  }
  const [exporting, setExporting] = useState(false);
  async function download() {
    setExporting(true);
    try {
      const data = await authApi.exportData();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      link.download = 'debategpt-export.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (error) { notify(error.message); }
    finally { setExporting(false); }
  }
  return <><PageHeader title="Account settings" subtitle="Manage your profile, reading preferences and data."/>
    <div className="tabs">{['profile', 'subscription', 'preferences', 'notifications', 'usage', 'billing'].map(t => <button key={t} aria-pressed={tab === t} className={tab === t ? 'active capitalize' : 'capitalize'} onClick={() => setParams({ tab: t })}>{t}</button>)}</div>
    <section className="card settings-card">
      {tab === 'profile' && <>
        <div className="profile-heading">
          <span className="avatar large" aria-hidden="true">{user?.name?.[0] || 'G'}</span>
          <div><h2>{user?.name || 'Guest explorer'}</h2>
            <p>{user ? 'Connected with Google' : 'Sign in to sync debates and research across devices.'}</p>
          </div>
        </div>
        {user ? <>
          <label>Account email<input readOnly value={user.email}/></label>
          <p>Google manages your name and email.</p>
          <Link className="profile-library" to="/library">
            <strong>Open your library</strong>
            <span>{data.documents.length} documents / {data.bookmarks.length} bookmarks / {data.evidence.length} saved passages</span>
          </Link>
          <h3>Your data</h3>
          <p>Download a JSON file with your profile, transcripts, extracted passages, saved references and feedback.</p>
          <div className="actions">
            <button className="btn" onClick={download} disabled={exporting}>{exporting ? 'Preparing download...' : 'Download my data'}</button>
            <button className="btn secondary" onClick={logout}>Sign out securely</button>
          </div>
        </> : <Link className="btn" to="/login">Sign in with Google</Link>}
      </>}
      {tab === 'preferences' && <><h2>A space that works for you.</h2><div className="preference-row"><div><strong>Spoken AI replies</strong><p>Read new replies aloud in the Debate Arena.</p></div><input type="checkbox" aria-label="Spoken replies" checked={voiceMode} disabled={saving} onChange={e => save(e.target.checked, data.reducedMotion)}/></div><div className="preference-row"><div><strong>Reduce motion</strong><p>Use quieter transitions in this browser.</p></div><input type="checkbox" aria-label="Reduce motion" checked={!!data.reducedMotion} disabled={saving} onChange={e => save(voiceMode, e.target.checked)}/></div><div className="preference-row"><div><strong>Appearance</strong><p>Saved on this device.</p></div><Theme settings/></div></>}
      {tab === 'preferences' && <AvatarControls/>}
      {tab === 'notifications' && <><h2>A quieter kind of product.</h2><p>Upload and error notifications appear in the app. Email and push notification services are not connected yet.</p></>}
      {tab === 'subscription' && <><h2>Keep your curiosity open.</h2><p>Paid billing and entitlements have not been integrated.</p><Link className="btn" to="/pricing">Explore proposed plans</Link></>}
      {tab === 'billing' && <><h2>No billing records to show.</h2><p>Payments and invoices will appear when a billing provider is connected. The application does not currently collect payment details.</p><Link className="text-link" to="/pricing">See the pricing preview ↗</Link></>}
      {tab === 'usage' && <><h2>Your conversations, in numbers.</h2><ErrorNotice message={stats.error} retry={stats.retry}/>{user ? <div className="stats-grid"><StatCard label="Debates" value={stats.data?.debates}/><StatCard label="Messages" value={stats.data?.messages}/><StatCard label="Completed" value={stats.data?.ended}/></div> : <Link className="btn" to="/login">Sign in to view usage</Link>} {user && <Link className="text-link" to="/analytics">View activity by opponent</Link>}</>}
    </section>{tab === 'profile' && <DeleteAccount/>}
  </>;
}
