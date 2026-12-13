"""Produce a reproducible winter MK batch against the pre-integration bank."""
from concurrent.futures import ProcessPoolExecutor, as_completed
from collections import Counter
import json
import random
import time

from tools.gen5.validation import Solver, structural
from tools.measure_gen4_ambiguity import board_metrics
from .catalog import (ExpansionCatalog, ExpansionExposure, BATCH, BUILD, SEED, SERIES,
                      difficulty_prefixes, counts)
from .manufacture import accept, save
from . import mk


def _init(words, vocabulary, ambiguity):
    global solver, entries, prefixes
    solver = Solver(words)
    entries = vocabulary
    prefixes = ambiguity


def _produce(ordinal, words, index, geometry, lexicon, start, generation, offset):
    seed = SEED + 500000 + ordinal*100 + offset
    board = mk.generate(words,index,geometry,solver,entries,random.Random(seed),
                        ordinal,time.monotonic()+45)
    if not board:
        return None
    proof = solver.verify(board, seconds=15,node_limit=2000000)
    if proof['status']!='unique' or not proof['targetPathsUnique']:
        raise ValueError(f'Unverified selection {ordinal}: {proof}')
    ambiguity = board_metrics(board,prefixes,4)
    manufacture = board['meta']['manufacture']
    board['id'] = f'{SERIES}-{mk.MK}-{ordinal:03d}'
    board['meta'] = dict(level=start+ordinal,contentGeneration=generation,
        generatorGeneration=6,generationKey=BATCH,releaseBatch=BATCH,lexiconVersion=3,
        geometryProfile=mk.profile(ordinal)['geometry_profile'],releaseCandidate=True,
        editorialStatus='pending-board-composition-review',
        manufacture=dict(seed=seed,attempt=offset+1,profileOrdinal=ordinal,geometry=structural(board),
                         ambiguity=ambiguity,verification=proof,lexiconSha256=lexicon,**manufacture))
    return board


def main():
    BUILD.mkdir(exist_ok=True)
    t = time.monotonic()
    bank = ExpansionCatalog()
    history = bank.history[mk.MK]
    count = counts()[mk.MK]
    words = mk.plan_words(bank,count,SEED)
    layouts = mk.plan_layouts(history,count,SEED)
    if len({w for row in words for w in row if len(w)==8}) < 343*count/100:
        raise ValueError('Insufficient breadth in long MK words')
    save(BUILD/'mk-words.json',words)
    print('MK plan',count,'different words',Counter(len(w) for w in {w for row in words for w in row}), flush=True)
    ledger = ExpansionExposure(bank)
    ids = set(bank.historical_ids)
    shapes = set(bank.historical_shapes)
    wordsets = set(bank.historical_words_hashes)
    accepted = []
    output = BUILD/(mk.MK+'.json')
    partial = BUILD/'mk-selected'
    partial.mkdir(exist_ok=True)

    def verify(board,n):
        if (board['meta']['manufacture']['lexiconSha256']!=bank.lexicon_hash
                or set(words[n-1])!=bank.words(board)):
            raise ValueError(f'MK lexicon or word plan changed at {n}')
        mk.validate(board,history+accepted,bank)
        accept(bank,None,ledger,board,n,ids,wordsets,shapes,full=False)
        accepted.append(board)

    pending = {}
    # Reuse the reviewed alternatives for groups where the initial tiling
    # offered too few unambiguous or sufficiently strong endgames. Each pair
    # contains (tiling index, seed offset). All still pass full search.
    alternate = {
        6:(117,11), 9:(51,1), 51:(78,0), 59:(47,0), 66:(89,1),
        67:(48,0), 71:(90,1), 86:(93,11), 100:(136,4), 102:(49,0),
        151:(118,5), 166:(94,1), 172:(50,0),
    }
    unavailable = set(layouts) | {i for i,_ in alternate.values()}
    for n in range(1,count+1):
        p = partial/f'{n:03}.json'
        if p.exists():
            cached = json.loads(p.read_bytes())
            if bank.words(cached)==set(words[n-1]):
                pending[n] = cached
                unavailable.add(cached['meta']['manufacture']['mk']['selectedPlacement']['geometryPoolIndex'])

    def spare(n):
        for i,layout in enumerate(mk.pool()):
            if layout['constructionProfile']==mk.name(n) and i not in unavailable:
                unavailable.add(i)
                return i
        raise ValueError(f'No unused geometry left for {mk.name(n)}')

    def flush():
        before = len(accepted)
        while len(accepted)+1 in pending:
            n = len(accepted)+1
            verify(pending.pop(n),n)
        if len(accepted)>before:
            save(output,accepted)
            print('MK verified',len(accepted),'of',count,'elapsed',round(time.monotonic()-t,1),flush=True)

    flush()
    with ProcessPoolExecutor(max_workers=5, initializer=_init,
                             initargs=(bank.solver().words,mk.eligible(bank),difficulty_prefixes(bank))) as pool:
        for attempt in range(6):
            jobs = {}
            for n in range(len(accepted)+1,count+1):
                if n in pending:
                    continue
                i,offset = alternate.get(n,(layouts[n-1],0))
                if attempt:
                    i = spare(n)
                jobs[pool.submit(_produce,n,words[n-1],i,mk.pool()[i],bank.lexicon_hash,
                                 bank.last_level[mk.MK],bank.free_generation,offset+attempt)] = n
            for f in as_completed(jobs):
                n = jobs[f]
                board = f.result()
                if not board:
                    print('Failed MK placement',n,attempt,flush=True)
                    continue
                save(partial/f'{n:03}.json',board)
                pending[n] = board
                flush()
            if len(accepted)==count:
                break
    if len(accepted)!=count:
        raise ValueError(f'MK search incomplete after {len(accepted)}')


if __name__ == '__main__':
    main()
