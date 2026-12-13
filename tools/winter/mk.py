"""Winter MK manufacture. Reuse the pinned MK100 profiles and editorial rules.

Geometry, word planning and placement are separate deterministic stages. This
avoids stale parallel exposure snapshots and allows parallel exact-cover search.
"""
from collections import Counter, defaultdict
from functools import lru_cache
import hashlib
import json
import random
import time

from tools.gen5.catalog import digest, norm
from tools.gen5.validation import structural, geometry_errors, neighbours, path_metrics
from tools.mozkokalypsa_lab import board_from_paths, residual_metrics
from tools.free_expansion.mk_inputs.mk100_endgame import endgame_metrics
from tools.daily_specials.core import weave
from tools.free_expansion.mk import (
    INPUTS, SOURCE_HASHES, SOURCE_COMMIT, WAVE, SHAPE, PROFILE_TIERS, PROFILE_VERSION,
    POLARIZING_CAP, TARGETED as FIRST_HUNDRED, canonical_tiling, variant_group,
    eligible as base_eligible, profile, name, transform_path, endgame_meets_floor,
)

TARGETED = FIRST_HUNDRED | {i+100 for i in FIRST_HUNDRED if i <= 80}
MK = 'mozkokalypsa'

# The first deterministic pass was read in full. Retain the local edits as
# same-tier, same-length substitutions and verify the whole sequence again.
EDITORIAL = [
    (14, 'atentát', 'měřítko'),
    (16, 'zabití', 'glóbus'),
    (20, 'otroctví', 'festival'),
    (20, 'deprese', 'evoluce'),
    (22, 'trauma', 'chřest'),
    (29, 'spermie', 'doprava'),
    (37, 'kouření', 'památka'),
    (55, 'sperma', 'buchta'),
    (61, 'ženská', 'gorila'),
    (67, 'piráti', 'jantar'),
    (84, 'ponížení', 'lednička'),
    (95, 'lesbička', 'přehrada'),
    (96, 'popravčí', 'teleskop'),
    (111, 'spermie', 'číslice'),
    (114, 'orgasmus', 'pianista'),
    (122, 'komunista', 'architekt'),
    (130, 'záchvat', 'družice'),
    (145, 'spínač', 'laguna'),
    (159, 'piráti', 'faraon'),
    (179, 'předehra', 'interiér'),
    (5, 'pistole', 'beruška'),
    (100, 'nekrolog', 'prstýnek'),
    (140, 'nebožtík', 'červenec'),
    (167, 'doživotí', 'jednička'),
    # Avoid duplicating one of the five already allocated weekly targets.
    (141, 'viola', 'sokol'),
    (144, 'věšák', 'kašna'),
    (149, 'šálek', 'javor'),
    (162, 'závit', 'záliv'),
    (170, 'daleký', 'housle'),
    (171, 'pařeniště', 'slunovrat'),
]
EXCLUDE = set('sperma spermie orgasmus styk lesbička vražda popravčí atentát zabití zabitý šikana otroctví otrok smrt sebevražda nebožtík nekrolog doživotí ubožák bezdomovec pistol kappa gloria oxford pistole'.split())


def _read_pinned(filename):
    # The original geometry manifests pinned Windows EOLs, the scripts pinned LF.
    raw = (INPUTS / filename).read_bytes().replace(b'\r\n', b'\n')
    if filename.startswith('geometry-'):
        raw = raw.replace(b'\n', b'\r\n')
    if hashlib.sha256(raw).hexdigest() != SOURCE_HASHES[filename]:
        raise ValueError(f'Changed pinned input {filename}')
    return raw


def _probe(paths):
    # Labels of the right lengths for structural checks before word placement.
    labels = ['x'*(n-1)+chr(97+i) for i,n in enumerate(SHAPE)]
    return board_from_paths(paths, labels, random.Random(0))


def _valid(paths, rules, settings):
    board = _probe(paths)
    metrics = structural(board)
    if geometry_errors(metrics, rules):
        return False
    turns = round(metrics['meanTurns'] * len(paths))
    w = weave(board)
    return (settings['totalMin'] <= turns <= settings['totalMax']
            and w['crossContacts'] >= settings['cross']
            and w['axisReentries'] >= settings['gaps']
            and w['neighborsMinimum'] >= settings['near']
            and w['minSeamCrossers'] >= 2)


