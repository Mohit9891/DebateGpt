import { useEffect, useState } from 'react';

export default function TimerBar({ duration, onTimeUp, label = "Practice time remaining" }) {
  const [remaining, setRemaining] = useState(duration);
  useEffect(() => {
    const deadline = performance.now() + duration * 1000;
    const interval = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) {
        clearInterval(interval);
        onTimeUp();
      }
    }, 200);
    return () => clearInterval(interval);
  }, [duration, onTimeUp]);

  return <div className="timer-bar-wrap" role="timer" aria-label={label}>
    <progress value={remaining} max={duration}/>
    <span className="timer-bar-text">{remaining}s</span>
  </div>;
}
