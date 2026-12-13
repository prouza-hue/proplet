"""Prevent publishing other boards than the ones solved and reviewed."""
import gzip
import json
from pathlib import Path

from tools.free_expansion.verify import identity
from tools.gen5.catalog import digest
from tools.winter.catalog import DIFFICULTIES, INITIAL, OUTPUT, ROOT

read = lambda path: json.loads(Path(path).read_bytes())
receipt = read(OUTPUT/'verification.json')
initial = read(ROOT/'public/puzzles.json')
bootstrap = read(ROOT/'public/puzzles-bootstrap.json')
scheduled = read(ROOT/'data/rolling_content_gen6.json')
source = read(OUTPUT/'production-boundaries.json')
release = initial['freeWinterRelease']
assert receipt['allPassed'] is True and receipt['editorialApproved'] is True
assert receipt['independentCovers']==570 and len(receipt['proofs'])==570
assert release['totalNewLevels']==440 and release['newLevelCounts']==INITIAL
assert release==bootstrap['freeWinterRelease']
assert release['manufacturedContentHash']==receipt['contentHash']==source['manufacturedContentHash']
with gzip.open(OUTPUT/'manufacture.json.gz','rb') as f:
    boards = json.load(f)
assert digest(boards)==receipt['contentHash']
proofs = {ident: grid for ident,grid,candidates in receipt['proofs']}
assert len(proofs)==len(boards)==570
weekly = {b['id']:b for group in scheduled['puzzles'].values() for b in group}
added = {d:[] for d in DIFFICULTIES}
for week in scheduled['batches']:
    if '2026-12-21' <= week['availableFrom'] <= '2027-02-22':
        for row in week['levels'][5:]:
            added[row['difficulty']].append(weekly[row['id']])
published = []
index = 0
for d in DIFFICULTIES:
    before = source['counts'][d]
    assert digest(initial['free'][d][:before])==source['free'][d]
    new = initial['free'][d][before:before+INITIAL[d]]
    assert [b['id'] for b in new]==[b['id'] for b in bootstrap['free'][d][before:before+INITIAL[d]]]
    published.extend(new)
    for runtime in new+added[d]:
        manufactured = boards[index]
        index += 1
        assert 'manufacture' not in runtime['meta']
        assert runtime['meta']['level']==manufactured['meta']['level']
        assert runtime['difficulty']==manufactured['difficulty']==d
        assert identity(runtime)==identity(manufactured)==proofs[manufactured['id']]
assert index==len(boards) and digest(published)==release['releasedContentHash']
print('PASS: identical reviewed grids, solutions and levels for 440 permanent and 130 weekly additions')
