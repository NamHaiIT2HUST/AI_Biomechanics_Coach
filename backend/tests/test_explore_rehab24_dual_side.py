import importlib.util
from pathlib import Path
import sys

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('explore_rehab24_dual_side', DATA_DIR / 'explore_rehab24_dual_side.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def candidate(side, start, end, quality='no_low_visibility_detected'):
    return {'side': side, 'start_frame': start, 'end_frame': end, 'bottom_frame': (start + end) // 2,
            'quality_status': quality, 'low_visibility_in_filter_window': int(quality != 'no_low_visibility_detected')}


def test_overlapping_bilateral_candidates_do_not_double_count():
    groups = module.group_candidates([candidate('left', 10, 20), candidate('right', 11, 21)])
    assert len(groups) == 1
    assert groups[0]['selected']['side'] == 'left'
    assert not groups[0]['requires_review']


def test_low_visibility_and_multiple_candidates_same_side_need_review():
    low = module.group_candidates([candidate('left', 10, 20, 'needs_review')])[0]
    assert low['selected'] is None and low['requires_review']
    ambiguous = module.group_candidates([candidate('left', 10, 20), candidate('right', 15, 30),
                                         candidate('left', 25, 35)])[0]
    assert ambiguous['ambiguous_overlap'] and ambiguous['selected'] is None