def _rewire(paths, rules, rng):
    """Retile two touching answers with different, still disjoint cell sets.

    Enumerating every possible layout of the 100 cells is impractical. Here the
    search covers only the union of two words. Require two complete simple paths
    and validate all 14 paths together after every change, including their seams.
    """
    owner = {c:i for i,p in enumerate(paths) for c in p}
    pairs = sorted({(i,owner[j]) for c,i in owner.items()
                    for j in neighbours(c,10,10,owner) if i < owner[j]})
    rng.shuffle(pairs)
    for i,j in pairs:
        area = set(paths[i]+paths[j])
        adj = {c:neighbours(c,10,10,area) for c in area}
        # Disallow a new start facing an end (and vice versa) anywhere.
        old = [p for k,p in enumerate(paths) if k not in (i,j)]
        no_start = {c for p in old for c in neighbours(p[-1],10,10,area)}
        no_end = {c for p in old for c in neighbours(p[0],10,10,area)}

        def walk(mask,size):
            def grow(route):
                if len(route) == size:
                    if route[-1] in no_end:
                        return
                    turns,straight,curl = path_metrics(route,10)
                    if (rules['min_path_turns'] <= turns <= rules['max_path_turns']
                            and straight <= rules['max_path_straight_share']
                            and curl <= rules['max_curl_run']):
                        yield route
                    return
                for c in adj[route[-1]]:
                    if c in mask and c not in route:
                        yield from grow(route+[c])
            starts = sorted(mask - no_start)
            rng.shuffle(starts)
            for c in starts:
                yield from grow([c])

        old_sets = {frozenset(paths[i]), frozenset(paths[j])}
        for a in walk(area,len(paths[i])):
            if frozenset(a) in old_sets:
                continue
            for b in walk(area-set(a),len(paths[j])):
                if a[0] in adj[b[-1]] or a[-1] in adj[b[0]]:
                    continue
                candidate = paths.copy()
                candidate[i],candidate[j] = a,b
                yield candidate


@lru_cache(maxsize=1)
def pool():
    """Distinct tilings, including new rewirings for the frequently used main profile."""
    for filename in SOURCE_HASHES:
        _read_pinned(filename)
    manifest = json.loads(_read_pinned('geometry-production-v2.json'))
    rows = [json.loads(row) for row in _read_pinned('geometry-pool-v2.jsonl').splitlines()]
    if len(rows) != manifest['poolSize'] or len(rows) != 224:
        raise ValueError('Incomplete MK100 geometry pool')
    settings = {p['profile']:p['settings'] for p in manifest['profiles']}
    rules = {n:profile(WAVE.index(n)+1) for n in settings}
    result = []
    used = set()
    for i,r in enumerate(rows):
        n = r['constructionProfile']
        if _valid(r['paths'],rules[n],settings[n]):
            result.append(dict(r, sourcePoolIndex=i))
        used.add(canonical_tiling(_probe(r['paths'])))
    rng = random.Random(2026121301)
    # Spread the new pool across the old seeds, no repeated canonical tiling.
    parents = [r for r in result if r['constructionProfile']=='main']
    for _ in range(6):
        generation = []
        for parent in parents:
            for candidate in _rewire(parent['paths'],rules['main'],rng):
                key = canonical_tiling(_probe(candidate))
                if key in used or not _valid(candidate,rules['main'],settings['main']):
                    continue
                used.add(key)
                generation.append(dict(constructionProfile='main', paths=candidate,
                                       seed=parent['seed'], step=parent['step'],
                                       sourcePoolIndex=parent['sourcePoolIndex'], rewired=True))
                break
        result.extend(generation)
        parents = generation
    return result


def _tiling(paths):
    return canonical_tiling({'answers':[{'path':p} for p in paths]})


