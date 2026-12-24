"""Bounded, server-owned play session transport. No client identity or clock authority."""
from typing import Literal
from uuid import UUID
from fastapi import HTTPException
from pydantic import BaseModel, Field


class FoundWord(BaseModel):
    answerIndex: int = Field(ge=0, le=99)
    path: list[int] = Field(max_length=100)


class Progress(BaseModel):
    found: list[FoundWord] = Field(default_factory=list, max_length=99)
    elapsedMs: int = Field(default=0, ge=0, le=2_147_483_647)
    moves: int = Field(default=0, ge=0, le=10000)
    hints: int = Field(default=0, ge=0, le=99)
    wrongAttempts: int = Field(default=0, ge=0, le=999)
    maxHintLevel: int = Field(default=0, ge=0, le=3)
    calmMode: bool = False
    unverified: bool = False
    mergedAttempts: bool = False
    disconnected: bool = False


class SessionCommand(BaseModel):
    action: Literal['open', 'pulse', 'pause', 'finish']
    puzzle_id: str = Field(min_length=1, max_length=100)
    challenge_key: str = Field(min_length=1, max_length=140)
    mode: Literal['daily', 'daily_special', 'free', 'tajenka']
    difficulty: str = Field(max_length=20)
    attempt_id: str = Field(min_length=8, max_length=80)
    owner_id: UUID
    sequence: int = Field(ge=1, le=9007199254740991)
    progress: Progress = Field(default_factory=Progress)


def playable_answer_indices(mode, answers):
    return [i for i, answer in enumerate(answers) if mode != 'tajenka' or len(answer['word']) >= 4]


def canonical_progress(command, puzzle):
    return _canonical_progress(command.progress, puzzle, command.mode, command.action == 'finish')


def _canonical_progress(progress, puzzle, mode, finishing=False):
    result = progress.model_dump()
    found = []
    seen = set()
    answers = puzzle.get('answers') or []
    playable = playable_answer_indices(mode, answers)
    for word in progress.found:
        index = word.answerIndex
        # Persist original board indices so pre-update sessions still merge by index.
        # Cached clients send those indices directly, new clients index playable words.
        if index < len(playable) and answers[playable[index]].get('path') == word.path:
            index = playable[index]
        if index not in playable or index in seen:
            raise HTTPException(400, 'Neplatný rozehraný postup')
        answer = answers[index]
        if answer.get('path') != word.path:
            raise HTTPException(400, 'Neplatná cesta slova')
        seen.add(index)
        found.append({'answerIndex': index, 'word': answer['word'],
                      'path': answer['path'], 'colorIndex': len(found)})
    if finishing and len(found) != len(playable):
        raise HTTPException(400, 'Deska ještě není dokončená')
    result['found'] = found
    result['moves'] = max(result['moves'], len(found) + result['wrongAttempts'])
    return result


class TajenkaSave(BaseModel, extra='forbid'):
    puzzleId: str = Field(pattern=r'^tajenka-v2-week-[0-9]{2,}$', max_length=100)
    attemptId: str = Field(min_length=8, max_length=80)
    progress: Progress


class TajenkaSync(BaseModel, extra='forbid'):
    saves: list[TajenkaSave] = Field(max_length=7)


def tajenka_progress(player_id, editions, saves, rpc):
    """Restore only validated, unfinished discoveries. No implicit open/finish."""
    uploads = []
    seen = set()
    for save in saves:
        puzzle = editions.get(save.puzzleId)
        if not puzzle or save.puzzleId in seen:
            raise HTTPException(400, 'Neplatné vydání Tajenky')
        seen.add(save.puzzleId)
        progress = _canonical_progress(save.progress, puzzle, 'tajenka')
        if len(progress['found']) >= len(playable_answer_indices('tajenka', puzzle['answers'])):
            raise HTTPException(400, 'Výsledek Tajenky je potřeba uložit po dokončení hry')
        if progress['found'] or progress['hints']:
            uploads.append({'puzzle_id': save.puzzleId, 'attempt_id': save.attemptId, 'progress': progress})

    result = rpc('proplet_tajenka_progress_v1', {
        'p_player': player_id, 'p_editions': list(editions), 'p_saves': uploads,
    })
    if not isinstance(result, dict) or not all(isinstance(result.get(k), list) for k in ('completed', 'inProgress')):
        raise HTTPException(503, 'Rozehrané Tajenky se nepodařilo načíst')
    completed = [row for row in result['completed']
                 if row.get('mode') == 'tajenka' and row.get('puzzleId') in editions]
    done = {row['puzzleId'] for row in completed}
    rows = []
    for row in result['inProgress']:
        puzzle_id = row['puzzle_id']
        puzzle = editions.get(puzzle_id)
        if not puzzle or puzzle_id in done:
            continue
        # The database keeps original answer indices. The playable board
        # omits short words, including some in older published editions.
        answers = puzzle['answers']
        playable = playable_answer_indices('tajenka', answers)
        progress = row['progress']
        words = []
        for word in progress.get('found', []):
            index = word.get('answerIndex')
            if index not in playable or answers[index]['path'] != word.get('path'):
                continue
            words.append({'answerIndex': playable.index(index), 'word': answers[index]['word'],
                          'path': word['path'], 'colorIndex': len(words)})
        if not words and not progress.get('hints'):
            continue
        rows.append({
            'puzzleId': puzzle_id, 'mode': 'tajenka', 'attemptId': row['attempt_id'], 'found': words,
            'elapsedMs': max(row['elapsed_ms'], progress.get('elapsedMs', 0)),
            'timingUnverified': not row['verified'], 'calmMode': bool(progress.get('calmMode')),
            **{k: progress.get(k, 0) for k in ('moves', 'hints', 'wrongAttempts', 'maxHintLevel')},
        })
    return {'inProgress': rows, 'completed': completed}


def execute(command, actor, puzzle, rpc):
    player = actor.get('player_id')
    actor_key = 'p:' + str(player) if player else 'a:' + str(actor['anonymous_id'])
    value = rpc('proplet_play_session_v1', {
        'p_actor': actor_key, 'p_player': player, 'p_key': command.challenge_key,
        'p_puzzle': command.puzzle_id, 'p_mode': command.mode, 'p_attempt': command.attempt_id,
        'p_owner': str(command.owner_id), 'p_sequence': command.sequence,
        'p_action': command.action, 'p_progress': canonical_progress(command, puzzle),
    })
    if isinstance(value, list):
        value = value[0] if value else {}
    if not isinstance(value, dict):
        raise HTTPException(503, 'Pokračování hry se nepodařilo načíst')
    if value.get('error') == 'duration_limit':
        raise HTTPException(422, 'Tento pokus přesáhl nejdelší podporovanou dobu měření (24 dní). Čas nelze zkrátit pro zařazení do pořadí.')
    if value.get('error') in ('busy', 'ownership'):
        raise HTTPException(409, 'Tahle hra je otevřená na jiném zařízení. Nejprve ji tam pozastav.')
    if value.get('error'):
        raise HTTPException(409, 'Herní pokus je potřeba znovu otevřít')
    return {key: value.get(key) for key in ('attempt_id', 'progress', 'elapsed_ms', 'verified', 'finished', 'sequence')}
