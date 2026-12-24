/**
 * Reads what was said as a card, for the voice service on the PC. Same code as the add sheet, bundled by
 * `npm run build:spoken` into PM's relaunch/spoken-card.mjs. One JSON object in, one out. No network, no Firebase.
 */
import { spokenCard } from './spoken';

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c: string) => { raw += c; });
process.stdin.on('end', () => { process.stdout.write(JSON.stringify(spokenCard(JSON.parse(raw)))); });