def plan_layouts(history, count, seed):
    """Use each tiling at most once in the entire edition, under D4 and path reversal."""
    past = Counter(canonical_tiling(b) for b in history)
    last = {canonical_tiling(b):i-len(history)+1 for i,b in enumerate(history)}
    rng = random.Random(seed)
    buckets = defaultdict(list)
    for i,layout in enumerate(pool()):
        key = _tiling(layout['paths'])
        buckets[layout['constructionProfile']].append(
            (past[key], last.get(key,-9999), rng.random(), i))
    # Prefer pools without reuse. Older layouts come last in every queue.
    for values in buckets.values():
        values.sort(reverse=True)
    order = [buckets[name(n)].pop()[-1] for n in range(1,count+1)]
    keys = [_tiling(pool()[i]['paths']) for i in order]
    if len(set(keys)) != count or set(keys[:7]) & set(map(canonical_tiling,history[-7:])):
        raise ValueError('MK geometry collision')
    return order


def eligible(catalog):
    if not hasattr(catalog,'mk_entries'):
        catalog.mk_entries = base_eligible(catalog)
    return catalog.mk_entries


def plan_words(catalog, count, seed):
    """Allocate scarce long words before filling short, plentiful buckets.

    Draw the next tier proportional to its remaining quota and its unsampled
    vocabulary. Avoid reusing pairs anywhere in the new edition, even across
    weekly boundaries. The full allocation is frozen before concurrent search.
    """
    from .catalog import ExpansionExposure
    from itertools import combinations
    rng = random.Random(seed)
    entries = eligible(catalog)
    variants = {w:variant_group(catalog,w) for w in entries}
    ledger = ExpansionExposure(catalog)
    prior = list(catalog.history[MK])
    old_groups = {variant_group(catalog,norm(a['word'])) for b in prior
                  if b['id'].startswith('g6-expansion-mozkokalypsa-') for a in b['answers']} - {None}
    pairs = set()
    plans = []
    for n in range(1, count+1):
        p = name(n)
        catalog.profiles[MK] = profile(n)
        blocked = ledger.forbidden(MK)
        recent = {catalog.entries.get(w,{}).get('family') for ws in ledger.recent[MK][-7:]
                  for w in ws} - {None}
        buckets = defaultdict(list)
        fresh = Counter()
        weights = {}
        for w,e in entries.items():
            if w in blocked or variants[w] in old_groups or e.get('family') in recent:
                continue
            key = len(w),e['tier']
            buckets[key].append(w)
            fresh[key] += not ledger.new[MK][w]
            weights[w] = (ledger.weight(MK,w) * (1 if not ledger.new[MK][w] else .02)
                          * (1+min(1.6,max(0,e['zipfEditorialProxy']-2.7)))
                          * (.35 if e['intentionalPolarizing'] else 1))
        for _ in range(250):
            remaining = Counter(PROFILE_TIERS[p])
            topics = Counter()
            families = set()
            chosen = []
            polar = 0
            for length in reversed(SHAPE):
                tiers = [tier for tier in remaining if remaining[tier]
                         and buckets[length,tier]]
                if not tiers:
                    break
                tier = rng.choices(tiers,weights=[
                    remaining[tier]*(1+fresh[length,tier])**.8 for tier in tiers])[0]
                options = []
                for word in buckets[length,tier]:
                    e = entries[word]
                    if (word in chosen or e.get('family') in families
                            or topics[e['editorialTopic']]>=3
                            or polar+int(e['intentionalPolarizing'])>POLARIZING_CAP[p]
                            or any(w in catalog.variants[word] or w in word or word in w
                                   or w[:5]==word[:5] or tuple(sorted([w,word])) in pairs for w in chosen)):
                        continue
                    options.append(word)
                if not options:
                    break
                w = rng.choices(options,weights=[
                    weights[word]/(1+topics[entries[word]['editorialTopic']])**1.9 for word in options])[0]
                chosen.append(w)
                e = entries[w]
                polar += int(e['intentionalPolarizing'])
                if e.get('family'):
                    families.add(e['family'])
                remaining[tier] -= 1
                topics[e['editorialTopic']] += 1
            if (len(chosen)==14 and len(topics)>=7 and sum(w in catalog.additions for w in chosen)>=6
                    and digest(sorted(chosen)) not in catalog.historical_words_hashes):
                break
        else:
            raise ValueError(f'No eligible MK word set at ordinal {n}')
        pairs.update(combinations(sorted(chosen),2))
        old_groups.update({variants[w] for w in chosen}-{None})
        ledger.add({'difficulty':MK,'answers':[{'word':w} for w in chosen]})
        plans.append(chosen)
    for n,old,new in EDITORIAL:
        if n>count:
            continue
        if len(old)!=len(new) or entries[old]['tier']!=entries[new]['tier']:
            raise ValueError('Editorial replacement changes the profile')
        row = plans[n-1]
        row[row.index(old)] = new
    ledger = ExpansionExposure(catalog)
    pairs.clear()
    for n,row in enumerate(plans,1):
        if set(row) & (EXCLUDE | ledger.forbidden(MK)):
            raise ValueError(f'Excluded or overused MK target at {n}')
        if pairs.intersection(combinations(sorted(row),2)):
            raise ValueError(f'Repeated pair after editing at {n}')
        pairs.update(combinations(sorted(row),2))
        ledger.add({'difficulty':MK,'answers':[{'word':w} for w in row]})
    from .catalog import INITIAL, WEEKLY, plan
    before = {b['id']:catalog.words(b) for row in catalog.history.values() for b in row}
    for j,batch in enumerate(plan()):
        assigned = set().union(*(before[r['id']] for r in batch['levels'][:5]))
        start = INITIAL[MK]+j*WEEKLY[MK]
        if any(assigned.intersection(row) for row in plans[start:start+WEEKLY[MK]]):
            raise ValueError(f'Coinciding weekly target in {batch["id"]}')
    return plans


