import { kept } from '../../kept';
import { useEffect, useMemo, useRef, useState } from 'react';
import { queueFiles } from '../../pending';
import { PendingUploads } from '../../PendingUploads';
import { flash } from '../../toast';
import type { ModuleProps } from '../types';
import { newDoc, type FudeDoc, type Note } from './documents';
import { newSet, type ChatMsg, type ExportRec, type HomeworkSet } from './model';
import { Homework } from './Screen';
import { listed, type DocIndex, type Visited } from './doclist';
import { currentStep, defaultHeader, isFlow } from './flow';
import type { FlowApi } from './Flow';
import { confirmProposal, createDocument, createSet, requestCheck, requestExport, requestReview, requestSelection, clearSelection, sendChat, watchChat, watchExports, saveContext, saveDocFacts, requestTranslation, clearTranslation, saveTranslationDraft, saveDocRequirements, requestAssignmentCheck, clearAssignmentCheck, requestAssignmentCheckJa, clearAssignmentCheckJa, requestSourcesCheck, clearSourcesCheck, requestTranslationCheck, clearTranslationCheck, saveDocText, replaceDocText, setDocMode, setDocBase, saveFlow, saveRewrite, saveCompose, sendTurn, sendFinal, markFixes, addPiece, patchPiece, requestGaps, clearGaps, requestEdits, clearEdits, requestCompare, clearCompare, leaveVersions, restoreVersion, watchVersions, requestContext, clearContextRequest, saveSubmission, reopenSubmission, watchMe, setNoteStatus, watchDocList, watchDocument, watchDocuments, watchNotes, dismissProposal, requestTranscription, saveAnswer, saveItems, watchHomework, watchThumbs } from './store';

export { fudeManifest } from './manifest';
export { openForCard, openForDraft } from './api';
export { FudeCardWidget } from './CardWidget';

/** A refused save must not look like a saved one. */
const say = (p: Promise<void>): Promise<void> => { p.catch((e: unknown) => { console.warn('[fude save]', e); flash('Not saved: the server refused that change', 'warn'); }); return p; };

