/** The screens shown when there is nothing of his to show yet. Kept apart from App so the preview can draw them. */

export function SignIn({ error, onSignIn }: { error: string; onSignIn: () => void }) {
  return (
    <main className="screen center signin">
      <div className="mark" aria-hidden="true"><i /></div>
      <h1>One queue for what needs you.</h1>
      <p className="lede">Your tasks, drafts and assistant in one place. Works offline.</p>
      <button className="send-wide" onClick={onSignIn}>Continue with Google</button>
      {error ? <p className="notice">{error}</p> : null}
    </main>
  );
}

export function FirstTime({ onAnyway }: { onAnyway?: (() => void) | undefined }) {
  return (
    <main className="screen center signin">
      <h1>This needs a connection the first time.</h1>
      <p className="lede">Nothing is saved on this phone yet. It opens by itself when the connection is back, and works offline after that.</p>
      {onAnyway ? <button className="chip-btn" onClick={onAnyway}>Open my own Nexo without it</button> : null}
    </main>
  );
}

/** A card's address opened while the card is not here. */
export function NoCard({ waiting, fromCache }: { waiting: boolean; fromCache: boolean }) {
  return <main className="screen center"><p className="notice">{waiting ? 'Loading' : fromCache ? 'This card is not saved on this phone. It opens when there is a connection.' : 'That card is closed or not found.'}</p><a className="chip-btn link" href="#/">Back</a></main>;
}
