import importlib.util
from pathlib import Path
import sys

import numpy as np
import pytest

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('audit_rehab24_sync_offsets', DATA_DIR / 'audit_rehab24_sync_offsets.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_offsets_use_common_frames_and_respect_index_sign():
    ref = np.arange(20, dtype=float).reshape(10, 1, 2)
    observed = np.concatenate([ref[1:], ref[-1:]])
    rows = module.compare_offsets(observed, ref, np.ones((10, 1)), 100, 100, offsets=[-1, 0, 1])
    assert [r['points'] for r in rows] == [8, 8, 8]
    assert min(rows, key=lambda r: r['mean_normalized_error'])['reference_index_minus_video_index'] == 1


def test_low_visibility_is_not_compared():
    points = np.zeros((10, 1, 2))
    with pytest.raises(ValueError, match='No valid'):
        module.compare_offsets(points, points, np.zeros((10, 1)), 100, 100)
