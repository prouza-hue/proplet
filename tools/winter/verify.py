"""Audit every winter puzzle against pre-integration history, independently solve it."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from itertools import combinations
import gzip
import json

from tools.free_expansion.verify import verify_one, initialize
from tools.gen5.catalog import digest, norm, tier_mix_ok
from tools.gen5.validation import structural, geometry_errors
from tools.daily_specials.core import transformed_hash
from tools.measure_gen4_ambiguity import board_metrics
from .catalog import (BUILD, OUTPUT, DIFFICULTIES, SERIES, ExpansionCatalog,
                      counts, profile_for, difficulty_prefixes)
from .editorial import EXCLUDED, SEPARATE, overlaps, schedule
from . import mk


def check(ok, *info):
    if not ok:
        raise ValueError(info)


class GridIndex:
    """Compare occupied letters in all eight orientations, including unequal masks."""
    def __init__(self):
        self.by_cell = defaultdict(list)
        self.sizes = {}

    def add(self, b):
        r,c = b['rows'],b['cols']
        key = b['id']
        if key in self.sizes:
            return
        self.sizes[key] = len(b['mask'])
        for i in b['mask']:
            self.by_cell[r,c,i,b['letters'][i]].append(key)

    def verify(self,b):
        for flip in range(2):
            for turn in range(4):
                common = Counter()
                for i in b['mask']:
                    r,c = b['rows'],b['cols']
                    y,x = divmod(i,c)
                    if flip:
                        x = c-1-x
                    for _ in range(turn):
                        y,x,r,c = x,r-1-y,c,r
                    common.update(self.by_cell.get((r,c,y*c+x,b['letters'][i]),()))
                for other,n in common.items():
                    check(n < .85*max(len(b['mask']),self.sizes[other]), 'similar grid',other,b['id'])
        self.add(b)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--reviewed',action='store_true',help='Confirm separate Czech editorial pass')
    args = parser.parse_args()
    c = ExpansionCatalog()
    solver = c.solver()
    grid = GridIndex()
    for rec in c.inventory.values():
        grid.add(rec['board'])
    for b in c.extra_boards:
        grid.add(b)
    expected = counts()
    check(len(solver.words)==103837,'changed recognizer')
    batches = {d:json.loads((BUILD/(d+'.json')).read_bytes()) for d in DIFFICULTIES}
    boards = sum(batches.values(),[])
    originals = {b['id']:c.words(b) for row in c.history.values() for b in row}
    weeks = [set() for _ in list(schedule('easy'))]
    for d, group in batches.items():
        for week,(old,added) in zip(weeks,schedule(d)):
            for targets in [originals[k] for k in old] + [c.words(group[i]) for i in added]:
                check(not targets & week, 'repeat within Monday',d,targets & week)
                week.update(targets)
    signature = digest(boards)
    prefixes = difficulty_prefixes(c)
    uses = Counter()
    seen = set(c.historical_shapes)
    stats = {}
    print('Checking',len(boards),'boards against',len(c.historical_ids),'IDs',flush=True)
    for d, group in batches.items():
        check(len(group)==expected[d],d,len(group),expected[d])
        history = list(c.history[d])
        ledger = Counter()
        pairs = set()
        for i,adjacent in overlaps(c,d,group):
            check(not c.words(group[i]) & adjacent,d,i,'weekly exposure')
        for n,b in enumerate(group,1):
            ident = b['id']
            meta = b['meta']
            info = meta['manufacture']
            ws = c.words(b)
            check(ident==f'{SERIES}-{d}-{n:03d}' and ident not in c.historical_ids,ident)
            check(info['profileOrdinal']==n and meta['level']==c.last_level[d]+n,ident,'order')
            check(info['lexiconSha256']==c.lexicon_hash,ident,'lexicon')
            check(not ws & EXCLUDED,ident,'editorial',ws & EXCLUDED)
            check(not any(set(pair)<=ws for pair in SEPARATE),ident,'related targets')
            profile = profile_for(c,d,n)
            check(not geometry_errors(structural(b),profile),ident,'geometry')
            check(ws <= set(c.eligible(d)) and tier_mix_ok(list(ws),c.entries,profile['policy']),ident,'tiers')
            check(len({c.entries[w].get('family') or w for w in ws})==len(ws),ident,'family')
            check(len({c.entries[w].get('capacity_topic') for w in ws}) >= min(3,len(ws)),ident,'topics')
            forbidden = set().union(*(c.words(v) for v in history[-profile['cooldown']:]))
            forbidden.update(w for w,count in ledger.items() if count>=profile['new_word_cap'])
            for word in ws:
                check(not c.variants[word] & (forbidden | (ws-{word})),ident,'cooldown/variant',word)
            shape = transformed_hash(b)
            check(shape not in seen and not c.neighbour(b),ident,'similar targets or symmetry')
            seen.add(shape)
            c.index(b)
            grid.verify(b)
            if d == 'mozkokalypsa':
                mk.validate(b,history,c)
                current = set(combinations(sorted(ws),2))
                check(not pairs & current,ident,'repeated pair',pairs & current)
                pairs |= current
                evidence = info['mk']
                options = [opt for opt in evidence['candidateOptions'] if opt['endgameFloor'] is not False]
                best = max(options,key=lambda o:o['selectionScore'])
                chosen = digest({k:b[k] for k in ('rows','cols','mask','letters','answers','lengths')})
                check(best['contentHash']==chosen and best['selectionScore']==evidence['selectionScore'],ident,'selection')
            else:
                score = board_metrics(b,prefixes,4)['localAmbiguityScore']
                check(profile['ambiguity'][0]<=score<=profile['ambiguity'][1],ident,'difficulty')
            proof = info['verification']
            check(proof['status']=='unique' and proof['targetPathsUnique'] and proof['dictionaryHash']==solver.hash,ident,'first proof')
            history.append(b)
            ledger.update(ws)
            uses.update(ws)
        stats[d] = dict(count=len(group),slots=ledger.total(),distinct=len(ledger),peak=max(ledger.values()),
                        newVocabulary=len(set(ledger)&c.winter),octets=sum(len(w)==8 for w in ledger))
        print(d,stats[d],flush=True)
    check(max(uses.values())<=5,'global cap')
    check(stats['mozkokalypsa']['octets'] >= 618,'insufficient diversity')
    proofs = []
    with ProcessPoolExecutor(max_workers=6,initializer=initialize,initargs=(solver.words,)) as pool:
        for b,row in zip(boards,pool.map(verify_one,boards,chunksize=4)):
            p = row['proof']
            check(p['status']=='unique' and p['targetPathsUnique'] and p['uniqueCoverMatchesTargets']
                  and p['candidateCount']==b['meta']['manufacture']['verification']['candidateCount'],b['id'],p)
            proofs.append([b['id'],row['contentHash'],p['candidateCount']])
    check(signature==digest(boards) and len(proofs)==len(boards),'audit count')
    payload = dict(allPassed=True,editorialApproved=args.reviewed,contentHash=signature,
                   source='ce10e54e5e39566718c913b70522f1c0c91a9077',stats=stats,
                   dictionaryHash=solver.hash,dictionarySize=len(solver.words),lexiconHash=c.lexicon_hash,
                   independentCovers=len(proofs),historicalIds=len(c.historical_ids),
                   editedBoards=json.loads((BUILD/'edits.json').read_bytes()),
                   usedNewWords=len(set(uses)&c.winter),distinctWords=len(uses),peak=max(uses.values()),
                   proofColumns=['manufacturingId','gridAndAnswersHash','candidateCount'],proofs=proofs)
    (OUTPUT/'verification.json').write_bytes((json.dumps(payload,ensure_ascii=False,indent=2)+'\n').encode())
    raw = json.dumps(boards,ensure_ascii=False,separators=(',',':')).encode()
    (OUTPUT/'manufacture.json.gz').write_bytes(gzip.compress(raw,compresslevel=9,mtime=0))
    print('Independent covers',len(proofs),'total vocabulary',len(uses),'new vocabulary',payload['usedNewWords'])


if __name__ == '__main__':
    main()
