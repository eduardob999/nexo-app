"""Invented data for the local test database (never his): python3 seed.py seed | dump. fakepc.py uses it too."""
import json, sys, time, urllib.request
FS = 'http://127.0.0.1:8080/v1/projects/ghapp-a530d/databases/(default)/documents'
AU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:'
def call(m, u, b=None):
    r = urllib.request.Request(u, method=m, data=None if b is None else json.dumps(b).encode(), headers={'Authorization': 'Bearer owner', 'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(r, timeout=20))
def enc(x):
    if x is None: return {'nullValue': None}
    if isinstance(x, bool): return {'booleanValue': x}
    if isinstance(x, int): return {'integerValue': str(x)}
    if isinstance(x, float): return {'doubleValue': x}
    if isinstance(x, str): return {'stringValue': x}
    if isinstance(x, list): return {'arrayValue': {'values': [enc(v) for v in x]}}
    return {'mapValue': {'fields': {k: enc(v) for k, v in x.items()}}}
def dec(v):
    k, x = next(iter(v.items()))
    if k == 'integerValue': return int(x)
    if k == 'mapValue': return {a: dec(b) for a, b in x.get('fields', {}).items()}
    if k == 'arrayValue': return [dec(b) for b in x.get('values', [])]
    return x
def put(p, d): call('PATCH', f'{FS}/{p}', enc(d)['mapValue'])
def user():
    try: return call('POST', AU + 'signUp?key=x', {'email': 'test@example.com', 'password': 'testtest', 'returnSecureToken': True})['localId']
    except urllib.error.HTTPError: return call('POST', AU + 'signInWithPassword?key=x', {'email': 'test@example.com', 'password': 'testtest', 'returnSecureToken': True})['localId']
uid = user()
if sys.argv[1] == 'seed':
    now = int(time.time() * 1000); m = 60000
    put('households/casa', {'names': {uid: 'A', 'other': 'B'}, 'langs': {uid: 'en', 'other': 'es'}, 'members': {uid: 'owner', 'other': 'member'}, 'name': 'Home', 'createdAt': now})
    for i, en, pr in (('sink', 'Clean the sink', 15), ('bin', 'Take out the bin', 5), ('floor', 'Vacuum the floor', 25)):
        put(f'households/casa/tasks/{i}', {'id': i, 'names': {'en': en, 'es': en, 'ja': en}, 'priorMinutes': pr, 'active': True})
    put('households/casa/plan/current', {'items': [{'id': 'p1', 'taskId': 'sink', 'uid': uid, 'start': now + 5 * m, 'end': now + 25 * m, 'with': [{'taskId': 'bin', 'minutes': 5}]},
                                                   {'id': 'p2', 'taskId': 'floor', 'uid': uid, 'start': now + 40 * m, 'end': now + 65 * m}], 'at': now, 'by': 'x', 'v': 1})
    put(f'users/{uid}/meta/phone', {'rows': [{'id': 'c1', 'time': '18:15', 'title': 'Language class', 'sub': 'Zoom', 'until': now + 100 * m}, {'id': 'c2', 'time': '19:00', 'title': 'Dentist, a longer title that has to be cut', 'sub': '2 Example Street', 'until': now + 200 * m}, {'id': 'c3', 'time': '09:30', 'title': 'Group meeting', 'sub': 'Tomorrow. Room 301', 'until': now + 900 * m}], 'at': now})
    print('seeded')
elif sys.argv[1] == 'dump':
    for p in (f'households/casa/settings', 'households/casa/log', f'users/{uid}/devices'):
        for d in call('GET', f'{FS}/{p}').get('documents', []):
            x = {k: dec(v) for k, v in d['fields'].items()}; x.pop('token', None)
            print(d['name'].rsplit('/', 2)[1:], json.dumps(x))