def build(words,rng,index,geometry):
    variant=rng.randrange(8)
    paths=[transform_path(path,variant) for path in geometry['paths']]
    if rng.randrange(2):paths=[path[::-1] for path in paths]
    b=board_from_paths(paths,words,rng)
    b['difficulty']='mozkokalypsa'
    b['_mkPlacement']={'geometryPoolIndex':index,'geometrySeed':geometry.get('seed'),
                       'geometryStep':geometry.get('step'),'transform':variant,
                       'sourceCommit':SOURCE_COMMIT}
    return b


_NEIGHBOURS = {c:neighbours(c,10,10,range(100)) for c in range(100)}


def _ambiguous_endpoint(board):
    """Cheap proof of a second valid spelling. Full search still checks all survivors."""
    letters = board['letters']
    for a in board['answers']:
        p = a['path']
        for end,previous in ((p[0],p[1]),(p[-1],p[-2])):
            for c in _NEIGHBOURS[previous]:
                if c not in p and letters[c] == letters[end]:
                    return True
    return False


def generate(words,index,geometry,solver,entries,rng,ordinal,deadline):
    """Select 16/48 fully verified placements rather than the first solver pass."""
    p=profile(ordinal);n=name(ordinal);targeted=ordinal in TARGETED
    want=48 if targeted else 16
    rejects=Counter();options=[];attempts=0
    while time.monotonic()<deadline-.05:
        attempts+=1
        if attempts>6000 and not options:
            return None
        b=build(words,rng,index,geometry)
        if _ambiguous_endpoint(b):
            rejects['alternative_endpoint']+=1
            continue
        if geometry_errors(structural(b),p):rejects['geometry']+=1;continue
        proof=solver.verify(b,seconds=min(5,max(.01,deadline-time.monotonic())),node_limit=1000000)
        if proof['status']!='unique' or not proof['targetPathsUnique']:
            rejects['solver_'+proof['status'] if proof['targetPathsUnique'] else 'target_paths']+=1
            continue
        pressure=residual_metrics(b,solver.prefixes)
        interweave=weave(b)
        ending=endgame_metrics(b,solver.prefixes,entries,seed=2026110201+ordinal,random_orders=6) if targeted else None
        if n=='relief':score=-pressure['selectionScore']+.04*interweave['crossContacts']
        elif n=='main':score=pressure['selectionScore']+.08*interweave['crossContacts']+.2*interweave['axisReentries']
        else:score=pressure['selectionScore']+.12*interweave['crossContacts']+.4*interweave['axisReentries']
        if ending:score+=ending['summary']['endgameSelectionScore']*3
        options.append((score,b,proof,pressure,ending,interweave))
        if len(options)>=want and (not targeted or sum(endgame_meets_floor(o[4]) for o in options)>=4):break
        if len(options)>=want*3:break
    eligible_options=[o for o in options if not targeted or endgame_meets_floor(o[4])]
    if len(options)<want or not eligible_options:
        return None
    score,b,proof,pressure,ending,interweave=max(eligible_options,key=lambda o:o[0])
    placement=b.pop('_mkPlacement')
    evidence={'profile':n,'profileVersion':PROFILE_VERSION,'targetedEndgame':targeted,
              'verifiedOptions':len(options),'requiredVerifiedOptions':want,'attempts':attempts,
              'selectedPlacement':placement,'pressure':pressure,'endgame':ending,
              'weave':interweave,
              'selectionScore':score,'verification':proof,'rejections':dict(rejects),
              'candidateOptions':[{'contentHash':digest({k:x[1][k] for k in ('rows','cols','mask','letters','answers','lengths')}),
                                   'selectionScore':x[0],
                                   'endgameFloor':endgame_meets_floor(x[4]) if x[4] else None}
                                  for x in options],
              'humanDifficulty':'unmeasured'}
    b['meta']={'profile':n,'profileVersion':PROFILE_VERSION,'targetedEndgame':targeted,
               'manufacture':{'mk':evidence}}
    return b


