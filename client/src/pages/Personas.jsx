import { useNavigate } from 'react-router-dom';
import { PERSONALITIES } from '../constants/personalities';
import PersonaCard from '../components/PersonaCard';
import { PageHeader } from '../components/ui';
export default function Personas() {
  const navigate = useNavigate();
  return <><PageHeader eyebrow="SIX MINDS. COUNTLESS PERSPECTIVES." title="Choose Your AI Persona" subtitle="Different perspectives. Deeper insights. Meet your next intellectual sparring partner."/><div className="persona-grid">{PERSONALITIES.map(p => <PersonaCard key={p.id} persona={p} onSelect={id => navigate(`/setup?persona=${id}`)}/>)}</div><div className="editorial-note"><span>↳</span><p>The best conversations don't always end in agreement.<br/><strong>Pick a perspective that challenges yours.</strong></p></div></>;
}
