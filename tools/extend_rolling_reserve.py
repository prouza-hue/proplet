"""Append five new Gen6 free boards per Monday to the private rolling reserve.

Run from the repo root: python -m tools.extend_rolling_reserve --weeks 8
Review the Czech target sets before committing. Never move or republish base levels.
"""
import argparse
from collections import Counter, deque
from datetime import date, timedelta
import json
import random

from tools.daily_specials.core import transformed_hash
from tools.daily_specials.independent import check
from tools.free_expansion.catalog import ExpansionCatalog, ExpansionExposure, difficulty_prefixes
from tools.free_expansion.manufacture import composition_errors
from tools.gen5.catalog import ROOT, digest, profile_for, read_json, tier_mix_ok
from tools.gen5.validation import geometry_errors, structural
from tools.measure_gen4_ambiguity import board_metrics

DIFFICULTIES = ('easy', 'medium', 'hard', 'hardcore')
PATH = ROOT / 'data/rolling_content_gen6.json'


def candidate(template, eligible, weight, catalog, rng):
    # Reuse calibrated Gen6 geometry only. Replace every word, preserve its
    # lexical tier and transform the paths together to keep the calibrated mask.
    flip_x = rng.choice([False, True])
    flip_y = rng.choice([False, True])
    rows, cols = template['rows'], template['cols']
    def transform(cell):
        y, x = divmod(cell, cols)
        return (rows - 1 - y if flip_y else y) * cols + (cols - 1 - x if flip_x else x)

    letters = [''] * (rows * cols)
    answers = []
    blocked = catalog.words(template)
    for original in template['answers']:
        old = original['word'].casefold()
        pool = eligible.get((len(old), catalog.entries[old]['tier']), ())
        options = [w for w in pool if w not in blocked]
        if not options:
            return None
        chosen = rng.choices(options, weights=[weight[w] for w in options])[0]
        blocked.update(catalog.variants[chosen])
        path = [transform(cell) for cell in original['path']]
        for cell, char in zip(path, chosen.upper()):
            letters[cell] = char
        answers.append({'word': chosen.upper(), 'path': path})
    rng.shuffle(answers)
    return dict(rows=rows, cols=cols, mask=sorted(transform(i) for i in template['mask']),
                letters=letters, answers=answers, lengths=[len(a['word']) for a in answers],
                difficulty=template['difficulty'])


def generate_board(catalog, exposure, solver, difficulty, ordinal, blocked, rng, templates, recent_templates):
    profile = profile_for(catalog, difficulty, ordinal)
    forbidden = exposure.forbidden(difficulty) | blocked
    eligible = {}
    weights = {}
    for w, entry in sorted(catalog.eligible(difficulty).items()):
        if w in forbidden:
            continue
        eligible.setdefault((len(w), entry['tier']), []).append(w)
        weights[w] = exposure.weight(difficulty, w)
    pool = [b for b in templates[difficulty] if b['id'] not in recent_templates[difficulty] and
            b['meta']['geometryProfile'] == profile['geometry_profile']]
    if not pool:
        raise ValueError(f'No available {difficulty} template for profile {profile["geometry_profile"]}')
    for _ in range(6000):
        template = rng.choice(pool)
        board = candidate(template, eligible, weights, catalog, rng)
        if not board:
            continue
        words = catalog.words(board)
        if composition_errors(catalog, words) or not tier_mix_ok(words, catalog.entries, profile['policy']):
            continue
        if digest(sorted(words)) in catalog.historical_words_hashes or transformed_hash(board) in catalog.historical_shapes:
            continue
        if geometry_errors(structural(board), profile):
            continue
        score = board_metrics(board, difficulty_prefixes(catalog), 4)['localAmbiguityScore']
        if not profile['ambiguity'][0] <= score <= profile['ambiguity'][1]:
            continue
        proof = solver.verify(board, seconds=15, node_limit=2_000_000)
        if proof['status'] != 'unique' or not proof['targetPathsUnique']:
            continue
        proof2 = check(board, solver.words, seconds=30, node_limit=2_000_000)
        if not (proof2['status'] == 'unique' and proof2['targetPathsUnique'] and proof2['uniqueCoverMatchesTargets']
                and proof['candidateCount'] == proof2['candidateCount']):
            continue
        board['meta'] = dict(contentGeneration=catalog.free_generation, generatorGeneration=6,
                             lexiconVersion=3, geometryProfile=profile['geometry_profile'],
                             geometryTemplate=template['id'], localAmbiguityScore=score,
                             wideUniquenessDictionarySize=len(solver.words), verifiedUnique=True)
        return board
    raise RuntimeError(f'No approved {difficulty} board for ordinal {ordinal}')


