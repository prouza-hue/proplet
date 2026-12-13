"""Shared consistency checks and bounded parallel search for the first five rows."""
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
import json
import random
import time

from tools.free_expansion.manufacture import composition_errors
from tools.gen5.catalog import choose_words, digest, tier_mix_ok
from tools.gen5.geometry import build
from tools.gen5.validation import structural, geometry_errors, BudgetExceeded
from tools.measure_gen4_ambiguity import board_metrics
from tools.daily_specials.core import transformed_hash
from .catalog import (ExpansionCatalog, ExpansionExposure, BATCH, BUILD, DIFFICULTIES,
                      SERIES, SEED, counts, difficulty_prefixes, profile_for)


def accept(catalog, solver, exposure, board, ordinal, ids, wordsets, shapes, full=True, *, expected_id=None):
    d = board['difficulty']
    profile = profile_for(catalog,d,ordinal)
    if expected_id is None:
        expected_id = f'{SERIES}-{d}-{ordinal:03d}'
    if board['id'] != expected_id or board['id'] in ids:
        raise ValueError('ID/order')
    if (board['meta']['level'] != catalog.last_level[d]+ordinal
            or board['meta']['contentGeneration'] != catalog.free_generation):
        raise ValueError('Runtime generation/level')
    words = catalog.words(board)
    errors = geometry_errors(structural(board),profile) + composition_errors(catalog,words)
    if not words <= set(catalog.eligible(d)) or words & exposure.forbidden(d):
        errors.append('vocabulary/cooldown/cap')
    if not tier_mix_ok(list(words),catalog.entries,profile['policy']):
        errors.append('tier-mix')
    if digest(sorted(words)) in wordsets or catalog.neighbour(board):
        errors.append('near-identical-targets')
    shape = transformed_hash(board)
    if shape in shapes:
        errors.append('symmetry-content-repeat')
    if errors:
        raise ValueError(','.join(errors))
    if full:
        score = board_metrics(board,difficulty_prefixes(catalog),4)['localAmbiguityScore']
        if d != 'mozkokalypsa' and not profile['ambiguity'][0] <= score <= profile['ambiguity'][1]:
            raise ValueError('Independent ambiguity band')
        proof = solver.verify(board,seconds=15,node_limit=2000000)
        if proof['status']!='unique' or not proof['targetPathsUnique']:
            raise ValueError('Independent proof: '+proof['status'])
    ids.add(board['id'])
    wordsets.add(digest(sorted(words)))
    shapes.add(shape)
    catalog.index(board)
    exposure.add(board)


def initialize():
    global bank, verifier, prefixes
    bank = ExpansionCatalog()
    verifier = bank.solver()
    prefixes = difficulty_prefixes(bank)


def generate(d, ordinal, offset, snapshot):
    ledger = ExpansionExposure(bank)
    ledger.recent[d].extend(snapshot[0])
    ledger.global_new.update(snapshot[1])
    ledger.new[d].update(snapshot[2])
    profile = profile_for(bank,d,ordinal)
    saved = bank.profiles[d]
    bank.profiles[d] = profile
    seed = SEED + DIFFICULTIES.index(d)*100000 + ordinal*100 + offset
    rng = random.Random(seed)
    rejects = Counter()
    deadline = time.monotonic()+35
    try:
        for attempt in range(1,1201):
            if time.monotonic() > deadline-.2:
                break
            words = choose_words(bank,ledger,d,rng)
            themes = Counter(bank.entries[w]['capacity_topic'] for w in words)
            if (composition_errors(bank,words) or max(themes.values())>3
                    or len(themes)<min(5,len(words)-1)):
                continue
            b = build(words,d,profile,rng,deadline,rejects)
            if not b or bank.neighbour(b):
                continue
            metrics = structural(b)
            if geometry_errors(metrics,profile):
                continue
            ambiguity = board_metrics(b,prefixes,4)
            if not profile['ambiguity'][0] <= ambiguity['localAmbiguityScore'] <= profile['ambiguity'][1]:
                continue
            proof = verifier.verify(b,seconds=12,node_limit=2000000)
            if proof['status']!='unique' or not proof['targetPathsUnique']:
                continue
            b['id'] = f'{SERIES}-{d}-{ordinal:03d}'
            b['meta'] = dict(level=bank.last_level[d]+ordinal,contentGeneration=bank.free_generation,
                generatorGeneration=6,generationKey=BATCH,releaseBatch=BATCH,lexiconVersion=3,
                geometryProfile=profile['geometry_profile'],releaseCandidate=True,
                editorialStatus='pending-board-composition-review',
                manufacture=dict(seed=seed,attempt=attempt,profileOrdinal=ordinal,geometry=metrics,
                                 ambiguity=ambiguity,verification=proof,lexiconSha256=bank.lexicon_hash))
            return b
    except BudgetExceeded:
        pass
    finally:
        bank.profiles[d] = saved


def save(path, boards):
    tmp = path.with_suffix('.tmp')
    tmp.write_bytes(json.dumps(boards,ensure_ascii=False,separators=(',',':')).encode())
    tmp.replace(path)


def main():
    BUILD.mkdir(exist_ok=True)
    catalog = ExpansionCatalog()
    ledger = ExpansionExposure(catalog)
    goal = counts()
    ds = DIFFICULTIES[:-1]
    ids = set(catalog.historical_ids)
    shapes = set(catalog.historical_shapes)
    words = set(catalog.historical_words_hashes)
    sets = {d:[] for d in ds}
    paths = {d:BUILD/(d+'.json') for d in ds}
    for d in ds:
        if paths[d].exists():
            for board in json.loads(paths[d].read_bytes()):
                if board['meta']['manufacture']['lexiconSha256'] != catalog.lexicon_hash:
                    raise ValueError('Lexicon drift')
                accept(catalog,None,ledger,board,len(sets[d])+1,ids,words,shapes,full=False)
                sets[d].append(board)
    offsets = Counter()
    print('Start',goal,len(catalog.winter),flush=True)
    with ProcessPoolExecutor(max_workers=5,initializer=initialize) as pool:
        while any(len(sets[d])<goal[d] for d in ds):
            jobs = []
            for d in ds:
                first = len(sets[d])+1
                snapshot = (ledger.recent[d][-min(len(sets[d]),24):] if sets[d] else [],
                            ledger.global_new.copy(),ledger.new[d].copy())
                for i in range(first,min(first+(2 if d=='hardcore' else 3 if d=='mozkomor' else 1),goal[d]+1)):
                    if offsets[d,i]>=98:
                        raise ValueError((d,i,'budget'))
                    jobs.append((d,i,pool.submit(generate,d,i,offsets[d,i],snapshot)))
                    offsets[d,i]+=1
            for d,i,job in jobs:
                board = job.result()
                if board is None or i!=len(sets[d])+1:
                    continue
                try:
                    accept(catalog,None,ledger,board,i,ids,words,shapes,full=False)
                except ValueError as error:
                    if str(error) not in ('vocabulary/cooldown/cap','near-identical-targets'):
                        raise
                    continue
                sets[d].append(board)
                save(paths[d],sets[d])
                if i%10==0 or i==goal[d]:
                    print(d,i,flush=True)


if __name__ == '__main__':
    main()
