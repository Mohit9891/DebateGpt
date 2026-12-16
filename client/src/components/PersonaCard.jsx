import { Lightbulb, Check, ArrowUpRight } from 'lucide-react';
import { PERSONA_ICONS, EXPERTISE } from '../constants/personaDesign';
export default function PersonaCard({ persona, selected, onSelect, compact }) {
  const Icon = PERSONA_ICONS[persona.id] || Lightbulb;
  return <button type="button" className={`persona-card ${persona.id} ${selected ? 'is-selected' : ''} ${compact ? 'compact' : ''}`} aria-pressed={!!selected} onClick={() => onSelect(persona.id)}><div className="section-heading"><span className={`persona-mark ${persona.id}`}><Icon size={compact ? 22 : 31} strokeWidth={1.5}/></span>{selected ? <Check size={18}/> : <ArrowUpRight size={18}/>}</div><h3>The {persona.name}</h3><p>{persona.description}</p>{!compact && <span className="badge">{EXPERTISE[persona.id]}</span>}</button>;
}