/** The Fude module: homework sets today, whole-text documents next. It watches and saves by itself. */
export function FudeModule({ uid, openId, host }: ModuleProps) {
  const [sets, setSets] = useState<HomeworkSet[] | null>(null);
  const openDoc = openId?.startsWith('fd') ? openId : undefined;
  // The list comes from the PC's index. All documents are read only behind an open one (its header and past finals use them), or when there is no index.
  const [noIndex, setNoIndex] = useState(false);
  const [list, setList] = useState<{ index: DocIndex; changed: FudeDoc[] } | null>(null);
  const [all, setAll] = useState<FudeDoc[] | null>(null);
  const [one, setOne] = useState<FudeDoc | null>(null);
  const visited = useRef(new Map<string, Visited>());
  const whole = !!openDoc || noIndex;
  useEffect(() => (openId ? undefined : watchDocList(uid, (l) => { setList(l); setNoIndex(!l); })), [uid, openId]);
  useEffect(() => { if (!whole) { setAll(null); return undefined; } return watchDocuments(uid, setAll, (e) => console.warn('[fude docs]', e)); }, [uid, whole]);
  useEffect(() => { setOne(null); return openDoc ? watchDocument(uid, openDoc, setOne) : undefined; }, [uid, openDoc]);
  const current = one?.id === openDoc ? one : null;
  useEffect(() => { if (current) visited.current.set(current.id, { doc: current, at: Date.now() }); }, [current]);
  // The submit steps show the header, which may come from another report: they wait for all.
  const docs = all ?? (current && !(isFlow(current) && currentStep(current) >= 9) ? [current] : null);
  const rows = openId ? docs : all ?? (list ? listed(list.index, list.changed, [...visited.current.values()]) : null);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const openSet = openId?.startsWith('hw') ? openId : undefined;
  useEffect(() => {
    if (!openSet) { setChat([]); return undefined; }
    return watchChat(uid, openSet, setChat);
  }, [uid, openSet]);
  const [exports, setExports] = useState<ExportRec[]>([]);
  useEffect(() => {
    if (!openSet) { setExports([]); return undefined; }
    return watchExports(uid, openSet, setExports);
  }, [uid, openSet]);
  const [notes, setNotes] = useState<Note[]>([]);
  useEffect(() => {
    if (!openDoc) { setNotes([]); return undefined; }
    return watchNotes(uid, openDoc, setNotes);
  }, [uid, openDoc]);
  useEffect(() => leaveVersions, [openDoc]);
  const [me, setMe] = useState('');
  useEffect(() => watchMe(uid, setMe), [uid]);
  const header = useMemo(() => defaultHeader(me, docs ?? []), [me, docs]);
  const flowApi: FlowApi = {
    me, header, canCloseCard: !!host?.markCardDone,
    versions: { watch: (d, on) => watchVersions(uid, d.id, on), use: (d, v) => { say(restoreVersion(uid, d.id, v, new Date())); } },
    pastFinals: (docs ?? []).filter((d) => d.flow?.final?.english?.trim()).map((d) => ({ id: d.id, title: d.title, text: d.flow?.final?.english ?? '' })),
    save: (d, patch) => say(saveFlow(uid, d.id, patch)),
    rewrite: (d, patch) => { return say(saveRewrite(uid, d.id, patch)); },
    cardLanguage: (id) => host?.assignments?.find((a) => a.id === id)?.language,
    facts: (d, facts) => { say(saveDocFacts(uid, d.id, facts)); },
    requirements: (d, r) => { say(saveDocRequirements(uid, d.id, r)); },
    askContext: (d, sources, hint) => { say(requestContext(uid, d.id, sources, hint)); },
    clearContext: (d) => { say(clearContextRequest(uid, d.id)); },
    // With no connection the server never answers, but both writes are kept on the phone: the card closes without waiting for ever.
    submit: async (d, final) => {
      await kept(saveSubmission(uid, d.id, final, new Date()));
      if (d.cardId && host?.markCardDone) await kept(Promise.resolve(host.markCardDone(d.cardId)));
    },
    // The card was closed by the same button, so it comes back with the report: the deadline is still ahead.
    reopen: (d) => {
      say(reopenSubmission(uid, d.id));
      if (!d.cardId || !host?.reopenCard) return;
      Promise.resolve(host.reopenCard(d.cardId)).then(() => flash('The report and its card are open again'), (e: unknown) => { console.warn('[fude card]', e); flash('The report is open again, its card is not. Reopen it from the Shelf.', 'warn'); });
    },
    // Keep the old text as the version the Changes panel compares against, unless he is already tracking from an earlier one.
    replaceText: (d, text) => { say(replaceDocText(uid, d.id, text, d.base === undefined ? d.text : undefined, new Date())); },
    askEdits: (d, text, instructions) => { say(requestEdits(uid, d.id, text, instructions)); },
    clearEdits: (d) => { say(clearEdits(uid, d.id)); },
    askCompare: (d, req) => { say(requestCompare(uid, d.id, req)); },
    clearCompare: (d) => { say(clearCompare(uid, d.id)); },
    askAssignmentCheckJa: (d, ja) => { say(requestAssignmentCheckJa(uid, d.id, ja)); },
    clearAssignmentCheckJa: (d) => { say(clearAssignmentCheckJa(uid, d.id)); },
    askSourcesCheck: (d, text) => { say(requestSourcesCheck(uid, d.id, text)); },
    clearSourcesCheck: (d) => { say(clearSourcesCheck(uid, d.id)); },
    compose: {
      save: (d, patch) => { say(saveCompose(uid, d.id, patch)); },
      sendTurn: (d, t) => { say(sendTurn(uid, d.id, t)); },
      sendFinal: (d, t) => { say(sendFinal(uid, d.id, t)); },
      markFixes: (d, tid, fixes) => { say(markFixes(uid, d.id, tid, fixes)); },
      askTranslation: (d, text) => { say(requestTranslation(uid, d.id, text)); },
      clearTranslation: (d) => { say(clearTranslation(uid, d.id)); },
      saveJa: (d, ja) => { say(saveTranslationDraft(uid, d.id, ja)); },
      checkJa: (d, en, ja) => { say(requestTranslationCheck(uid, d.id, en, ja)); },
      clearCheckJa: (d) => { say(clearTranslationCheck(uid, d.id)); },
      addPiece: (d, p) => { say(addPiece(uid, d.id, p)); },
      patchPiece: (d, pid, patch, clean) => { say(patchPiece(uid, d.id, pid, patch, clean)); },
      setText: (d, text) => { say(saveDocText(uid, d.id, text, new Date())); },
      askGaps: (d, text) => { say(requestGaps(uid, d.id, text)); },
      clearGaps: (d) => { say(clearGaps(uid, d.id)); },
      askAssignmentCheck: (d, text) => { say(requestAssignmentCheck(uid, d.id, text)); },
      clearAssignmentCheck: (d) => { say(clearAssignmentCheck(uid, d.id)); },
    },
  };
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => watchHomework(uid, setSets, (e) => console.warn('[fude]', e)), [uid]);
  useEffect(() => {
    if (!openId) { setThumbs({}); return undefined; }
    return watchThumbs(uid, openId, setThumbs);
  }, [uid, openId]);
  return (
    <>
    {/* The queued count, here too because the Fude page (fude.html) has no Nexo shell; inside Nexo the shell's bar is the one shown. */}
    <PendingUploads />
    <Homework flowApi={flowApi} sets={sets ?? []} unread={openDoc ? !docs : !sets || (!openId && !rows)} openId={openId} thumbs={thumbs} docs={docs ?? []} rows={rows ?? []}
      cards={sets && rows ? host?.assignments : undefined} onStart={host?.startCard}
      onCreateDoc={(title, profile, due, mode) => { const d = newDoc(title, profile, new Date(), due, mode); say(createDocument(uid, d)); window.location.hash = `#/homework/${d.id}`; }}
      onSaveDoc={(d, text) => say(saveDocText(uid, d.id, text, new Date()))}
      onFactsDoc={(d, facts) => { say(saveDocFacts(uid, d.id, facts)); }}
      onModeDoc={(d, mode) => { say(setDocMode(uid, d.id, mode, new Date())); }}
      exports={exports}
      onExport={(set, fmt, instructions, exportId) => { say(requestExport(uid, set.id, fmt, instructions, exportId)); }}
      chat={chat}
      onChat={(set, text, n, deep) => { say(sendChat(uid, set.id, text, n, deep, new Date())); }}
      notes={notes}
      {...(host?.sendBackDraft ? { onSendBackDraft: host.sendBackDraft } : {})}
      onReviewDoc={(d, profile, auto) => { say(requestReview(uid, d.id, profile, new Date(), auto === true)); }}
      onSelection={(d, mode, text, question, profile) => { say(requestSelection(uid, d.id, mode, text, question, profile)); }}
      onClearSelection={(d) => { say(clearSelection(uid, d.id)); }}
      onRequirements={(d, r) => { say(saveDocRequirements(uid, d.id, r)); }}
      onAssignmentCheck={(d, text) => { say(requestAssignmentCheck(uid, d.id, text)); }}
      onClearAssignmentCheck={(d) => { say(clearAssignmentCheck(uid, d.id)); }}
      onTranslate={(d, text) => { say(requestTranslation(uid, d.id, text)); }}
      onClearTranslate={(d) => { say(clearTranslation(uid, d.id)); }}
      onSaveTranslation={(d, ja) => { say(saveTranslationDraft(uid, d.id, ja)); }}
      onCheckTranslation={(d, en, ja) => { say(requestTranslationCheck(uid, d.id, en, ja)); }}
      onClearTranslationCheck={(d) => { say(clearTranslationCheck(uid, d.id)); }}
      onNoteStatus={(d, n, status) => { say(setNoteStatus(uid, d.id, n.id, status)); }}
      onBase={(d, base) => { say(setDocBase(uid, d.id, base)); }}
      onCreate={(title, due) => { const s = newSet(title, new Date(), due); say(createSet(uid, s)); window.location.hash = `#/homework/${s.id}`; }}
      onAddItem={(set, n, prompt) => { say(saveItems(uid, set, [{ n, prompt }], new Date())); }}
      onAnswer={(set, item, text) => say(saveAnswer(uid, set.id, item, text, new Date()))}
      onPhotos={async (set, files) => {
        // Written to the phone first (uploadqueue.ts), so a lapsed Google token or a bad signal cannot lose a page.
        const r = await queueFiles(uid, files, { target: { homeworkSet: set.id, thumbMax: 1600 } });
        if (r.waiting > 0) throw new Error(`Saved on this phone, ${r.needsTap ? 'tap Finish now at the top to send' : 'sending when there is a connection'}. Nothing is lost.`);
      }}
      onRead={(set) => { say(requestTranscription(uid, set.id, new Date())); }}
      onConfirm={(set, questions) => { say(confirmProposal(uid, set, questions, new Date())); }}
      onDiscard={(set) => { say(dismissProposal(uid, set.id)); }}
      onCheck={(set, item, mode) => { say(requestCheck(uid, set.id, item, mode)); }}
      onContext={(set, text) => { say(saveContext(uid, set.id, text)); }} />
    </>
  );
}
