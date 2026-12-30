"""A stand-in for Nexo on the PC, against the local test database only: python3 fakepc.py [seconds]
Answers what the app writes in users/{uid}/assist, by the words in it. Prints every question as it came."""
import json, sys, time, datetime
sys.argv[1:] = ['none'] + sys.argv[1:]
import seed
from seed import call, dec, enc, FS, uid
def patch(i, d):
    q = '&'.join('updateMask.fieldPaths=' + k for k in d)
    call('PATCH', f'{FS}/users/{uid}/assist/{i}?{q}', enc(d)['mapValue'])
def get(i): return {k: dec(v) for k, v in call('GET', f'{FS}/users/{uid}/assist/{i}').get('fields', {}).items()}
def at(**k): return (datetime.datetime.now() + datetime.timedelta(**k)).replace(second=0, microsecond=0).isoformat()
def answer(i, d):
    t = d['text'].lower()
    if 'nobody' in t: return
    patch(i, {'status': 'working', 'seenAt': int(time.time() * 1000)})
    say = lambda s, **k: patch(i, {'say': s, **k})
    end = lambda s, **k: patch(i, {'status': 'done', 'say': s, **k})
    if 'mountain' in t:
        time.sleep(.6); say('The tallest mountain is Mount Everest.'); time.sleep(1.5)
        say('The tallest mountain is Mount Everest. It is 8,849 metres high.'); time.sleep(1.5)
        end('The tallest mountain is Mount Everest. It is 8,849 metres high. Two climbers reached the top in 1953.', show='**Sources**\n- [Example](https://example.com/everest)')
    elif 'slow' in t:
        patch(i, {'note': 'Searching the web'}); 
        for n in range(20):
            time.sleep(.5)
            if get(i)['status'] == 'stop': print('STOPPED', i, flush=True); return
        end('Here it is at last.')
    elif 'both' in t: end('I did both.', acts=[{'do': 'timer', 'seconds': 120, 'label': 'Tea'}, {'do': 'remind', 'at': at(hours=3), 'text': 'Water the plants'}, {'do': 'wipe'}])
    elif 'route' in t: end('This is the way to the example park.', acts=[{'do': 'nav', 'to': 'Example Park'}])
    elif 'card' in t: end('I added a card for tomorrow.', cardId='n-example')
    elif 'which' in t: end('Two cards fit. The dentist or the bank?', ask=True)
    elif 'broken' in t: patch(i, {'status': 'error', 'say': 'I could not read the cards. Try again in a minute.'})
    elif d['lang'].startswith('es'): end('Mañana va a llover por la tarde. Lleva algo para la lluvia.')
    elif d['lang'].startswith('ja'): end('明日は午後から雨です。傘を持って行ってください。')
    else: end(f"You said: {d['text']}. Before that: {d['local'][-1]['did'] if d.get('local') else 'nothing'}")
stop = time.time() + float(sys.argv[2] if len(sys.argv) > 2 else 600); seen = set()
while time.time() < stop:
    for x in call('GET', f'{FS}/users/{uid}/assist?pageSize=300').get('documents', []):
        i = x['name'].rsplit('/', 1)[1]; d = {k: dec(v) for k, v in x.get('fields', {}).items()}
        if i in seen: continue
        seen.add(i); print(i, json.dumps(d, ensure_ascii=False), flush=True)
        if d.get('status') == 'new': answer(i, d)
    time.sleep(.15)
