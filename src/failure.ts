export function plainFailure(message: string): string {
  if (/popup|auth\//i.test(message)) return 'Google sign-in did not finish.';
  if (/network|offline|fetch|unavailable|quota|resource-exhausted/i.test(message)) return 'The connection to Nexo dropped.';
  return 'Something on this screen went wrong.';
}

