"""Exercise the clock's HTTP boundary and ensure private ranking identities stay private."""
from datetime import date
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

import server
from backend import spojky

board = spojky.load_editions()[1].board
owner = str(uuid4())
cmd = {'boardId': board['id'], 'ownerId': owner, 'sequence': 1, 'action': 'open'}
client = TestClient(server.app)
a, b = str(uuid4()), str(uuid4())
with (patch.object(server, 'current_prague_date', return_value=date(2026, 12, 10)),
      patch.object(server, 'enforce_rate_limit'), patch.object(server, 'VERCEL_ENV', 'production'),
      patch.object(server, 'auth_player', return_value={'id': a}), patch.object(server, 'db_rpc') as rpc):
    rpc.return_value = {'status':'running', 'elapsedMs':0, 'moves':0, 'hintsUsed':0}
    result = client.post('/api/spojky/attempt', json={**cmd, 'elapsedMs': 1})
    assert result.status_code == 200 and result.json()['status'] == 'running', result.text
    rpc.assert_called_once_with('proplet_spojky_attempt_v1', {'p_player': a, 'p_board': board['id'], 'p_owner': owner,
                                'p_action':'open', 'p_sequence':1,'p_moves':0,'p_hints':0})
    rpc.reset_mock()
    paths = [link['path'] for link in board['answers']]
    for invalid in (None, [paths[0], paths[1], []], [paths[0][::-1], paths[1], paths[2]]):
        assert client.post('/api/spojky/attempt', json={**cmd, 'action':'finish', 'paths':invalid}).status_code == 422
    assert client.post('/api/spojky/attempt', json={**cmd,'boardId':spojky.load_editions()[-1].board['id']}).status_code == 404
    archived = client.post('/api/spojky/attempt', json={**cmd,'boardId':spojky.load_editions()[0].board['id']})
    assert archived.json()['status'] == 'ineligible'
    rpc.assert_not_called()
    rpc.return_value = {'status':'conflict'}
    assert client.post('/api/spojky/attempt', json={**cmd,'action':'finish','paths':paths}).status_code == 409
    with (patch.object(server,'VERCEL_ENV','preview'), patch.object(server,'LIVE_PLAYER_PREVIEW',False),
          patch.object(server.backend_config,'spojky_score_preview_enabled',return_value=False)):
        assert client.post('/api/spojky/attempt',json=cmd).status_code == 403
        assert client.get('/api/rankings/spojky',params={'boardId':board['id']}).status_code == 403
    metrics = {'rank':1,'elapsed_ms':14321,'moves':3,'hints_used':0}
    rpc.return_value = {'rows':[{'player_id':b, **metrics}], 'total':3, 'mine':{'player_id':a, **metrics, 'rank':3}}
    with (patch.object(server,'db_select_bounded',return_value=[{'id':b,'name':'Soukromé jméno','public_rankings':False}]),
          patch.object(server,'_ranking_viewer',return_value={'id':a}), patch('backend.patrons.feature_enabled',return_value=False)):
        page = client.get('/api/rankings/spojky',params={'boardId':board['id']})
        assert page.status_code == 200 and 'no-store' in page.headers['cache-control'], page.text
        data = page.json()
        assert data['total']==3 and data['myRank']==3 and data['myResult']['elapsedMs']==14321
        assert data['rows'][0]['anonymous'] and not data['rows'][0]['isMine']
        assert a not in page.text and b not in page.text and 'Soukromé jméno' not in page.text
print('PASS: Spojky clock, edition eligibility, proof, privacy-safe board leaderboard')