def validate(board,previous_mk_boards,catalog=None):
    """Independent acceptance boundary for the recovered MK-specific rules."""
    from .catalog import ExpansionCatalog
    catalog=catalog or ExpansionCatalog()
    ordinal=board['meta']['manufacture']['profileOrdinal']
    entries=eligible(catalog)
    words=[norm(a['word']) for a in board['answers']]
    if EXCLUDE.intersection(words):
        raise ValueError('Excluded target')
    if sorted(map(len,words))!=SHAPE:raise ValueError('MK fixed length composition')
    if Counter(entries[w]['tier'] for w in words)!=Counter(PROFILE_TIERS[name(ordinal)]):raise ValueError('MK exact tier composition')
    topics=Counter(entries[w]['editorialTopic'] for w in words)
    if len(topics)<7 or max(topics.values())>3:raise ValueError('MK editorial topic texture')
    if sum(entries[w]['intentionalPolarizing'] for w in words)>POLARIZING_CAP[name(ordinal)]:raise ValueError('MK polarizing term cap')
    if sum(w in catalog.additions for w in words)<6:raise ValueError('MK refreshed vocabulary composition')
    key=canonical_tiling(board)
    if key in {canonical_tiling(b) for b in previous_mk_boards[-7:]}:
        raise ValueError('MK canonical tiling gap')
    if key in {canonical_tiling(b) for b in previous_mk_boards if b['id'].startswith('g6-winter-mozkokalypsa-')}:
        raise ValueError('MK geometry repeated')
    layout=pool()[board['meta']['manufacture']['mk']['selectedPlacement']['geometryPoolIndex']]
    if layout['constructionProfile']!=name(ordinal) or _tiling(layout['paths'])!=key:
        raise ValueError('MK misplaced geometry')
    families={entries[w].get('family') for w in words}-{None}
    recent_families={catalog.entries[norm(a['word'])].get('family') for b in previous_mk_boards[-7:]
                     for a in b['answers'] if norm(a['word']) in catalog.entries}-{None}
    if families&recent_families:raise ValueError('MK family gap')
    groups={variant_group(catalog,w) for w in words}-{None}
    prior_groups={variant_group(catalog,norm(a['word'])) for b in previous_mk_boards
                  if b['id'].startswith(('g6-expansion-mozkokalypsa-', 'g6-winter-mozkokalypsa-')) for a in b['answers']}-{None}
    if groups&prior_groups:raise ValueError('MK spelling variant group reused')
    evidence=board['meta']['manufacture']['mk']
    target=ordinal in TARGETED
    if evidence['verifiedOptions']<(48 if target else 16):raise ValueError('MK candidate pool incomplete')
    if target and not endgame_meets_floor(evidence['endgame']):raise ValueError('MK endgame proxy floor')
    return {'profile':name(ordinal),'targetedEndgame':target,'canonicalTilingHash':digest(canonical_tiling(board)),
            'verifiedCandidateCount':evidence['verifiedOptions']}
