/**
 * Stand-in for `re2js`, a 150 KB regex engine that @firebase/firestore 12 imports only to evaluate the LIKE,
 * regex_contains and regex_match expressions of its Pipelines API. Nexo never builds a pipeline, so the engine was
 * dead weight in the first load (about a third of a phone's parse time for the Firebase chunk).
 *
 * Every Firestore call site wraps `RE2JS.compile` in try/catch and answers "invalid pattern" on a throw, so if a
 * pipeline were ever used the result is a logged warning and an error value, never a crash. Aliased in vite.config.ts.
 * To bring the real engine back, delete the alias.
 */
export const RE2JS = {
  compile(): never {
    throw new Error('re2js is not bundled in Nexo (Firestore pipelines are unused)');
  },
};
