/** Which version and which account this is, for finding a fault. Folded, and only where he goes looking for it. */
export function Diag({ more = '' }: { more?: string }) {
  const said = (window as unknown as { __nexoDiag?: string }).__nexoDiag ?? '';
  return said || more ? <details className="diag"><summary>Version and account</summary><p>{`${said} ${more}`.trim()}</p></details> : null;
}
