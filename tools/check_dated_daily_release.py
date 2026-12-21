"""Fail a release build on unpublished Daily content or manifest drift."""
from pathlib import Path
import hashlib
import json
import os
import sys
from datetime import date, timedelta
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from backend.dated_daily import assert_no_private_payload
from backend.daily_extension import KEY_NAME, SEALED, load_bank


def verify_extension(pack, spec):
    first = date.fromisoformat(spec['first'])
    rows = []
    for i in range(spec['newDays']):
        day = first + timedelta(days=i)
        iso = day.isoformat()
        binding = pack.published_binding(iso)
        puzzle = pack.puzzle_by_id(binding.puzzle_id, today=day)
        difficulty = ('easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard')[day.weekday()]
        if (puzzle['difficulty'] != difficulty or puzzle['id'] != 'g6-d-' + day.strftime('%Y%m%d')
                or puzzle['meta']['releaseCandidate'] or puzzle['meta']['dailyDate'] != iso):
            raise ValueError(f'Unexpected Daily slot: {iso}')
        rows.append(dict(dailyDate=iso, difficulty=difficulty, bankVersion=binding.bank_version,
                         challengeKey='daily:' + iso, contentHash=binding.content_hash,
                         profileOrdinal=puzzle['meta']['manufacture']['profileOrdinal'],
                         puzzleId=binding.puzzle_id))
    digest = hashlib.sha256(json.dumps(rows, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    if digest != spec['bindingsHash'] or rows[-1]['dailyDate'] != pack.active_until.isoformat():
        raise ValueError('Daily bindings differ from the approved continuation')


def check():
    production = os.environ.get('VERCEL_ENV') == 'production'
    pack = load_bank(ROOT/'data/daily_gen6_private.json', required=production)
    manifest = json.loads((ROOT/'content/generation-manifest.json').read_bytes())
    spec = manifest['provenance']['dailyGen6Extension']
    sealed = (ROOT/'data'/SEALED).read_bytes()
    record = next(r for r in manifest['runtimeArtifacts'] if r['path'] == 'data/' + SEALED)
    if hashlib.sha256(sealed).hexdigest() != record['sha256']:
        raise ValueError('Sealed Daily artifact drift')
    public=json.loads((ROOT/'public/puzzles.json').read_text())
    marker=public.get('datedDaily') or {}
    assert marker.get('cutover')==pack.cutover.isoformat()
    if marker.get('activeUntil') != spec['last']:
        raise ValueError('Public Daily calendar drift')
    if production or os.environ.get(KEY_NAME):
        verify_extension(pack, spec)
        if marker['activeUntil'] != pack.active_until.isoformat():
            raise ValueError('Production Daily calendar drift')
    else:
        # Public CI and previews cannot access unreleased solutions.
        assert pack.active_until + timedelta(days=1) == date.fromisoformat(spec['first'])
    assert 'PROPLET_DATED_DAILY_ENABLED' in (ROOT/'vercel.json').read_text()
    assert not (ROOT/'public/data/daily_gen6_private.json').exists()
    assert not list((ROOT/'public').rglob(SEALED))
    proof=assert_no_private_payload(ROOT/'public',pack)
    print(json.dumps({'datedDailyCount':len(pack._bindings),'cutover':pack.cutover.isoformat(),'activeUntil':pack.active_until.isoformat(),'staticScan':proof},sort_keys=True))

if __name__=='__main__':check()
