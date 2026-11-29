import importlib.util
from pathlib import Path
import sys

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('summarize_rehab24_train', DATA_DIR / 'summarize_rehab24_train.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def rep(start, end, bottom, quality='no_low_visibility_detected'):
    return {'start_frame': start, 'end_frame': end, 'bottom_frame': bottom,
            'quality_status': quality, 'low_visibility_in_filter_window': 0}


def test_comparison_uses_baseline_side_and_preserves_review_flags(monkeypatch):
    def fake_analysis(pose, **_):
        side = pose.get('dominant_side', 'left')
        reps = [rep(0, 10, 5)] if side == 'left' else [rep(0, 10, 6, 'needs_review')]
        return {'dominant_side': side, 'status': 'complete', 'reps': reps}
    monkeypatch.setattr(module, 'analyze_detected_spans', fake_analysis)
    refs = [{'first_frame_source': 0, 'last_frame_source': 10, 'cam17_orientation': 'front'}]
    result = module.evaluate({}, refs, {})
    assert result['baseline']['comparison']['matched'] == 1
    assert result['baseline']['side'] == 'left'
    assert result['exploratory_bilateral']['comparison']['matched'] == 1
    assert result['exploratory_bilateral']['selected_requiring_review'] == 1


def test_supplements_require_clean_complete_nonoverlapping_candidates():
    base = {'status': 'complete', 'reps': [rep(10, 20, 15)]}
    other = {'status': 'complete', 'reps': [rep(15, 25, 19), rep(30, 40, 35, 'needs_review'), rep(50, 60, 55)]}
    result = module.conservative_supplements(base, other)
    assert [r['bottom_frame'] for r in result] == [55]
    other['status'] = 'partial'
    assert module.conservative_supplements(base, other) == []
