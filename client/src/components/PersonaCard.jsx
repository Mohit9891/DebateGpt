import { Check, ArrowUpRight } from 'lucide-react';
import { EXPERTISE } from '../constants/personaDesign';
import PersonaAvatar from './PersonaAvatar';
export default function PersonaCard({ persona, selected, onSelect, compact }) {
  return <button type="button" className={`persona-card ${persona.id} ${selected ? 'is-selected' : ''} ${compact ? 'compact' : ''}`} aria-pressed={!!selected} onClick={() => onSelect(persona.id)}><div className="section-heading"><PersonaAvatar persona={persona} compact/>{selected ? <Check size={18}/> : <ArrowUpRight size={18}/>}</div><h3>The {persona.name}</h3><p>{persona.description}</p>{!compact && <span className="badge">{EXPERTISE[persona.id] || 'Custom'} · AI</span>}</button>;
}