def extend(weeks):
    legacy = read_json(ROOT / 'data/rolling_content_v1.json')
    reserve = read_json(PATH) if PATH.exists() else {
        'version': 2, 'batches': [], 'puzzles': {d: [] for d in DIFFICULTIES}}
    catalog = ExpansionCatalog()
    solver = catalog.solver()
    # Keep lexical caps and cooldowns across runs without consuming a word's
    # lifetime allowance forever. This window exceeds every profile cooldown.
    recent_boards = deque(maxlen=130)
    # A rolling window also allows future editions to continue indefinitely.
    recent_templates = {d: [] for d in DIFFICULTIES}
    last_level = dict(catalog.last_level)
    def remember(board):
        recent_boards.append(board)
        difficulty = board['difficulty']
        recent = recent_templates[difficulty]
        recent.append(board['meta']['geometryTemplate'])
        del recent[:-48]
        last_level[difficulty] = max(last_level[difficulty], board['meta']['level'])
        catalog.historical_shapes.add(transformed_hash(board))
        catalog.historical_words_hashes.add(digest(sorted(catalog.words(board))))

    for batch in reserve['batches']:
        for level in batch['levels']:
            board = next(b for b in reserve['puzzles'][level['difficulty']] if b['id'] == level['id'])
            remember(board)
    templates = {d: [b for b in catalog.base[d] if b['id'].startswith('g6-expansion-')]
                 for d in DIFFICULTIES}
    existing = legacy['batches'] + reserve['batches']
    latest = date.fromisoformat(existing[-1]['availableFrom'])
    next_extra = (DIFFICULTIES.index(existing[-1]['extraDifficulty']) + 1) % 4
    released_count = sum(len(batch['levels']) for batch in existing)
    for week in range(weeks):
        day = latest + timedelta(weeks=week + 1)
        if day.weekday() != 0:
            raise ValueError('Previous production release was not a Monday')
        extra = DIFFICULTIES[(next_extra + week) % 4]
        week_id = day.strftime('%G-W%V')
        slots = [*DIFFICULTIES, extra]
        batch = dict(id=week_id, availableFrom=day.isoformat(), count=len(slots),
                     extraDifficulty=extra, byDifficulty=dict(Counter(slots)), levels=[])
        blocked = set()
        exposure = ExpansionExposure(catalog, recent_boards)
        for index, d in enumerate(slots, 1):
            ordinal = len(reserve['puzzles'][d]) + 1
            rng = random.Random(f'proplet-rolling-gen6-{week_id}-{index}')
            board = generate_board(catalog, exposure, solver, d, ordinal, blocked, rng, templates, recent_templates)
            board['id'] = f'g6-weekly-{week_id.lower()}-{index}'
            number = last_level[d] + 1
            board['meta'].update(level=number, rollingContent=True, availableFrom=day.isoformat(),
                                 releaseBatch=week_id, releaseIndex=released_count + index, generationKey='weekly-gen6')
            reserve['puzzles'][d].append(board)
            batch['levels'].append(dict(id=board['id'], difficulty=d, level=number))
            remember(board)
            exposure.add(board)
            for w in catalog.words(board):
                blocked.update(catalog.variants[w])
            print(week_id, index, d, ' '.join(a['word'] for a in board['answers']), flush=True)
        reserve['batches'].append(batch)
        released_count += len(slots)
    reserve.update(firstRelease=reserve['batches'][0]['availableFrom'], weeksReserved=len(reserve['batches']),
                   reservedThrough=reserve['batches'][-1]['availableFrom'], recognitionDictionaryHash=solver.hash)
    temporary = PATH.with_suffix('.tmp')
    temporary.write_text(json.dumps(reserve, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(PATH)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--weeks', type=int, required=True)
    args = parser.parse_args()
    if not 1 <= args.weeks <= 26:
        parser.error('Supply 1–26 additional weeks')
    extend(args.weeks)
