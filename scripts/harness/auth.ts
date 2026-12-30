// The real app in a production build, with Firebase replaced by this in-memory stand-in and invented cards. See build.mjs.
const user={uid:'u1',email:'a@example.com',displayName:'Test',getIdToken:async()=>'x',providerData:[]};
export const getAuth=()=>({currentUser:user});
export class GoogleAuthProvider{setCustomParameters(){} addScope(){} static credentialFromResult(){return null}}
export const getRedirectResult=async()=>null; export const onAuthStateChanged=(_a:any,cb:any)=>{const t=setTimeout(()=>cb(user),0);return()=>clearTimeout(t)};
export const signInWithPopup=async()=>({user}); export const signInWithRedirect=async()=>{}; export const signOut=async()=>{}; export const connectAuthEmulator=()=>{}; export const signInWithEmailAndPassword=async()=>({user}); export const reauthenticateWithPopup=async()=>({user});
