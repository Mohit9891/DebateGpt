import { useCallback, useState } from 'react';
import TimerBar from './TimerBar';

export default function PracticeClock({ duration, disabled }) {
  const [state, setState] = useState('ready');
  const finish = useCallback(() => setState('expired'), []);
  if (!duration) return null;
  return <div className="practice-clock">
    {state === 'running' ? <TimerBar duration={duration} onTimeUp={finish}/> :
      <span role="status">{state === 'expired' ? 'Time is up. Review your draft before sending.' : 'Optional practice timer'}</span>}
    <button className="text-btn" type="button" disabled={disabled}
      onClick={() => setState(state === 'running' ? 'ready' : 'running')}>
      {state === 'running' ? 'Reset timer' : 'Start ' + duration + 's timer'}
    </button>
  </div>;
}
