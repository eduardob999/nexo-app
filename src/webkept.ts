/**
 * Passwords for sites opened in the Web tab, kept by the phone's own password manager (Google's, in Chrome on Android) and never
 * by Nexo. The manager files them under this app's address, so the name says which site each one is for, and one kept for
 * another site is refused before it is typed anywhere.
 */
interface Kept { id: string; password?: string }
interface PasswordCredentialNew { new (d: { id: string; password: string; name?: string }): Credential }
const Maker = () => (globalThis as { PasswordCredential?: PasswordCredentialNew }).PasswordCredential;
const MID = ' · ';

export const canKeep = (): boolean => typeof Maker() === 'function' && typeof navigator.credentials?.store === 'function';
export const nameFor = (site: string, user: string) => `${user}${MID}${site}`;
export function readName(id: string): { user: string; site: string } | null {
  const i = id.lastIndexOf(MID);
  return i < 0 ? null : { user: id.slice(0, i), site: id.slice(i + MID.length) };
}

export async function keep(site: string, user: string, password: string): Promise<void> {
  const C = Maker();
  if (!C) throw new Error('no password manager');
  await navigator.credentials.store(new C({ id: nameFor(site, user), password, name: site }));
}

/** He picks one in the manager's own list. The reason in plain words when it cannot be used here. */
export async function pick(site: string): Promise<{ user: string; password: string } | string> {
  const c = await navigator.credentials.get({ password: true, mediation: 'required' } as CredentialRequestOptions) as unknown as Kept | null;
  if (!c) return 'No saved password was chosen.';
  const n = readName(c.id);
  if (!n || !c.password) return 'That one was not saved from the Web tab.';
  return n.site === site ? { user: n.user, password: c.password } : `That one is for ${n.site}, and this page is ${site}.`;
}
