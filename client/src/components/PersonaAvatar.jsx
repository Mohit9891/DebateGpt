import { useWorkspace } from '../context/WorkspaceContext';
import './PersonaAvatar.css';

// Original SVG portraits, drawn for DebateGPT. No external images or likenesses.
const portraits = {
  lawyer: ['#a96948', '#282335', '#6351a0', 'short', true],
  doctor: ['#edbd98', '#51392e', '#258078', 'bun', false],
  scientist: ['#754b37', '#22232c', '#496eaa', 'curl', true],
  philosopher: ['#d9a17c', '#dad1be', '#8c624b', 'long', false],
  economist: ['#b8805c', '#362b29', '#487c63', 'side', true],
  journalist: ['#efc3a5', '#743f32', '#b0536a', 'bob', false],
};
const labels = { idle: 'Ready to debate', listening: 'Listening to you', thinking: 'Thinking through your argument', speaking: 'Speaking' };

export default function PersonaAvatar({ persona, state = 'idle', mouthOpen = false, compact = false }) {
  const { data } = useWorkspace();
  const [skin, hair, accent, style, glasses] = portraits[persona.id] || portraits.philosopher;
  if (!data.avatarsEnabled) return <span className="persona-avatar-fallback" aria-label={`${persona.name}, AI persona`}>AI</span>;
  return <div className={`persona-portrait ${compact ? 'compact' : ''}`} data-state={state}
    data-reduced={!!data.reducedMotion} data-mouth={mouthOpen} style={{ '--portrait-accent': accent }}>
    <svg viewBox="0 0 240 240" role="img" aria-label={`${persona.name}, illustrated AI persona${compact ? '' : `. ${labels[state]}`}`}>
      <circle cx="120" cy="120" r="116" fill="currentColor" opacity=".09"/>
      <circle className="portrait-ring" cx="120" cy="120" r="110" fill="none" stroke="currentColor" strokeWidth="2" opacity=".3"/>
      <path d="M32 228q8-67 88-67t88 67" fill={accent}/>
      <path d="M95 167l25 32 25-32" fill="#fff" opacity=".88"/>
      <g className="portrait-head">
        {(style === 'long' || style === 'bob') && <path d="M65 108q-10-76 55-76t55 76l9 69H56z" fill={hair}/>}
        {style === 'bun' && <circle cx="155" cy="44" r="25" fill={hair}/>}
        <path d="M104 148h32v26q-16 17-32 0" fill={skin}/>
        <ellipse cx="70" cy="111" rx="10" ry="16" fill={skin}/><ellipse cx="170" cy="111" rx="10" ry="16" fill={skin}/>
        <path d="M70 88q0-49 50-49t50 49v37q-4 43-50 44-46-1-50-44z" fill={skin}/>
        <path d={style === 'side' || style === 'bob'
          ? 'M67 99q-9-64 53-64 61 0 53 65-25-6-38-39-21 30-68 38'
          : style === 'curl' ? 'M68 93q-20-16-3-29-7-24 17-24 9-25 32-12 20-17 34 3 29-3 27 23 20 19-2 42l-9-24q-47 12-85-1z'
          : 'M68 95q-9-61 52-61t52 61l-13-26q-40 15-78 0z'} fill={hair}/>
        <g stroke={hair} strokeWidth="3" fill="none" strokeLinecap="round">
          <path d="M85 96q10-5 19-1M136 95q10-4 19 1"/>
        </g>
        <g className="portrait-eyes" fill="#28232c">
          <ellipse cx="96" cy="108" rx="4" ry="5"/><ellipse cx="144" cy="108" rx="4" ry="5"/>
        </g>
        {glasses && <g fill="none" stroke="#39333e" strokeWidth="2.5"><rect x="79" y="99" width="33" height="22" rx="8"/><rect x="128" y="99" width="33" height="22" rx="8"/><path d="M112 106h16M70 103h9m82 0h9"/></g>}
        <path d="M119 110l-4 16h9" fill="none" stroke="#000" strokeOpacity=".2" strokeWidth="2" strokeLinecap="round"/>
        <ellipse className="portrait-mouth" cx="120" cy="142" rx="12" ry="5" fill="#63353a"/>
        <path d="M110 139h20" stroke="#fff" strokeOpacity=".8" strokeWidth="2"/>
        {style === 'long' && <path d="M85 140q9 28 35 29t35-29q-4 42-35 42t-35-42" fill={hair}/>}
      </g>
    </svg>
    {!compact && <span className="portrait-ai-label">AI PERSONA</span>}
  </div>;
}

export function AvatarControls() {
  const { data, update } = useWorkspace();
  return <div className="avatar-controls"><label><input type="checkbox" checked={data.avatarsEnabled}
    onChange={e => update('avatarsEnabled', e.target.checked)}/> Show AI avatar</label><small>Saved in this browser · motion follows your accessibility preferences.</small></div>;
}
