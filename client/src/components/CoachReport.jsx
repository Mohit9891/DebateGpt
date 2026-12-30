import { useState } from 'react';
import { Link } from 'react-router-dom';
import { debatesApi } from '../api/client';
import { ErrorNotice } from './ui';

const dimensions = ['clarity', 'reasoning', 'evidence'];

function Feedback({ title, note, points }) {
  return <section className="coach-note">
    <h3>{title} {note.score && <span>{note.score}/5</span>}</h3>
    <details>
      <summary>Your argument {note.turn}</summary>
      <blockquote>{points[note.turn - 1]?.content}</blockquote>
    </details>
    <p>{note.explanation}</p>
    {note.example && <blockquote><strong>Try saying</strong><p>{note.example}</p></blockquote>}
  </section>;
}

export default function CoachReport({ data }) {
  const [report, setReport] = useState(data.coaching);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function generate() {
    setBusy(true);
    setError('');
    try { setReport(await debatesApi.coach(data.debateId)); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function download() {
    const lines = [data.topic, 'AI coaching estimate ' + report.score + '/100',
      'Arguments reviewed: ' + report.reviewed.join(', ')];
    for (const key of [...dimensions, 'strength', 'concern', 'revision']) {
      const item = report[key];
      if (!item) continue;
      lines.push('', (item.type || key) + (item.score ? ' ' + item.score + '/5' : ''),
        'Argument ' + item.turn + ': ' + data.userPoints[item.turn - 1].content, item.explanation);
      if (item.example) lines.push(item.example);
    }
    lines.push('', 'Next exercise', report.nextExercise);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
    link.download = 'debategpt-coaching.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  if (data.status !== 'ended') return <p>Finish this debate to request coaching.</p>;
  if (!data.canCoach) return <p>Coaching is available for debates saved to your account.</p>;
  return <section className="card coach">
    <span className="eyebrow">AI DEBATE COACH</span>
    {!report ? <>
      <h2>What could make your argument stronger?</h2>
      <p>Get feedback on clarity, reasoning and evidence, plus a suggested rewrite. Generating a report sends the opening and up to seven later turns to the AI provider. The report is saved with this debate.</p>
      <ErrorNotice message={error}/>
      <button className="btn" disabled={busy} onClick={generate}>{busy ? 'Reviewing your arguments...' : 'Generate coaching report'}</button>
    </> : <>
      <div className="section-heading"><h2>Argument strength</h2><strong className="coach-score">{report.score}/100</strong></div>
      <p>AI estimate based on three equally weighted ratings. Sources are not independently verified.</p>
      <p>Arguments reviewed: {report.reviewed.join(', ')} of {data.yourArguments}.</p>
      <div className="coach-grid">{dimensions.map(key =>
        <Feedback key={key} title={key[0].toUpperCase() + key.slice(1)} note={report[key]} points={data.userPoints}/>)}</div>
      <Feedback title="What worked" note={report.strength} points={data.userPoints}/>
      {report.concern && <Feedback title={report.concern.type} note={report.concern} points={data.userPoints}/>}
      <Feedback title="One argument to revise" note={report.revision} points={data.userPoints}/>
      <h3>Next exercise</h3><p>{report.nextExercise}</p>
      <div className="actions">
        <Link className="btn" to={'/setup?topic=' + encodeURIComponent(data.topic) + '&stance=' + data.stance}>Practice this topic</Link>
        <button className="btn secondary" onClick={download}>Download report</button>
        <Link className="text-link" to="/analytics">Track progress</Link>
      </div>
    </>}
  </section>;
}
