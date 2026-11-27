"""Validate REHAB24-6 squat annotations and create subject-disjoint manifests.

This does not download videos, infer bottom frames, or certify movement quality.
"""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path

from prepare_squat_datasets import group_splits

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'data/external/rehab24_6/Segmentation.csv'
OUTPUT = ROOT / 'data/external/prepared_squat/rehab24_6_metadata'
EXPECTED_MD5 = '90b8fbd7445dd050bf27b17126c78fbe'


def prepare(rows):
    squat = [row for row in rows if row['exercise_id'] == '6']
    if not squat:
        raise ValueError('No exercise 6 rows found')
    splits = group_splits(row['person_id'] for row in squat)
    seen = set()
    intervals = defaultdict(list)
    identity = {}
    result = []
    for row in squat:
        video, subject = row['video_id'], row['person_id']
        rep, first, last = (int(row[key]) for key in
                            ('repetition_number', 'first_frame', 'last_frame'))
        key = video, rep
        if key in seen or rep < 1 or first < 0 or last < first:
            raise ValueError(f'Invalid or duplicate interval: {key}')
        seen.add(key)
        if video in identity and identity[video] != subject:
            raise ValueError(f'Conflicting people for video {video}')
        identity[video] = subject
        intervals[video].append((first, last))
        if row['correctness'] not in ('0', '1') or row['mocap_erroneous'] not in ('0', '1'):
            raise ValueError(f'Invalid source label: {key}')
        for camera in ('17', '18'):
            extra = int(row[f'extra_person_in_cam{camera}'])
            if extra not in range(4):
                raise ValueError(f'Invalid extra-person flag: {key}')
            result.append({
                'dataset': 'REHAB24-6', 'video_id': video, 'subject_id': subject,
                'split': splits[subject], 'camera': camera, 'rep_id': rep,
                'first_frame_source': first, 'last_frame_source': last,
                'frame_index_convention': 'unverified',
                'correctness_source': int(row['correctness']),
                'mocap_erroneous': bool(int(row['mocap_erroneous'])),
                'extra_person': extra, 'cam17_orientation': row['cam17_orientation'],
                'needs_video_review': extra >= 2,
                'needs_mocap_review': row['mocap_erroneous'] == '1',
                'source_row': row,
            })
    for video, ranges in intervals.items():
        ranges.sort()
        if any(current[0] <= previous[1] for previous, current in zip(ranges, ranges[1:])):
            raise ValueError(f'Overlapping source intervals: {video}')
    return result


def write_same_or_new(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open('x', encoding='utf-8', newline='\n') as output:
            output.write(content)
    except FileExistsError:
        if path.read_text(encoding='utf-8') != content:
            raise FileExistsError(f'Refusing to overwrite different output: {path}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=SOURCE)
    parser.add_argument('--output', type=Path, default=OUTPUT)
    args = parser.parse_args()
    with args.source.open('rb') as source:
        checksum = hashlib.file_digest(source, 'md5').hexdigest()
    if checksum != EXPECTED_MD5:
        raise ValueError(f'Source checksum mismatch: {checksum}')
    with args.source.open(encoding='utf-8-sig', newline='') as source:
        rows = prepare(list(csv.DictReader(source, delimiter=';')))
    stats = {
        'source_md5': checksum,
        'unique_reps': len(rows) // 2,
        'camera_rep_rows': len(rows),
        'subjects': len({r['subject_id'] for r in rows}),
        'recordings': len({r['video_id'] for r in rows}),
        'subject_splits': dict(Counter({s: len({r['subject_id'] for r in rows if r['split'] == s})
                                        for s in ('train', 'validation', 'test')})),
        'camera_rows_needing_video_review': sum(r['needs_video_review'] for r in rows),
        'camera_rows_needing_mocap_review': sum(r['needs_mocap_review'] for r in rows),
        'video_availability': 'not_checked',
        'frame_index_convention': 'unverified',
    }
    manifest = ''.join(json.dumps(row, ensure_ascii=False, sort_keys=True) + '\n' for row in rows)
    write_same_or_new(args.output / 'manifest.jsonl', manifest)
    write_same_or_new(args.output / 'summary.json', json.dumps(stats, indent=2, sort_keys=True) + '\n')
    print(json.dumps(stats, indent=2))


if __name__ == '__main__':
    main()
