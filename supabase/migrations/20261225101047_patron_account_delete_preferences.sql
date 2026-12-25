-- Account-scoped patron offer timing and preferences must not block an
-- explicitly requested deletion of their owning player. Do not cascade
-- patron payment, intent, receipt or audit ledgers.
SET LOCAL lock_timeout = '3s';

ALTER TABLE proplet_private.patron_first_seen
  DROP CONSTRAINT patron_first_seen_player_id_fkey,
  ADD CONSTRAINT patron_first_seen_player_id_fkey
    FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;

ALTER TABLE proplet_private.patron_preferences
  DROP CONSTRAINT patron_preferences_player_id_fkey,
  ADD CONSTRAINT patron_preferences_player_id_fkey
    FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;
