import { useState } from 'react';
import { AddSheet } from '../AddSheet';
import { VoiceSheet } from '../voice/VoiceSheet';
import { VoiceTrayView } from '../voice/VoiceTray';
import type { VoiceNote } from '../voice/core';
import type { Take } from '../voice/recorder';

const T = '2026-11-02T03:00:00.000Z';
const note = (id: string, more: Partial<VoiceNote>): VoiceNote => ({ id, ts: T, status: 'new', open: true, seconds: 12, mime: 'audio/webm', parts: 1, kind: 'card', cardId: id, entryId: '1', ...more });
const NOTES = [
  note('a', { local: true, seconds: 41 }), note('b', { status: 'working', seconds: 8 }),
  note('c', { status: 'done', text: 'Call the dentist on Friday at 3:30 for 45 minutes.' }),
  note('d', { status: 'error', error: 'No speech was heard. Listen to it, or record it again.', seconds: 3 }),
];
const nothing = () => {};

/** Voice notes with made-up notes: `voice` the add sheet with the microphone, `voice-now` straight to recording, `voice-tray` the notes. */
export function VoicePreview({ which }: { which: string }) {
  const [sent, setSent] = useState('');
  const got = (t: Take) => { ((window as unknown as { __takes?: unknown[] }).__takes ??= []).push({ ms: t.ms, size: t.blob.size, mime: t.mime }); setSent(`Sent ${Math.round(t.ms / 1000)} s`); };
  const late = which === 'voice-tray-late';
  return (
    <>
      {which.startsWith('voice-tray') ? <VoiceTrayView notes={late ? [note('e', { kind: 'reply' }), note('f', { kind: 'reply', status: 'done', text: '明日の午後3時に行きます' })] : NOTES} kept={late ? [{ blob: new Blob(['x']), ms: 65_000, mime: 'audio/webm', at: Date.parse(T) - 11 * 3600_000 }, { blob: new Blob(['x']), ms: 2_000, mime: 'audio/webm', at: Date.parse(T) }] : []} now={Date.parse(T) + 60_000} online={false}
        onEdit={nothing} onRetry={nothing} onDelete={nothing} onClose={nothing} onListen={nothing} onSendKept={nothing} onDropKept={nothing} /> : null}
      <main className="screen"><h1>Today</h1><p className="notice">{sent || 'Behind the sheet'}</p></main>
      {which === 'voice' && !sent ? <AddSheet onAdd={nothing} onClose={nothing} onVoice={got} /> : null}
      {which === 'voice-now' && !sent ? <VoiceSheet label="Voice note" onSend={got} onClose={nothing} /> : null}
    </>
  );
}
