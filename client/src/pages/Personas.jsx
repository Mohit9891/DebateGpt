import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PERSONALITIES, customOpponents } from '../constants/personalities';
import PersonaCard from '../components/PersonaCard';
import { ErrorNotice, Modal, PageHeader } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAuth } from '../context/AuthContext';
import { personaApi } from '../api/client';

export default function Personas() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data, refresh, error, loading } = useWorkspace();
  const [dialog, setDialog] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const choose = id => navigate('/setup?persona=' + id);
  function open(action, profile = {}) {
    setProblem('');
    setDialog({ action, profile });
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      if (dialog.action === 'Delete') await personaApi.remove(dialog.profile._id);
      else await personaApi.save(fields, dialog.profile._id);
      await refresh();
      setDialog(null);
    } catch (e) { setProblem(e.message); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeader eyebrow="AI PERSONAS" title="Choose your opponent" subtitle="Pick a perspective or design a practice partner.">
      {user ? <button className="btn" onClick={() => open('Create')}>Create persona</button> :
        <Link className="btn" to="/login?next=/personas">Sign in to create a persona</Link>}
    </PageHeader>
    <ErrorNotice message={error} retry={refresh}/>
    {user && <section className="my-personas"><h2>My personas</h2>
      {!loading && !data.personas?.length && <p>Choose a field, tone and debating style. Your personas are private to your account.</p>}
      <div className="persona-grid">{customOpponents(data.personas).map(p => <div key={p.id}>
        <PersonaCard persona={p} onSelect={choose}/>
        <div className="actions"><button className="text-btn" onClick={() => open('Edit', p)}>Edit</button>
          <button className="text-btn" onClick={() => open('Delete', p)}>Delete</button></div>
      </div>)}</div>
    </section>}
    <h2>Built-in opponents</h2>
    <div className="persona-grid">{PERSONALITIES.map(p => <PersonaCard key={p.id} persona={p} onSelect={choose}/>)}</div>
    {dialog && <Modal title={dialog.action + ' persona'} onClose={() => { if (!busy) setDialog(null); }}>
      <form className="form-card" onSubmit={submit}>
        {dialog.action === 'Delete' ? <p>Remove {dialog.profile.name} from your saved opponents? Existing debates keep their original opponent.</p> : <>
          <label>Persona name<input name="name" required minLength={2} maxLength={48} defaultValue={dialog.profile.name} placeholder="Urban planner"/></label>
          <label>Area of expertise<input name="expertise" required minLength={3} maxLength={120} defaultValue={dialog.profile.expertise} placeholder="Public transport and housing policy"/></label>
          <label>Tone<select aria-label="Tone" name="tone" defaultValue={dialog.profile.tone}>
            {['Supportive', 'Direct', 'Skeptical', 'Curious'].map(v => <option key={v}>{v}</option>)}
          </select></label>
          <label>Debating style<select aria-label="Debating style" name="style" defaultValue={dialog.profile.style}>
            {['Evidence first', 'First principles', 'Real-world examples', 'Ethical trade-offs'].map(v => <option key={v}>{v}</option>)}
          </select></label>
          <small>Changes apply to future debates. Your chosen debate mode controls the format.</small>
        </>}
        <ErrorNotice message={problem}/>
        <button className="btn" disabled={busy}>{busy ? 'Saving...' : dialog.action === 'Delete' ? 'Confirm deletion' : 'Save persona'}</button>
      </form>
    </Modal>}
  </>;
}
