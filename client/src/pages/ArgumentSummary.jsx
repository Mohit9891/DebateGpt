import CoachReport from '../components/CoachReport';
import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { debatesApi } from '../api/client';
import { useDebate } from '../context/DebateContext';
import { useRemote } from '../hooks/useRemote';
import { EmptyState, ErrorNotice, LoadingSkeleton, PageHeader, StatCard } from '../components/ui';
export default function ArgumentSummary() {
  const params = useParams(); const { debateConfig } = useDebate(); const id = params.id || debateConfig.debateId;
  const loader = useCallback(() => debatesApi.summary(id), [id]); const remote = useRemote(loader, !!id); const data = remote.data;
  function download() { const text = `DebateGPT — ${data.topic}\n\nYour arguments\n${data.userPoints.map(p => p.content).join('\n\n')}\n\nAI responses\n${data.aiPoints.map(p => p.content).join('\n\n')}`; const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = 'debategpt-summary.txt'; a.click(); URL.revokeObjectURL(url); }
  if (!id) return <EmptyState title="No saved debate to summarize." description="Start a debate with database persistence to revisit its arguments." action="Start a debate"/>;
  if (remote.loading) return <LoadingSkeleton/>;
  if (remote.error) return <ErrorNotice message={remote.error} retry={remote.retry}/>;
  if (!data) return null;
  return <><PageHeader eyebrow="A MOMENT TO REFLECT" title={data.topic} subtitle="Every good discussion leaves you with something to think about."><button className="btn secondary" onClick={download}><Download size={17}/> Export summary</button></PageHeader><div className="stats-grid"><StatCard label="Your arguments" value={data.yourArguments}/><StatCard label="AI responses" value={data.aiResponses}/><StatCard label="Estimated reading time" value={`${data.estReadTimeMin} min`}/></div><CoachReport key={data.debateId} data={data}/><div className="summary-grid">{[['Your perspective', data.userPoints], ['The opposing perspective', data.aiPoints]].map(([title, points]) => <section className="card" key={title}><h2>{title}</h2>{points.map((p, i) => <article className="summary-point" key={i}><span className="eyebrow">ARGUMENT {String(i + 1).padStart(2, '0')}</span><p>{p.content}</p></article>)}</section>)}</div><div className="actions summary-actions"><Link className="btn" to="/setup">Explore another idea ↗</Link><Link className="btn secondary" to={`/chat/${id}`}>View transcript & evidence</Link><Link className="text-link" to="/feedback">How was your debate?</Link></div><p className="footnote">Use the transcript to check each coaching suggestion against the original debate.</p></>;
}
