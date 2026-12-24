import { useEffect, useState } from 'react';
import { connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFirestoreEmulator } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { WebTab } from '../Web';

/** The real Web tab against the emulators and a service started for a test, never his data: `#/preview/web-live`. */
let once: Promise<string> | null = null;
const signIn = () => (once ??= (async () => {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  return (await signInWithEmailAndPassword(auth, 'test@example.com', 'testtest')).user.uid;
})());

export function WebLive() {
  const [uid, setUid] = useState('');
  useEffect(() => { void signIn().then(setUid); }, []);
  return uid ? <WebTab uid={uid} /> : null;
}
