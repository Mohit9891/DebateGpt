import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const starters = [
  ['Schools should start later in the morning', 'scientist'],
  ['Cities should make public transport free', 'economist'],
  ['AI-generated art should win awards', 'philosopher'],
];

export default function FirstDebate() {
  const [choice, setChoice] = useState(0);
  const [topic, persona] = starters[choice];
  const setup = stance => '/setup?' + new URLSearchParams({ topic, persona, stance });
  return <section className="card first-debate">
    <span className="eyebrow">YOUR FIRST DEBATE</span>
    <h2>Pick a topic. Take a side.</h2>
    <fieldset>
      <legend className="sr-only">Choose a debate topic</legend>
      {starters.map(([label], i) => <label key={label}>
        <input type="radio" name="starter" checked={choice === i} onChange={() => setChoice(i)}/>
        {label}
      </label>)}
    </fieldset>
    <p aria-live="polite">A {persona} will argue the other side. You can change the topic or opponent before you begin.</p>
    <div className="actions">
      <Link className="btn" to={setup('for')}>Argue for <ArrowRight size={16}/></Link>
      <Link className="btn secondary" to={setup('against')}>Argue against</Link>
    </div>
  </section>;
}
