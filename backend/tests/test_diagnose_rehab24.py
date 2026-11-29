import importlib.util
from pathlib import Path
import sys

import numpy as np
import pytest

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('diagnose_rehab24_rep_gaps', DATA_DIR / 'diagnose_rehab24_rep_gaps.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_missing_pose_is_not_interpolated_for_signal():
    signal, visibility = module.knee_signal({'width': 100, 'height': 100, 'frames': [
        {'is_detected': False, 'landmarks': []}]}, 'left')
    assert signal is None and visibility is None


def test_interval_outside_cached_video_is_rejected(monkeypatch):
    monkeypatch.setattr(module, 'analyze_detected_spans', lambda *args, **kwargs: {'status': 'complete', 'reps': [], 'low_visibility_frames': 0})
    monkeypatch.setattr(module, 'knee_signal', lambda *args: (np.array([170., 100., 170.]), np.ones(3)))
    pose = {'frames': [{}, {}, {}]}
    references = [{'rep_id': 1, 'first_frame_source': 1, 'last_frame_source': 3, 'cam17_orientation': 'front'}]
    with pytest.raises(ValueError, match='outside cached video'):
        module.inspect(pose, references, {'standing_threshold': 160})
