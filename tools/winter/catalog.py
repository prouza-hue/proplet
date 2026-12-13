"""Append-only production adapter. Keep the approved v3 calibration unchanged."""
from collections import Counter, defaultdict
from functools import lru_cache
import gzip
import json

from tools.free_expansion import catalog as base
from tools.gen5.catalog import ROOT, norm, digest, read_json
from tools.daily_specials.core import transformed_hash

BATCH = 'winter-20261213'
SERIES = 'g6-winter'
SEED = 2026121301
OUTPUT = ROOT / 'content/gen6' / BATCH
BUILD = ROOT.parent / 'winter-build'
DIFFICULTIES = base.DIFFICULTIES
LEXICON = OUTPUT / 'lexicon.json'
INITIAL = dict(zip(DIFFICULTIES, (0, 0, 0, 140, 160, 140)))
WEEKLY = dict(zip(DIFFICULTIES, (2, 2, 2, 4, 4, 4)))
SINCE = '2026-12-21'
board_digest = base.board_digest
profile_for = base.profile_for
GLOBAL_NEW_CAP = base.GLOBAL_NEW_CAP


@lru_cache(maxsize=1)
def difficulty_prefixes(catalog):
    # The approved local ambiguity scale predates the new editorial selection.
    from tools.gen5.validation import Solver
    if base.canonical_sha(base.CALIBRATION_WORDS) != 'c16dcb023676dd40da638edbd40d1ad48f62f4a63ad872cdc153e6049def2423':
        raise ValueError('Different difficulty calibration')
    return Solver({norm(w) for w in base.CALIBRATION_WORDS.read_text('utf8').splitlines()}
                  | catalog.v3).prefixes


def plan():
    drops = read_json(ROOT/'data/rolling_content_gen6.json')['batches']
    return [b for b in drops if b['availableFrom'] >= SINCE]


def counts():
    drops = plan()
    return {d: INITIAL[d] + sum(WEEKLY[d] - sum(x['difficulty']==d for x in b['levels'][:5])
                                 for b in drops) for d in DIFFICULTIES}


class ExpansionCatalog(base.ExpansionCatalog):
    def __init__(self, *, pilot=False, after_integration=False):
        super().__init__()
        self.v3 = set(self.entries)
        self.winter = set()
        self.by_word = defaultdict(list)
        self.extra_boards = []
        if not pilot:
            recognized = set(self.solver().words)
            for entry in read_json(LEXICON)['entries']:
                word = norm(entry['word'])
                if (word in self.entries or word in self.exclusions or word not in recognized
                        or not entry.get('target_eligible') or entry.get('fun', 0)<3):
                    raise ValueError('Ineligible winter target: '+word)
                self.entries[word] = dict(entry, theme=entry['capacity_topic'])
                self.additions.add(word)
                self.winter.add(word)
            self.lexicon_hash = digest([base.LEXICON_HASH, read_json(LEXICON)])
            units = defaultdict(set)
            for w,e in self.entries.items():
                units[e.get('variant_unit') or w].add(w)
            self.variants = {w:units[e.get('variant_unit') or w] for w,e in self.entries.items()}
        for entry in self.inventory.values():
            self.index(entry['board'])
        reserved = read_json(ROOT/'data/rolling_content_gen6.json')['puzzles']
        for d, puzzles in reserved.items():
            self.history[d].extend(puzzles)
            self.history[d].sort(key=lambda b:b['meta']['level'])
            self.last_level[d] = max(b['meta']['level'] for b in self.history[d])
            self.counts[d] = Counter(w for b in self.history[d] for w in self.words(b))
            for board in puzzles:
                self.remember(board)
        archive = read_json(ROOT/'public/app/archive/boards.json')['boards']
        for row in archive:
            for answers in row['solutions']['solutionSets']:
                self.remember(dict(row['puzzle'], answers=answers))
        for path in sorted((ROOT/'data/archive/v3.33.5').glob('*.json.gz')):
            for board in base.walk(json.loads(gzip.decompress(path.read_bytes()))):
                self.remember(board)
        if not after_integration and any(b['id'].startswith(SERIES+'-') for bs in self.history.values() for b in bs):
            raise ValueError('Manufacture against the pre-integration bank')

    def index(self, board):
        words = frozenset(self.words(board))
        for word in words:
            self.by_word[word].append((board['id'], words))

    def remember(self, board):
        self.historical_ids.add(board['id'])
        key = board_digest(board)
        if key in self.historical_board_hashes:
            return
        words = self.words(board)
        self.extra_boards.append(board)
        self.historical_board_hashes.add(key)
        self.historical_shapes.add(transformed_hash(board))
        self.historical_words_hashes.add(digest(sorted(words)))
        self.global_counts.update(words)
        self.index(board)

    def neighbour(self, board):
        words = self.words(board)
        matched = Counter(item for w in words for item in self.by_word[w])
        for (ident, other), common in matched.items():
            if common >= 3 and common >= .70 * max(len(words), len(other)):
                return ident
        return None


class ExpansionExposure(base.ExpansionExposure):
    def forbidden(self, difficulty):
        blocked = super().forbidden(difficulty)
        if difficulty != 'mozkokalypsa':
            # Leave room for both permitted MK occurrences even in parallel runs.
            for word, count in self.global_new.items():
                if count - self.new['mozkokalypsa'][word] >= 3 and 5 <= len(word) <= 9:
                    blocked.update(self.catalog.variants.get(word, (word,)))
        return blocked

    def weight(self, difficulty, word):
        score = super().weight(difficulty, word)
        if difficulty != 'mozkokalypsa':
            # Prefer breadth to immediate reuse, especially in the narrow long-word buckets.
            score /= (1 + self.new[difficulty][word]) ** 2
        return score
