import { useState } from 'react';
import { Star } from 'lucide-react';
import { feedbackApi } from '../api/client';
import { useDebate } from '../context/DebateContext';
import { EmptyState, ErrorNotice, PageHeader } from '../components/ui';
export default function Feedback() {
  const { debateConfig } = useDebate(); const [rating, setRating] = useState(0); const [comment, setComment] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [done, setDone] = useState(false);
  async function submit(e) { e.preventDefault(); if (!rating) { setError('Choose a rating before submitting.'); return; } setBusy(true); setError(''); try { const response = await feedbackApi.submit({ debateId: debateConfig.debateId || undefined, rating, comment }); if (response.saved === false) throw new Error('The server received your feedback but could not save it. Please try again when persistence is available.'); setDone(true); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  if (done) return <EmptyState title="Good feedback makes better conversations." description="Your feedback has been saved. Thank you for helping shape DebateGPT." action="Back to your workspace" to="/dashboard"/>;
  return <><PageHeader title="Help us think bigger." subtitle="Tell us what worked, what didn’t, and what you’d like to explore next."/><form className="card form-card feedback-form" onSubmit={submit}><h2>How was your experience?</h2><div className="rating-stars">{[1, 2, 3, 4, 5].map(n => <button type="button" key={n} aria-label={`Rate ${n} stars`} aria-pressed={rating === n} onClick={() => setRating(n)}><Star size={32} fill={n <= rating ? 'currentColor' : 'none'}/></button>)}</div><label htmlFor="feedback">Your thoughts</label><textarea id="feedback" value={comment} maxLength={1000} rows={6} onChange={e => setComment(e.target.value)} placeholder="A little honest feedback goes a long way…"/><small>{comment.length}/1,000 characters</small><ErrorNotice message={error}/><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Send feedback'}</button></form></>;
}
