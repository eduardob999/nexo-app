import './live.css';

/** The answer as it is being written. Plain text (half a link is no link), and in no live region, so it is not read out each second. */
export function Writing({ text, stopped = false }: { text: string; stopped?: boolean }) {
  return (
    <li className="bubble-wrap nexo">
      <span className="who">NEXO · {stopped ? 'not finished' : 'writing'}</span>
      <div className="bubble partial">{text}</div>
    </li>
  );
}

/** Why no answer is coming. The device's own connection is named first: without it nothing here says anything about the PC. */
export const offText = (kind: 'unreached' | 'stopped', online = typeof navigator === 'undefined' || navigator.onLine !== false): string =>
  !online ? 'No connection. The answer comes once there is one.'
    : kind === 'unreached' ? 'Nexo has not picked this up yet. The PC may be off; it is answered here once it is on.'
      : 'No sign from Nexo for 3 minutes. The PC may be off.';
