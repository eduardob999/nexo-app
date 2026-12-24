import { useEffect, useRef } from 'react';
import { Sheet } from '../ui/Sheet';
import { MicButton } from './MicButton';
import type { Take } from './recorder';
import { takeOut, useVoice } from './useVoice';
import { VoiceBox } from './VoiceBox';

/** A voice note from anywhere else: it is already recording when it opens. */
export function VoiceSheet({ label, onSend, onClose }: { label: string; onSend: (t: Take) => void; onClose: () => void }) {
  const { rec, state } = useVoice();
  const sent = useRef(false);
  useEffect(() => { void rec.start(); }, [rec]);
  const send = () => { void takeOut(rec).then((t) => { if (t && !sent.current) { sent.current = true; onSend(t); onClose(); } }); };
  return (
    <Sheet label={label} onClose={onClose}>
      <div className="sheet qa-sheet">
        <b className="sheet-title">{label}</b>
        {state.at === 'idle' ? <p className="vx-say">Nothing was recorded.</p> : <VoiceBox rec={rec} state={state} held={false} letGo={false} onDone={onClose} leave="Close" />}
        {state.at === 'problem' ? null : <div className="sheet-foot vx-foot"><MicButton rec={rec} state={state} onSend={send} onHold={() => {}} /></div>}
      </div>
    </Sheet>
  );
}
