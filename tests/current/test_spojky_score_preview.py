"""The playable ranking preview can reach only the isolated test database."""
import os
import unittest
from unittest.mock import patch

from backend import config


class ResultsPreviewBoundary(unittest.TestCase):
    valid = {
        'VERCEL_ENV': 'preview', 'VERCEL_GIT_COMMIT_REF': config.SPOJKY_SCORE_PREVIEW_BRANCH,
        'SUPABASE_URL': config.ADMIN_PREVIEW_DATABASE, 'PROPLET_MONTHLY_TEST_KEY': 'test-only',
        'SUPABASE_SECRET_KEY': 'other-environment', 'VAPID_PRIVATE_KEY': 'other-vapid',
        'VAPID_PUBLIC_KEY': 'other-public', 'CRON_SECRET': 'other-cron',
    }

    def test_isolated_credentials_and_delivery(self):
        with patch.dict(os.environ, self.valid, clear=True):
            settings = config.load_settings()
            self.assertTrue(config.spojky_score_preview_enabled())
            self.assertEqual(settings.supabase_url, config.ADMIN_PREVIEW_DATABASE)
            self.assertEqual(settings.supabase_secret_key, 'test-only')
            self.assertFalse(any((settings.live_player_preview, settings.cron_secret,
                                  settings.vapid_private_key, settings.vapid_public_key)))

    def test_fails_closed_before_clients_exist(self):
        for change in ({'SUPABASE_URL': 'https://other.example'}, {'VERCEL_ENV': 'production'},
                       {'PROPLET_MONTHLY_TEST_KEY': ''}):
            with self.subTest(change=change), patch.dict(os.environ, self.valid | change, clear=True):
                self.assertFalse(config.spojky_score_preview_enabled())
                with self.assertRaises(RuntimeError):
                    config.load_settings()
        for branch in ('main', 'preview/unrelated'):
            with patch.dict(os.environ, self.valid | {'VERCEL_GIT_COMMIT_REF': branch}, clear=True):
                self.assertFalse(config.spojky_score_preview_enabled())


if __name__ == '__main__':
    unittest.main()
