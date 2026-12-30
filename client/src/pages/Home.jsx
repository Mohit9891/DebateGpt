import Theme from '../components/Theme';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BookOpen, Check, MessageSquare, Play, Users, Sparkles } from 'lucide-react';
import { Brand } from '../layouts/AppShell';
import ThinkerArt from '../components/ThinkerArt';
import { Modal } from '../components/ui';
const features = [[Users, 'More than one point of view', 'Six distinct AI personalities. Six different ways to challenge an idea.'], [BookOpen, 'Grounded in something real', 'Explore retrieved research and source passages alongside arguments.'], [Sparkles, 'Bring your own groundwork', 'Turn papers and notes into a richer debate with Research Mode.'], [MessageSquare, 'A conversation, not a contest', 'A thoughtful space for clear arguments and open-minded exploration.']];
export default function Home() {
  const [demo, setDemo] = useState(false);
  return <div className="landing"><a href="#start" className="skip-link">Skip to content</a><header className="landing-nav"><Brand/><nav aria-label="Website navigation"><a href="#how-it-works">How it works</a><Link to="/personas">AI Personas</Link><Link to="/pricing">Pricing</Link></nav><div className="actions"><Theme/><Link className="text-link" to="/login">Sign in</Link><Link className="btn" to="/dashboard">Your workspace <ArrowUpRight size={16}/></Link></div></header>
  <main id="start"><section className="landing-hero"><div><span className="eyebrow"><span className="tiny-star">✳</span> AI DEBATE PRACTICE</span><h1>Make your case.<br/><span>Test your ideas.</span></h1><p>Choose an AI opponent, defend your position and see where your argument needs stronger evidence.</p><div className="actions"><Link className="btn" to="/setup">Start a Debate <ArrowUpRight size={19}/></Link><button className="btn quiet" onClick={() => setDemo(true)}><Play size={17}/> Try a sample</button></div><div className="hero-fineprint"><Check size={15}/> No account needed to try. Just bring an open mind.</div></div><div className="hero-art"><span className="art-caption">A modern space for<br/>an age-old practice.</span><ThinkerArt/><span className="art-footer">EST. FOR THE ETERNALLY CURIOUS</span></div></section>
  <section className="feature-strip">{features.map(([Icon, title]) => <div key={title}><Icon size={21}/><span>{title}</span></div>)}</section>
  <section className="landing-section" id="how-it-works"><div className="section-heading"><div><span className="eyebrow">FROM A QUESTION TO A NEW PERSPECTIVE</span><h2>A better conversation.<br/>In three simple steps.</h2></div><p>No perfect arguments required.<br/>The interesting part is what comes next.</p></div><div className="how-grid">{[['01', 'Bring a big question.', 'Pick a topic you care about and tell us where you stand.'], ['02', 'Choose a different mind.', 'A scientist, a philosopher, a journalist — find the perspective you need.'], ['03', 'See where it takes you.', 'Exchange arguments, follow the evidence, and challenge your assumptions.']].map(([n, t, d]) => <article key={n}><span className="hand-number">{n}</span><h3>{t}</h3><p>{d}</p></article>)}</div></section>
  <section className="landing-section product-section" id="demo"><div><span className="eyebrow">THOUGHTFUL BY DESIGN</span><h2>Room for disagreement.<br/><em>Space for discovery.</em></h2><p>Follow the conversation, explore supporting evidence, and hear the other side. All without losing your train of thought.</p><Link className="btn secondary" to="/setup">Step into the arena <ArrowRight size={17}/></Link></div><div className="product-preview"><div className="preview-top"><span className="window-dots">● ● ●</span><span>DEBATE ARENA · ILLUSTRATIVE PREVIEW</span></div><h3>Should cities put people before cars?</h3><div className="preview-argument"><span>YOUR PERSPECTIVE</span><p>Walkable cities give us cleaner air and more space to connect.</p></div><div className="preview-argument violet"><span>THE ECONOMIST · OPPOSING VIEW</span><p>A compelling goal. But how should cities support workers who rely on cars when public transit is limited?</p></div><div className="preview-composer">A different perspective? Make your case…<span>↗</span></div></div></section>
  <section className="landing-section"><span className="eyebrow">BUILT FOR CURIOUS PEOPLE</span><h2>Not more noise.<br/>More ways to think.</h2><div className="feature-grid">{features.map(([Icon, title, desc]) => <article className="card" key={title}><span className="icon-tile"><Icon size={22}/></span><h3>{title}</h3><p>{desc}</p></article>)}</div></section>
  <section className="landing-callout"><span className="eyebrow">START WITH CURIOSITY, NOT A CREDIT CARD.</span><h2>Your next perspective<br/>is waiting.</h2><p>Start exploring for free. Proposed Pro plans from ₹299/month are coming later.</p><div className="actions"><Link className="btn" to="/setup">Start a Debate <ArrowUpRight size={18}/></Link><Link className="text-link" to="/pricing">Explore proposed plans ↗</Link></div></section>
  <section className="landing-section faq"><div><span className="eyebrow">A FEW GOOD QUESTIONS</span><h2>Before we<br/>begin.</h2></div><div>{[['Do I need an account?', 'You can start a debate as a guest. Sign in with Google to access account history, summaries, analytics, and document ingestion.'], ['Does the AI always use sources?', 'No. Relevant passages are retrieved when available. Evidence panels show retrieved context, not a guarantee that every claim is accurate.'], ['Can I use my own research?', 'Yes. Research Mode supports PDFs, TXT and Markdown. English OCR is available for up to 25 scanned pages per PDF. Uploads are private to your account, sync across devices, and can be permanently deleted from your Library.'], ['Can I speak instead of typing?', 'Yes, in browsers that support speech recognition. You can dictate an argument and enable spoken AI replies. Browser support and microphone permissions apply.'], ['Are paid plans available?', 'Not yet. Pricing is a proposal and checkout is not connected. No payment information is collected.']].map(([q, a]) => <details key={q}><summary>{q}<span>+</span></summary><p>{a}</p></details>)}</div></section></main>
  <footer className="landing-footer"><div><Brand/><p>Think. Argue. Explore.</p></div><span>Made for minds that don't stand still.</span><div className="actions"><Link to="/feedback">Feedback</Link><Link to="/settings">Your account</Link></div></footer>
  {demo && <Modal title="Should cities put people before cars?" onClose={() => setDemo(false)}>
    <SampleDebate/>
  </Modal>}</div>;
}

const samples = [
  ['economist', 'Economist', 'If the city removes parking, who pays for extra buses to keep shops accessible?'],
  ['scientist', 'Scientist', 'How would you measure whether cleaner air downtown offsets traffic on nearby streets?'],
  ['journalist', 'Journalist', 'What did night-shift workers say about getting home after the last bus?'],
];

function SampleDebate() {
  const [index, setIndex] = useState(0);
  const [id, name, reply] = samples[index];
  return <>
    <p className="eyebrow">SAMPLE EXCHANGE</p>
    <div className="preview-argument"><strong>Your argument</strong>
      <p>Walkable streets give us cleaner air and more public space.</p></div>
    <div className="chips" role="group" aria-label="Sample opponent">
      {samples.map(([key, label], i) => <button key={key} className="chip"
        aria-pressed={index === i} onClick={() => setIndex(i)}>{label}</button>)}
    </div>
    <div className="preview-argument violet" aria-live="polite"><strong>{name}</strong><p>{reply}</p></div>
    <Link className="btn" to={'/setup?topic=Should%20cities%20put%20people%20before%20cars%3F&persona=' + id}>
      Debate the {name} <ArrowRight size={17}/>
    </Link>
  </>;
}
