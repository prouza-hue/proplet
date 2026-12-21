"""Real ASGI cutover and exact-ID history contracts; synthetic transport only."""
import base64
from contextlib import contextmanager
from copy import deepcopy
import gzip
import json
import os
import sys
from pathlib import Path
from datetime import datetime, date, timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
os.environ['PROPLET_DATED_DAILY_ENABLED'] = 'true'
os.environ['PROPLET_ATOMIC_RESULT_V1_ENABLED'] = 'true'
import server
from backend import daily_extension, daily_runtime
from backend.dated_daily import DailyPackInvalid, next_midnight
from fastapi.testclient import TestClient
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from tools.check_dated_daily_release import verify_extension

TZ = ZoneInfo('Europe/Prague')
class Clock(datetime):
    instant = datetime(2026, 10, 7, 23, 59, tzinfo=TZ)
    @classmethod
    def now(cls, tz=None):
        return cls.instant.astimezone(tz) if tz else cls.instant.replace(tzinfo=None)

base_path = server.ROOT / 'data/daily_gen6_private.json'
base = json.loads(base_path.read_bytes())
spec = json.loads((server.ROOT / 'content/generation-manifest.json').read_bytes())['provenance']['dailyGen6Extension']
history = json.loads((server.ROOT / 'release-evidence/daily-gen6-20261008/release-schedule.json').read_bytes())['bindings']
assert len(history) == 99
assert spec['bindingsHash'] == '9b0533ff30acdf05c4f8b63df9d856b49e8cc0cc893de8b7752f3c50046b0476'
weekly = ('easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard')


def synthetic_extension():
    # Public CI exercises all calendar boundaries with already released fixtures.
    # Production builds verify the real binding digest before serving the release.
    assert daily_extension.load_bank(base_path).active_until == date(2027, 1, 14)
    try:
        daily_extension.load_bank(base_path, required=True)
    except DailyPackInvalid:
        pass
    else:
        raise AssertionError('Production cannot build without the Daily key')
    tail = {**base, 'cutover': spec['first'], 'activeUntil': spec['last'], 'bindings': [], 'puzzles': {}}
    for i in range(167):
        day = date(2027, 1, 15) + timedelta(days=i)
        iso = day.isoformat()
        source = base['bindings'][(i + 1) % 98]
        assert source['difficulty'] == weekly[day.weekday()]
        key = 'g6-d-' + day.strftime('%Y%m%d')
        puzzle = deepcopy(base['puzzles'][source['puzzleId']])
        puzzle['id'] = key
        puzzle['meta']['dailyDate'] = iso
        tail['puzzles'][key] = puzzle
        tail['bindings'].append({**source, 'dailyDate': iso, 'challengeKey': 'daily:' + iso, 'puzzleId': key})
    raw = json.dumps(tail, ensure_ascii=False).encode()
    key = AESGCM.generate_key(256)
    nonce = os.urandom(12)
    sealed = nonce + AESGCM(key).encrypt(nonce, gzip.compress(raw), daily_extension.CONTEXT)
    encoded = base64.b64encode(key).decode()
    for payload, secret in ((sealed[:-1], encoded), (sealed, base64.b64encode(os.urandom(32)).decode())):
        try:
            daily_extension.open_extension(payload, secret)
        except DailyPackInvalid:
            pass
        else:
            raise AssertionError('Invalid Daily extension accepted')
    return encoded, sealed


@contextmanager
def prepare_bank():
    if os.environ.get(daily_extension.KEY_NAME):
        pack = daily_extension.load_bank(base_path, required=True)
        verify_extension(pack, spec)
        yield pack, 'approved'
        return
    secret, sealed = synthetic_extension()
    original = Path.read_bytes
    def read(path):
        return sealed if path == base_path.with_name(daily_extension.SEALED) else original(path)
    with patch.object(Path, 'read_bytes', read), patch.dict(os.environ, {daily_extension.KEY_NAME: secret}):
        pack = daily_extension.load_bank(base_path, required=True)
        try:
            verify_extension(pack, spec)
        except ValueError:
            pass
        else:
            raise AssertionError('Synthetic data passed as the approved release')
        yield pack, 'synthetic'


