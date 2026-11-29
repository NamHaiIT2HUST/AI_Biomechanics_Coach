import importlib.util
from pathlib import Path
import sys

import numpy as np
import pytest


DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('prepare_rehab24_joints', DATA_DIR / 'prepare_rehab24_joints.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_audit_tracks_nonfinite_values_without_changing_source(tmp_path):
    path = tmp_path / 'joints.npy'
    array = np.zeros((3, 26, 2))
    array[1, 0, 0] = np.nan
    np.save(path, array)
    before = path.read_bytes()
    result = module.audit_array(path, 2)
    assert result['shape'] == [3, 26, 2]
    assert result['nonfinite_values'] == 1
    assert path.read_bytes() == before


def test_audit_rejects_wrong_skeleton_and_object_arrays(tmp_path):
    path = tmp_path / 'joints.npy'
    np.save(path, np.zeros((2, 33, 2)))
    with pytest.raises(ValueError, match='Unexpected array structure'):
        module.audit_array(path, 2)
    np.save(path, np.array([{'unsafe': True}], dtype=object))
    with pytest.raises(ValueError):
        module.audit_array(path, 2)


def test_expected_arrays_keep_cameras_and_sampling_rates_distinct():
    assert len(module.expected_keys('2d', {'PM_008', 'PM_022'})) == 8
    assert len(module.expected_keys('3d', {'PM_008', 'PM_022'})) == 4
    assert ('PM_008', '17', '30') in module.expected_keys('2d', {'PM_008'})
