import importlib.util
from pathlib import Path
import sys

import pytest


DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('prepare_rehab24_metadata', DATA_DIR / 'prepare_rehab24_metadata.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def source_row(subject, first=0, last=10):
    return {'exercise_id': '6', 'video_id': f'PM_{subject}', 'person_id': str(subject),
            'repetition_number': '1', 'first_frame': str(first), 'last_frame': str(last),
            'correctness': '1', 'mocap_erroneous': '0', 'cam17_orientation': 'front',
            'extra_person_in_cam17': '2', 'extra_person_in_cam18': '0'}


def test_cameras_share_subject_split_and_preserve_quality_flags():
    rows = module.prepare([source_row(i) for i in range(1, 5)])
    for subject in ('1', '2', '3', '4'):
        cameras = [r for r in rows if r['subject_id'] == subject]
        assert {r['camera'] for r in cameras} == {'17', '18'}
        assert len({r['split'] for r in cameras}) == 1
        assert [r['needs_video_review'] for r in cameras] == [True, False]
        assert all(r['frame_index_convention'] == 'unverified' for r in cameras)


def test_rejects_duplicate_and_overlapping_intervals():
    rows = [source_row(i) for i in range(1, 4)]
    with pytest.raises(ValueError, match='duplicate'):
        module.prepare(rows + [dict(rows[0])])
    overlapping = dict(rows[0], repetition_number='2', first_frame='10', last_frame='20')
    with pytest.raises(ValueError, match='Overlapping'):
        module.prepare(rows + [overlapping])


def test_different_existing_output_is_not_overwritten(tmp_path):
    destination = tmp_path / 'manifest.jsonl'
    destination.write_text('existing', encoding='utf-8')
    with pytest.raises(FileExistsError):
        module.write_same_or_new(destination, 'replacement')
    assert destination.read_text(encoding='utf-8') == 'existing'
