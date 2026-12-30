import { Link } from 'react-router-dom';
import { CheckCircle, MessageSquare, Swords } from 'lucide-react';
import { analyticsApi } from '../api/client';
import { useRemote } from '../hooks/useRemote';
import { EmptyState, ErrorNotice, LoadingSkeleton, PageHeader, StatCard } from '../components/ui';
import { PERSONALITIES } from '../constants/personalities';

export default function Analytics() {
  const { data, loading, error, retry } = useRemote(analyticsApi.get);
  if (error) return <ErrorNotice message={error} retry={retry}/>;
  if (loading || !data) return <LoadingSkeleton count={3}/>;
  if (!data.debates) return <EmptyState title="Your first debate starts here"
    description="Complete a turn to start tracking your activity." action="Choose a topic" to="/dashboard"/>;

  const next = PERSONALITIES.find(p => !data.byPersonality.some(row => row._id === p.id));
  const completion = Math.round(100 * data.ended / data.debates);
  return <>
    <PageHeader eyebrow="ALL TIME" title="Your debate activity" subtitle="Explore the perspectives you have practiced against.">
      <Link className="btn secondary" to="/history">View history</Link>
    </PageHeader>
    <div className="stats-grid">
      <StatCard icon={Swords} label="Debates" value={data.debates} detail="All saved conversations"/>
      <StatCard icon={MessageSquare} label="Messages" value={data.messages} detail="Both sides combined"/>
      <StatCard icon={CheckCircle} label="Completed" value={data.ended} detail={completion + '% of debates'}/>
    </div>
    <div className="dashboard-grid activity-grid">
      <section className="card">
        <h2>Debates by opponent</h2>
        <p>Choose a persona to start a new debate.</p>
        {data.byPersonality.map(row => {
          const persona = PERSONALITIES.find(p => p.id === row._id);
          const share = row.count / data.debates * 100;
          return <div className="activity-row" key={row._id}>
            <div className="section-heading">
              {persona ? <Link className="text-link" to={'/setup?persona=' + persona.id}>{persona.name}</Link> : <span>{row.name || 'Other'}</span>}
              <strong>{row.count} ({Math.round(share)}%)</strong>
            </div>
            <div className="activity-track" aria-hidden="true"><div style={{width: share + '%'}}/></div>
          </div>;
        })}
      </section>
      <aside className="stack">
        {next && <section className="card">
          <span className="eyebrow">NEW PERSPECTIVE</span>
          <h3>Try the {next.name}</h3>
          <p>{next.description}.</p>
          <Link className="btn" to={'/setup?persona=' + next.id}>Choose a topic</Link>
        </section>}
        {data.coaching?.length > 0 && <section className="card">
          <h3>Coaching progress</h3><p>Latest reports, newest first. Scores are AI estimates.</p>
          {data.coaching.map(row => <Link key={row.id} className="activity-link" to={'/summary/' + row.id}>
            <strong>{row.score}/100</strong> {row.topic}<small>{new Date(row.date).toLocaleDateString()}</small>
          </Link>)}
        </section>}
        <section className="card">
          <h3>Recent debates</h3>
          {data.recent.map(d => <Link key={d.id} className="activity-link" to={'/chat/' + d.id}>
            {d.topic}<small>{d.status === 'ended' ? 'Completed' : 'In progress'}</small>
          </Link>)}
        </section>
      </aside>
    </div>
  </>;
}
