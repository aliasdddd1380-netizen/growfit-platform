import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from dev_status import snapshot


class StatusTests(unittest.TestCase):
    def test_missing_or_corrupt_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp)
            (state / 'status.json').write_text('{')
            with patch('run_dev.healthy', return_value=False):
                result = snapshot(state, 8010)
            self.assertEqual(result['build_state'], 'UNKNOWN')
            self.assertIsNone(result['active_sha_recorded'])
            self.assertFalse(result['endpoint_ready'])

    def test_recorded_sha_not_mistaken_for_live_readiness(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp)
            (state / 'status.json').write_text(json.dumps({'state': 'FAILED_CANDIDATE', 'attempted_sha': 'new', 'error': 'build and tests failed', 'prepared_path': 'private-path'}))
            (state / 'active.json').write_text(json.dumps({'state': 'HEALTHY', 'active_sha': 'old', 'backup': 'private-backup'}))
            with patch('run_dev.healthy', return_value=False):
                result = snapshot(state, 8010)
            self.assertEqual(result['active_sha_recorded'], 'old')
            self.assertEqual(result['candidate_sha'], 'new')
            self.assertEqual(result['build_state'], 'FAILED_CANDIDATE')
            self.assertFalse(result['endpoint_ready'])
            self.assertNotIn('private-path', str(result))
            self.assertNotIn('private-backup', str(result))


if __name__ == '__main__':
    unittest.main()
