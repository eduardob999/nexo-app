import { useState } from 'react';
import type { FlowApi } from '../modules/fude/Flow';
import type { FudeDoc } from '../modules/fude/documents';
import { Homework } from '../modules/fude/Screen';
import { versionId, type Version } from '../modules/fude/versions';

const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const v = (kind: Version['kind'], text: string, h: number): Version => ({ id: versionId(kind, text), kind, text, at: ago(h) });
const NOW_TEXT = 'The lecture explained how glass is made strong. A sheet is heated evenly and its surface is cooled with air. The surface hardens first, so the inside pulls on it as it shrinks. I would like to see this measured on thin sheets.';
const OLD: Version[] = [
  v('text', NOW_TEXT.replace(' I would like to see this measured on thin sheets.', ''), 0.2),
  v('text', 'The lecture explained how glass is made strong. A sheet is heated and then cooled quickly. The surface hardens first and is left under pressure, which is why it resists a scratch better than untreated glass.', 1),
  v('ja', '講義では、ガラスを強くする方法が説明された。板を均一に加熱し、表面を空気で冷やす。', 26),
  v('text', 'Glass is made strong by heating and cooling.', 27),
];

/** Earlier versions on a plain document, with invented text. */
export function VersionsPreview() {
  const [doc, setDoc] = useState({ id: 'fdv', title: 'Glass lecture report', profile: 'report-en', text: NOW_TEXT, translationDraft: '講義では、ガラスを強くする方法が説明された。', createdAt: ago(30), updatedAt: ago(0) } as FudeDoc);
  const [old, setOld] = useState(OLD);
  const api = { versions: { watch: (_d: FudeDoc, on: (x: Version[]) => void) => { on(old); return () => {}; }, use: (d: FudeDoc, x: Version) => { setOld([v('text', d.text, 0), ...old]); setDoc({ ...d, ...(x.kind === 'ja' ? { translationDraft: x.text } : { text: x.text }) }); } } } as unknown as FlowApi;
  return <Homework sets={[]} docs={[doc]} openId="fdv" flowApi={api} onCreate={() => {}} onAddItem={() => {}} onAnswer={() => {}} onCreateDoc={() => {}} onSaveDoc={(_d, text) => setDoc({ ...doc, text })} onReviewDoc={() => {}} />;
}
