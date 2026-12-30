// The real app in a production build, with Firebase replaced by this in-memory stand-in and invented cards. See build.mjs.
export class FirebaseError extends Error { code=''; }
export const initializeApp=(o:any)=>({options:o});
export const getApps=()=>[]; export const getApp=()=>({});
