import importlib.util
from pathlib import Path
import sys

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('audit_rehab24_quality', DATA_DIR / 'audit_rehab24_quality.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_source_flags_are_preserved_and_alignment_never_assumed():
    rep = {'needs_video_review': True, 'needs_mocap_review': True,
           'last_frame_in_bounds_if_zero_based': True}
    assert module.qc_flags(rep) == ['extra_person_visible', 'source_mocap_error', 'frame_alignment_unverified']
    rep.update(needs_video_review=False, needs_mocap_review=False, last_frame_in_bounds_if_zero_based=False)
    assert module.qc_flags(rep) == ['source_last_frame_out_of_range_if_zero_based', 'frame_alignment_unverified']
