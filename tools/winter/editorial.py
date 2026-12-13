"""Resolve winter editorial exclusions by re-solving the whole affected board."""
from collections import Counter
from copy import deepcopy
import json
import random

from tools.gen5.catalog import digest, norm
from tools.measure_gen4_ambiguity import board_metrics
from .catalog import BUILD, DIFFICULTIES, ExpansionCatalog, ExpansionExposure, INITIAL, WEEKLY, plan
from . import manufacture

# Edition-only target decisions. Keep old results and playable bonus words intact.
EXCLUDED = set("""
sperma spermie orgasmus styk lesbička vražda popravčí atentát zabití zabitý šikana
otroctví otrok smrt sebevražda nebožtík nekrolog doživotí ubožák bezdomovec
pistol pistole kappa gloria oxford
""".split())


# Separate close relatives that had different historical family identifiers.
SEPARATE = (('gymnastika','gymnastka'), ('svítidlo','svítání'),
            ('knihař','knihovnice'), ('rozehrát','rozehrávač'), ('světluška','světlík'))


def schedule(d):
    """Interleave the first five reserved puzzles in the same difficulty."""
    ordinal = INITIAL[d]
    for b in plan():
        old = [x['id'] for x in b['levels'][:5] if x['difficulty'] == d]
        added = list(range(ordinal,ordinal+WEEKLY[d]-len(old)))
        ordinal += len(added)
        yield old,added


def overlaps(c, d, boards):
    """Check both the permanent row and the order inside weekly discovery."""
    targets = {b['id']:c.words(b) for b in c.history[d]}
    seq = []
    for old,added in schedule(d):
        seq.extend((None,targets[ident]) for ident in old)
        seq.extend((i,c.words(boards[i])) for i in added)
    for pos,(i,ws) in enumerate(seq):
        if i is not None:
            yield i,set().union(*(v for j,v in seq[max(0,pos-4):pos+5] if j is None))


def reletter(c, b, d, i, blocked, avoid, ledger):
    """Keep good paths, lengths, tiers and all unaffected words wherever possible."""
    profile = manufacture.profile_for(c,d,i+1)
    rng = random.Random(manufacture.SEED + 710000 + DIFFICULTIES.index(d)*1000+i)
    avoid = avoid | ledger.forbidden(d) | c.words(b)
    for w in list(avoid):
        avoid.update(c.variants.get(w,(w,)))
    candidates = c.eligible(d)
    replacements = {}
    for w in sorted(blocked):
        choices = [x for x in candidates if x not in avoid and len(w)==len(x)
                   and c.entries[x]['tier']==c.entries[w]['tier']]
        if not choices:
            return None
        rng.shuffle(choices)
        choices.sort(key=lambda x:(ledger.new[d][x],ledger.global_new[x],c.counts[d][x]))
        replacements[w] = choices
    for attempt in range(160):
        new = deepcopy(b)
        for a in new['answers']:
            old = norm(a['word'])
            if old in replacements:
                candidates = replacements[old]
                word = candidates[attempt%len(candidates)].upper()
                a['word'] = word
                for cell,letter in zip(a['path'],word):
                    new['letters'][cell] = letter
        ws = c.words(new)
        topics = Counter(c.entries[w]['capacity_topic'] for w in ws)
        if (len(ws)!=len(new['answers']) or manufacture.composition_errors(c,ws)
                or max(topics.values())>3 or len(topics)<min(5,len(ws)-1) or c.neighbour(new)):
            continue
        ambiguity = board_metrics(new,manufacture.prefixes,4)
        if not profile['ambiguity'][0]<=ambiguity['localAmbiguityScore']<=profile['ambiguity'][1]:
            continue
        proof = manufacture.verifier.verify(new,seconds=12,node_limit=2000000)
        if proof['status']=='unique' and proof['targetPathsUnique']:
            new['meta']['manufacture'].update(ambiguity=ambiguity,verification=proof,
                                               previousBoardHash=digest(b))
            return new
    return None


def main():
    c = ExpansionCatalog()
    manufacture.bank = c
    manufacture.prefixes = manufacture.difficulty_prefixes(c)
    manufacture.verifier = c.solver()
    ds = DIFFICULTIES[:-1]
    bank = {d:json.loads((BUILD/(d+'.json')).read_bytes()) for d in ds}
    c.exclusions.update(EXCLUDED)
    # Check exposure on both sides of each replacement. Do not shift later slots.
    receipt = BUILD/'edits.json'
    changed = json.loads(receipt.read_bytes()) if receipt.exists() else []
    # The original five keep their IDs. Reserve the four pre-verified MK places
    # before filling any other row, so no target reappears within a Monday.
    mk_words = json.loads((BUILD/'mk-words.json').read_bytes())
    original = {b['id']:c.words(b) for row in c.history.values() for b in row}
    used = []
    for j,batch in enumerate(plan()):
        start = INITIAL['mozkokalypsa']+4*j
        fixed = [original[x['id']] for x in batch['levels'][:5]]+mk_words[start:start+4]
        used.append(set().union(*fixed))

    for d,boards in bank.items():
        reserved = dict(overlaps(c,d,boards))
        week = {i:j for j,(_,added) in enumerate(schedule(d)) for i in added}
        for i,b in enumerate(boards):
            if i in week:
                extra = used[week[i]]
                reserved.setdefault(i,set()).update(extra)
                for w in extra:
                    reserved[i].update(c.variants.get(w,(w,)))
            blocked = c.words(b) & (EXCLUDED | reserved.get(i,set()))
            for left,right in SEPARATE:
                if {left,right} <= c.words(b):
                    blocked.add(right)
            if not blocked:
                if i in week:
                    used[week[i]].update(c.words(b))
                continue
            ledger = ExpansionExposure(c,[p for row in bank.values() for p in row if p is not b])
            recent = [c.words(p) for p in c.history[d]+boards[:i]][-12:]
            recent += [c.words(p) for p in boards[i+1:i+13]]
            avoid = set().union(*recent) | reserved.get(i,set())
            replacement = reletter(c,b,d,i,blocked,avoid,ledger)
            for seed in range(50,99):
                if replacement:
                    break
                replacement = manufacture.generate(d,i+1,seed,([avoid],ledger.global_new,ledger.new[d]))
                if replacement:
                    break
            else:
                raise ValueError('Unresolved editorial repair: '+b['id'])
            boards[i] = replacement
            if i in week:
                used[week[i]].update(c.words(replacement))
            if b['id'] not in changed:
                changed.append(b['id'])
            print(b['id'], sorted(blocked),'replaced',flush=True)
        manufacture.save(BUILD/(d+'.json'),boards)
    (BUILD/'edits.json').write_text(json.dumps(changed),encoding='utf8')


if __name__ == '__main__':
    main()
