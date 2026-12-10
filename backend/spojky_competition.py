"""Server-timed first attempts and a private-by-default leaderboard for each Spojky edition."""
from typing import Literal, Optional
from uuid import UUID

from fastapi import Header, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StrictInt

from backend import config, patrons, rankings, spojky


class ClockCommand(BaseModel):
    boardId: str = Field(min_length=1, max_length=80)
    action: Literal['open', 'resume', 'pause', 'pulse', 'finish']
    ownerId: UUID
    sequence: int = Field(strict=True, ge=1, le=9_007_199_254_740_991)
    hintsUsed: int = Field(default=0, strict=True, ge=0, le=9)
    moves: int = Field(default=0, strict=True, ge=0, le=2_147_483_647)
    paths: Optional[list[list[StrictInt]]] = Field(default=None, min_length=3, max_length=3)


def install(ns):
    def edition_for_board(board_id, today):
        if ns['VERCEL_ENV'] == 'preview' and not (ns['LIVE_PLAYER_PREVIEW'] or config.spojky_score_preview_enabled()):
            raise HTTPException(403, 'Soutěžní Spojky v tomto náhledu nejsou dostupné.')
        edition = next((e for e in spojky.load_editions() if e.board['id'] == board_id and e.start <= today), None)
        if edition is None:
            raise HTTPException(404, 'Tato deska Spojek ještě nevyšla.')
        return edition

    @ns['app'].post('/api/spojky/attempt')
    def record_attempt(payload: ClockCommand, request: Request, authorization: Optional[str] = Header(default=None)):
        ns['enforce_rate_limit'](request, 'spojky_attempt', limit=600, window_seconds=3600)
        today = ns['current_prague_date']()
        edition = edition_for_board(payload.boardId, today)
        player = ns['auth_player'](authorization)
        if edition.end < today:
            return {'status': 'ineligible', 'elapsedMs': None, 'hintsUsed': 0, 'moves': 0}
        if payload.action == 'finish' and not spojky.completed_paths(edition.board, payload.paths or []):
            raise HTTPException(422, 'Chybí platné cesty všech tří slov.')
        result = ns['db_rpc']('proplet_spojky_attempt_v1', {
            'p_player': player['id'], 'p_board': payload.boardId, 'p_action': payload.action,
            'p_owner': str(payload.ownerId), 'p_sequence': payload.sequence,
            'p_hints': payload.hintsUsed, 'p_moves': payload.moves,
        })
        if result['status'] == 'conflict':
            raise HTTPException(409, 'Pokus teď ovládá jiné okno nebo je pozastavený.')
        return JSONResponse(result, headers={'Cache-Control': 'private, no-store'})

    @ns['app'].get('/api/rankings/spojky')
    def board_rankings(request: Request, boardId: str = Query(min_length=1, max_length=80),
                       offset: Optional[int] = Query(default=None, ge=0, le=2_147_483_647),
                       authorization: Optional[str] = Header(default=None)):
        ns['enforce_rate_limit'](request, 'spojky_ranking', limit=300, window_seconds=3600)
        edition_for_board(boardId, ns['current_prague_date']())
        viewer = ns['_ranking_viewer'](authorization)
        viewer_id = str(viewer['id']) if viewer else None
        limit = 3 if offset is None else 50
        page = ns['db_rpc']('proplet_spojky_rankings_v1', {
            'p_board': boardId, 'p_viewer': viewer_id, 'p_offset': offset or 0, 'p_limit': limit,
        })
        def metrics(row):
            return {'rank': row['rank'], 'elapsedMs': row['elapsed_ms'],
                    'moves': row['moves'], 'hintsUsed': row['hints_used']}
        ids = {row['player_id'] for row in page['rows']}
        players = ns['db_select_bounded']('players', columns='id,name,avatar,public_rankings',
                         filters={'id': rankings.in_filter(ids)}, max_rows=len(ids)) if ids else []
        players = {str(p['id']): p for p in patrons.annotate_players(players, ns['db_rpc'])}
        rows = []
        for row in page['rows']:
            pid = row['player_id']
            identity = ns['_ranking_display_identity'](players.get(pid, {'id': pid}), viewer_id, f'spojky:{boardId}')
            rows.append({**metrics(row), **identity, 'isMine': viewer_id == pid})
        mine = metrics(page['mine']) if page['mine'] else None
        next_offset = (offset or 0) + limit
        return JSONResponse({'boardId': boardId, 'total': page['total'], 'myRank': mine['rank'] if mine else None,
                             'myResult': mine, 'rows': rows,
                             'nextOffset': next_offset if next_offset < page['total'] else None},
                            headers={'Cache-Control': 'private, no-store'})
