"""Archive navigation uses existing product ingestion, never a second start/finish."""
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from backend import analytics, measurement
import server


def ingest(headers, actor, *events):
    now = datetime.now(timezone.utc).isoformat()
    items = [dict(id=str(uuid4()), event_type=name, created_at=now) for name in events]
    request = SimpleNamespace(headers=headers)
    if len(events) == 1:
        headers.update({'x-proplet-event-id': items[0]['id'], 'x-proplet-event-time': now})
    token = measurement.context.set(measurement.request_context(request, 'production'))
    try:
        with patch.object(server, 'enforce_rate_limit'), patch.object(
            server, 'telemetry_actor', return_value=actor
        ), patch.object(server, 'db_request', return_value=[]) as db:
            if len(events) == 1:
                server.product_event(server.ProductEventCreate(event_type=events[0]), request)
            else:
                server.product_events(server.ProductEventBatch(events=items), request)
            db.assert_called_once()
            assert db.call_args.args == ('POST', 'product_events')
            assert 'resolution=ignore-duplicates' in db.call_args.kwargs['prefer']
            body = db.call_args.kwargs['body']
            rows = body if isinstance(body, list) else [body]
            assert [r['id'] for r in rows] == [item['id'] for item in items]
            assert all(r['environment'] == 'production' and not r['is_test'] for r in rows)
            return rows
    finally:
        measurement.context.reset(token)


declared = analytics.load_registry()['bounded_provenance_headers']
assert set(declared['X-Proplet-Archive-Source']) == measurement.ARCHIVE_SOURCES
assert set(declared['X-Proplet-Archive-Difficulty']) == measurement.FREE_DIFFICULTIES
guest = {'anonymous_id': 'device'}
claimed = {'player_id': 'later-account'}
headers = {
    'x-proplet-archive-source': 'result', 'x-proplet-archive-difficulty': 'hardcore',
    'x-proplet-auth-at-event': 'anonymous', 'x-proplet-hints': '2',
    'x-proplet-puzzle': 'g4-x-200', 'x-proplet-run': 'previous-game',
}
end, offer, other = ingest(dict(headers), claimed, 'free_exhausted', 'archive_offer_shown', 'app_open')
for row in (end, offer):
    assert row['player_id'] == 'later-account' and not row['anonymous_id']
    assert row['context'] == {
        'auth_at_event': 'anonymous', 'archive_source': 'result', 'archive_difficulty': 'hardcore'
    }
assert other['context']['puzzle_id'] == 'g4-x-200'
assert 'archive_source' not in other['context'] and 'archive_difficulty' not in other['context']

# Ordinary catalog entry needs no active board. A resumed selection may have
# different game defaults. The selected ID determines its actual difficulty.
opened, = ingest({'x-proplet-archive-source': 'free'}, guest, 'archive_opened')
assert opened['anonymous_id'] == 'device' and opened['context'] == {'archive_source': 'free'}
attempt = str(uuid4())
for source, board, difficulty in [('catalog', 'g3-h-001', 'hard'), ('next', 'g3-m-089', 'medium'),
                                  ('return', 'g3-x-200', 'hardcore'), ('result', 'g3-e-100', 'easy')]:
    selected, = ingest({**headers, 'x-proplet-archive-source': source,
                        'x-proplet-puzzle': board, 'x-proplet-run': attempt}, guest, 'archive_selected')
    assert selected['context'] == {
        'auth_at_event': 'anonymous', 'archive_source': source, 'archive_difficulty': difficulty,
        'puzzle_id': board, 'run_id': attempt,
    }
for value in ('private@example.invalid', 'https://example.invalid/path', 'unknown', 'x' * 200):
    invalid, = ingest({**headers, 'x-proplet-archive-source': value,
                       'x-proplet-archive-difficulty': value}, guest, 'archive_selected')
    assert invalid['context'] == {'auth_at_event': 'anonymous'}

print('PASS archive decisions: single and batch ingestion, identity claim, attempt link, bounded context')
