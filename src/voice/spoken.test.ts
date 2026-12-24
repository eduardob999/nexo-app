import { describe, expect, it } from 'vitest';
import { hoursToDigits, shortTitle, spokenCard } from './spoken';

const now = '2026-11-02T12:00:00+09:00';
const c = (text: string) => spokenCard({ text, now });

describe('hours said as words', () => {
  it.each([
    ['Reunión el viernes de tres a cuatro y media en la biblioteca', 'Reunión el viernes de 3 a 4:30 en la biblioteca'],
    ['Reunión el viernes de 3 a 4, y media, en la biblioteca.', 'Reunión el viernes de 3 a 4:30 en la biblioteca.'],
    ['Llamar a las tres y cuarto', 'Llamar a las 3:15'], ['Clase por cuarenta y cinco minutos', 'Clase por 45 minutos'], ['Nos vemos a la una', 'Nos vemos a la 1'],
    ['Call on Friday at three thirty for forty five minutes', 'Call on Friday at 3:30 for 45 minutes'], ['Meet from three to four pm', 'Meet from 3 to 4 pm'], ['Lunch at one with Ana', 'Lunch at 1 with Ana'],
    ['Bed at ten o’clock', 'Bed at 10:00'], ['午後三時半に電話', '午後3時半に電話'], ['十二月三日に発表', '12月3日に発表'], ['二十四日の十時', '24日の10時'],
  ])('%s', (a, b) => { expect(hoursToDigits(a)).toBe(b); });
  it.each(['Comprar dos libros y tres lápices', 'Buy two lemons and one lime', 'I have to talk to three people', 'Cambiar las dos cosas', '一人で行く', '自分の仕事', 'De dos en dos', 'One of the reports'])('leaves %s', (t) => { expect(hoursToDigits(t)).toBe(t); });
});

describe('what the models gave for test sentences', () => {
  it('becomes the right card', () => {
    expect(c('Llamar al dentista mañana a las 3 de la tarde.')).toMatchObject({ title: 'Llamar al dentista', due: '2026-11-03T15:00:00+09:00' });
    expect(c('Reunión el viernes de tres a cuatro y media en la biblioteca, llevar la computadora.')).toMatchObject({ date: '2026-11-06', time: '15:00', dueEnd: '16:30', place: 'biblioteca' });
    expect(c('Call the dentist on Friday at 3.30 for 45 minutes.')).toMatchObject({ title: 'Call the dentist', date: '2026-11-06', time: '15:30', dueEnd: '16:15' });
    expect(c('Find me a hotel in Nara for the second week of January for Nexo.')).toMatchObject({ who: 'nexo', date: null });
    expect(c('明日の午後3時に歯医者に電話する。')).toMatchObject({ title: '歯医者に電話する', time: '15:00', date: '2026-11-03' });
    expect(c('金曜日の10時から11時半まで、図書館で会議があります。')).toMatchObject({ date: '2026-11-06', time: '10:00', dueEnd: '11:30', place: '図書館' });
  });
});

describe('the title of a long note', () => {
  it('is its first sentence, or its first words', () => {
    expect(shortTitle('Order the new filters for the pump. Then check with the group whether the old ones can be washed, and write the date on the box.')).toBe('Order the new filters for the pump');
    const long = shortTitle('so what I want to do is go through every one of the figures and check that the labels are the same size in all of them');
    expect(long.length).toBeLessThanOrEqual(81); expect(long.endsWith('…')).toBe(true);
    expect(shortTitle('あ'.repeat(200)).length).toBe(81);
  });
  it('keeps every word in the card', () => { const t = 'word '.repeat(300).trim(); expect(c(t).text).toBe(t); });
});
