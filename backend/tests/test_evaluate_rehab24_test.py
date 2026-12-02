import importlib.util
import json
from pathlib import Path
import sys
from types import SimpleNamespace

import pytest

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('evaluate_rehab24_test', DATA_DIR / 'evaluate_rehab24_test.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def _cam_report(base_matched, base_unmatched_pred, supp_matched, supp_unmatched_pred):
    return {
        'baseline': {'comparison': {'matched': base_matched, 'unmatched_predictions': base_unmatched_pred}},
        'conservative_supplements': {'comparison': {'matched': supp_matched, 'unmatched_predictions': supp_unmatched_pred}},
    }


def test_acceptance_criteria_go_and_no_go():
    go = module.check_acceptance_criteria([
        _cam_report(10, 0, 14, 0),
        _cam_report(14, 0, 14, 0),
    ])
    assert go['decision'] == 'GO_FEATURE_FLAG'

    no_go_fp = module.check_acceptance_criteria([
        _cam_report(10, 0, 14, 1),
        _cam_report(14, 0, 14, 0),
    ])
    assert no_go_fp['decision'] == 'NO_GO_KEEP_BASELINE'

    no_go_same = module.check_acceptance_criteria([
        _cam_report(14, 0, 14, 0),
        _cam_report(14, 0, 14, 0),
    ])
    assert no_go_same['decision'] == 'NO_GO_KEEP_BASELINE'


def test_run_final_test_evaluation_refuses_overwrite_and_checks_leakage(tmp_path):
    output_root = tmp_path / 'ext'
    data_dir = output_root / 'rehab24_6'
    data_dir.mkdir(parents=True)
    model_file = tmp_path / 'model.task'
    model_file.write_bytes(b'model')
    video_file = output_root / 'rehab24_6/videos/PM_999-Camera17-30fps.mp4'
    video_file.parent.mkdir(parents=True)
    video_file.write_bytes(b'video')

    (data_dir / 'videos_manifest.jsonl').write_text('\n'.join([
        json.dumps({'video_id': 'PM_999', 'subject_id': '9', 'camera': '17', 'split': 'test',
                    'path': 'rehab24_6/videos/PM_999-Camera17-30fps.mp4', 'frame_count': 2}),
        json.dumps({'video_id': 'PM_998', 'subject_id': '9', 'camera': '17', 'split': 'train',
                    'path': 'rehab24_6/videos/PM_998-Camera17-30fps.mp4', 'frame_count': 2}),
    ]) + '\n', encoding='utf8')
    (data_dir / 'paired_reps_manifest.jsonl').write_text(
        json.dumps({'video_id': 'PM_999', 'camera': '17', 'split': 'test', 'first_frame_source': 0,
                    'last_frame_source': 1, 'cam17_orientation': 'front'}) + '\n',
        encoding='utf8',
    )

    out_path = tmp_path / 'out.json'
    with pytest.raises(ValueError, match='Subject split leakage'):
        module.run_final_test_evaluation(
            pose_dir=tmp_path / 'pose', output_path=out_path,
            data_dir=data_dir, output_root=output_root, model_path=model_file,
        )

    out_path.write_text('{}', encoding='utf8')
    with pytest.raises(FileExistsError):
        module.run_final_test_evaluation(
            pose_dir=tmp_path / 'pose', output_path=out_path,
            data_dir=data_dir, output_root=output_root, model_path=model_file,
        )
