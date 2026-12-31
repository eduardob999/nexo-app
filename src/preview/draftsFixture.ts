import type { Card, Draft } from '../types';

/** The cards behind them, one with days to go and one whose hour has passed. */
export function draftCards(now = Date.now()): Card[] {
  const at = (days: number, h: number, m: number) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const card = (id: string, title: string, due: string): Card => ({ id, status: 'open', for: 'you', type: 'TASK', title, due } as Card);
  return [card('dc1', 'Move into the new flat', at(5, 12, 30)), card('dc2', 'Send the signed lease form', at(-1, 17, 0))];
}

/** One of each kind of draft, all people, places and numbers invented. */
export function draftsFixture(now = Date.now()): Draft[] {
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  const day = 24 * 60;
  const sent = (id: string, subject: string, to: string, min: number, extra: Partial<Draft> = {}): Draft => ({ id, status: 'sent', subject, to: [to], text: `Dear all,\n\n${subject.replace(/^Re: /, '')}: noted, thank you.\n\nBest regards,\nAlex`, sentAt: ago(min), sentBy: 'nexo', ts: ago(min + 60), ...extra });
  return [
    { id: 's1', linkedNote: 'b', status: 'drafted', to: ['mori@example.org'], subject: 'Re: Thursday seminar room', ts: ago(20), text: 'Dear Mori-san,\n\nThank you for booking the room. Thursday at 15:00 works well for me.\n\nBest regards,\nAlex' },
    { id: 's2', linkedNote: 'dc1', status: 'drafted', to: ['frontdesk@example.jp'], cc: ['lab-office@example.jp'], subject: '入居日と書類についてのご相談', ts: ago(200), revisedAt: ago(35),
      text: 'みどり不動産\n佐藤様\n\nお世話になっております。アレックスです。\nご連絡いただき、ありがとうございます。\n\n入居日は2月10日（水）を希望しております。つきましては、以下の点をご教示いただけますでしょうか。\n\n1. 契約書への署名は、店舗とオンラインのどちらになりますか。\n2. 鍵の受け取りは、当日の午前中でも可能でしょうか。\n3. 初期費用のお支払期限はいつでしょうか。\n\n必要な書類は今週中にお送りいたします。\nお忙しいところ恐れ入りますが、よろしくお願いいたします。\n\nアレックス',
      translation: 'Midori Real Estate\nDear Sato-san,\n\nThis is Alex. Thank you for your message.\n\nI would like to move in on Wednesday 10 February. Could you tell me the following?\n\n1. Is the contract signed at the shop or online?\n2. Can I pick up the keys in the morning that day?\n3. When is the initial payment due?\n\nI will send the documents this week. Thank you for your time.\n\nAlex',
      revisions: [{ revisedAt: ago(35), requestedAt: ago(48), by: 'eduardo', instruction: 'Ask when the first payment is due, and say 10 February instead of the 12th',
        previous: 'みどり不動産\n佐藤様\n\nお世話になっております。アレックスです。\nご連絡いただき、ありがとうございます。\n\n入居日は2月12日（金）を希望しております。つきましては、以下の点をご教示いただけますでしょうか。\n\n1. 契約書への署名は、店舗とオンラインのどちらになりますか。\n2. 鍵の受け取りは、当日の午前中でも可能でしょうか。\n\n必要な書類は今週中にお送りいたします。\nお忙しいところ恐れ入りますが、よろしくお願いいたします。\n\nアレックス' }] },
    { id: 's3', linkedNote: 'dc1', status: 'needs-info', topic: 'Reply about the bicycle registration', to: ['cycles@example.org'], need: 'the frame number from the registration card', ts: ago(300) },
    { id: 's4', linkedNote: 'dc2', status: 'drafted', to: ['housing@example.org'], subject: 'Signed lease form', ts: ago(400), copiedAt: ago(90), text: 'Dear Tanaka-san,\n\nPlease find the signed lease form attached.\n\nBest regards,\nAlex',
      attachments: [{ id: 'f1', name: 'lease-page1.jpg', type: 'image/jpeg', driveId: 'x1', viewUrl: 'https://example.org/1' }, { id: 'f3', name: 'lease-form-signed.pdf', type: 'application/pdf', driveId: 'x3', viewUrl: 'https://example.org/3' }] },
    { id: 's5', status: 'drafted', to: ['studio@example.org'], subject: 'Re: Shift on Tuesday', ts: ago(500), text: 'I can take the Tuesday shift.', revise: { text: 'mention that I arrive at 18:15', at: ago(6), by: 'eduardo' } },
    { id: 's6', status: 'drafted', contact: 'Chat app: Yuki (studio)', topic: 'Message to Yuki about Saturday', ts: ago(600), text: 'Hi Yuki! Saturday at 10:00 is fine for me. See you there.', editedAt: ago(30), replaced: { text: 'Hi Yuki! Saturday at 10:30 is fine for me. I will bring the poster. See you there.', at: ago(30) } },
    { id: 's7', status: 'drafted', to: ['friend@example.org'], subject: 'Re: Dinner', ts: ago(900), text: 'See you at 19:00.', sendRequestedAt: ago(4) },
    sent('t1', 'Re: Lab safety briefing', 'safety@example.org', 80),
    sent('t2', 'Re: Lunch on Friday', 'yuki@example.org', 300, { sentVia: 'elsewhere' }),
    sent('t3', 'Report submitted', 'course@example.org', 5 * day), sent('t4', 'Re: Library card renewal', 'library@example.org', 6 * day), sent('t5', '書類の送付', 'frontdesk@example.jp', 9 * day, { sentVia: 'elsewhere' }), sent('t6', 'Re: Conference badge', 'desk@example.org', 14 * day),
  ];
}
