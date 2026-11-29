import importlib.util
from pathlib import Path
import sys

DATA_DIR = Path(__file__).resolve().parents[2] / 'ai' / 'data'
sys.path.insert(0, str(DATA_DIR))
spec = importlib.util.spec_from_file_location('benchmark_rehab24_rep_count', DATA_DIR / 'benchmark_rehab24_rep_count.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_interval_matching_is_one_to_one_and_reports_false_negatives():
    references = [{'first_frame_source': 10, 'last_frame_source': 20},
                  {'first_frame_source': 30, 'last_frame_source': 40}]
    assert module.compare_intervals(references, [15, 16, 50]) == {
        'reference_reps': 2, 'predicted_reps': 3, 'matched': 1,
        'unmatched_reference': 1, 'unmatched_predictions': 2}