with (prepare_bank() as (pack, source_kind), patch.object(server, 'datetime', Clock),
      patch.object(daily_runtime, 'datetime', Clock),
      patch.object(server, 'enforce_rate_limit', lambda *a, **k: None)):
    assert pack.cutover == date(2026, 10, 8) and pack.active_until == date(2027, 6, 30)
    client = TestClient(server.app)
    old_ids = server.valid_daily_puzzle_ids('2026-10-07')
    old_body = server.resolved_puzzle('g4-d-045', 'daily', 'medium')
    before = client.get('/api/daily')
    assert before.status_code == 200 and before.json()['puzzleId'] == 'g4-d-045'
    assert before.json()['puzzle'] == old_body
    assert client.get('/api/daily?daily_date=2026-10-08').status_code == 404
    Clock.instant = datetime(2026, 10, 8, 0, 0, tzinfo=TZ)
    row = client.get('/api/daily').json()
    assert row['puzzleId'] == 'g6-d-20261008' and row['challengeKey'] == 'daily:2026-10-08'
    assert server.valid_daily_puzzle_ids('2026-10-08') == {'g6-d-20261008'}
    assert not server.daily_puzzle_matches_date('g4-d-046', '2026-10-08')
    assert server.valid_daily_puzzle_ids('2026-10-07') == old_ids
    assert client.get('/api/daily?daily_date=2026-10-07&puzzle_id=g4-d-045').json()['puzzle'] == old_body
    assert client.get('/api/daily?daily_date=2026-10-08&puzzle_id=g4-d-046').status_code == 404
    assert server.puzzle_info('g6-d-20261008')['generation'] == 6
    for query in ('list=1', 'as_of=2027-01-14', 'daily_date=2026-10-09', 'daily_date=bad'):
        assert client.get('/api/daily?' + query).status_code in (400, 404)
    for path in ('/data/daily_gen6_private.json', '/data/' + daily_extension.SEALED, '/candidate-daily-gen6/bank.json', '/release-evidence/release-bank.json'):
        assert client.get(path).status_code == 404
    for i in range((pack.active_until - pack.cutover).days + 1):
        day = date(2026, 10, 8) + timedelta(days=i)
        Clock.instant = datetime.combine(day, datetime.min.time(), TZ)
        r = client.get('/api/daily')
        assert r.status_code == 200 and r.json()['puzzleId'] == 'g6-d-' + day.strftime('%Y%m%d')
        row = r.json()
        assert r.headers['X-Proplet-Daily-Through'] == '2027-06-30'
        assert row['dailyDate'] == row['serverToday'] == day.isoformat()
        assert row['challengeKey'] == 'daily:' + day.isoformat()
        assert row['bankVersion'] == history[0]['bankVersion']
        assert row['puzzle']['difficulty'] == weekly[day.weekday()]
        if i < len(history):
            for field in ('dailyDate', 'puzzleId', 'contentHash', 'challengeKey', 'bankVersion'):
                assert row[field] == history[i][field], (day, field)
        for header in ('cache-control', 'cdn-cache-control', 'vercel-cdn-cache-control'):
            assert 'no-store' in r.headers[header]
        assert server.valid_daily_puzzle_ids(day.isoformat()) == {row['puzzleId']}
        tomorrow = day + timedelta(days=1)
        midnight = datetime.combine(tomorrow, datetime.min.time(), TZ)
        assert datetime.fromisoformat(row['validUntil']).timestamp() == midnight.timestamp()
        assert client.get('/api/daily?daily_date=' + tomorrow.isoformat()).status_code == 404
        if tomorrow in (date(2027, 1, 15), date(2027, 3, 28), date(2027, 3, 29), date(2027, 6, 30)):
            Clock.instant = midnight - timedelta(seconds=1)
            future_id = 'g6-d-' + tomorrow.strftime('%Y%m%d')
            query = f'daily_date={tomorrow}&puzzle_id={future_id}'
            assert client.get('/api/daily').json()['puzzleId'] == row['puzzleId']
            assert client.get('/api/daily?' + query).status_code == 404
            assert client.get('/api/shared-puzzle?kind=daily&' + query).status_code == 404
            assert not server.valid_daily_puzzle_ids(tomorrow.isoformat())
            Clock.instant = midnight
            shared = client.get('/api/shared-puzzle?kind=daily&' + query)
            assert shared.status_code == 200 and shared.json()['puzzle']['id'] == future_id
    Clock.instant = datetime(2027, 7, 1, tzinfo=TZ)
    assert client.get('/api/daily').status_code == 404
    assert server.valid_daily_puzzle_ids('2027-07-01') == set()
    for iso in ('2027-01-14', '2027-01-15', '2027-06-30'):
        assert client.get('/api/daily?daily_date=' + iso).json()['dailyDate'] == iso

fall = datetime(2026, 10, 25, tzinfo=TZ)
assert (next_midnight(fall).timestamp() - fall.timestamp()) == 25 * 3600
spring = datetime(2027, 3, 28, tzinfo=TZ)
assert (next_midnight(spring).timestamp() - spring.timestamp()) == 23 * 3600
print(f'PASS: 266 ASGI dates ({source_kind} continuation), midnight/DST/end, history and privacy')
