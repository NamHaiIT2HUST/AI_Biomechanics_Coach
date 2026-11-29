"""Summarize source QC flags and optionally decode complete video streams."""
import argparse
from collections import Counter
import json
from pathlib import Path

import cv2

from prepare_rehab24_metadata import write_same_or_new
from prepare_squat_datasets import OUTPUT, digest

ROOT = OUTPUT / 'rehab24_6'


def qc_flags(rep):
    flags = []
    if rep['needs_video_review']:
        flags.append('extra_person_visible')
    if rep['needs_mocap_review']:
        flags.append('source_mocap_error')
    if not rep['last_frame_in_bounds_if_zero_based']:
        flags.append('source_last_frame_out_of_range_if_zero_based')
    flags.append('frame_alignment_unverified')
    return flags


def decode_video(path):
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        cap.release()
        raise ValueError(f'Could not open {path}')
    decoded = 0
    try:
        while True:
            ok, _ = cap.read()
            if not ok:
                break
            decoded += 1
    finally:
        cap.release()
    return decoded


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--decode-all', action='store_true', help='Decode all frames; may take considerable time')
    args = parser.parse_args()
    reps = [json.loads(line) for line in (ROOT / 'paired_reps_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    videos = [json.loads(line) for line in (ROOT / 'videos_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    audit = []
    for rep in reps:
        audit.append({**rep, 'quality_flags': qc_flags(rep), 'source_label_reviewed': False,
                      'ready_for_frame_aligned_training': False})
    counts = Counter(flag for row in audit for flag in row['quality_flags'])
    summary = {'rep_camera_rows': len(audit), 'source_flag_counts_camera_rows': dict(counts),
               'unique_reps': len({(r['video_id'], r['rep_id']) for r in reps}),
               'unique_reps_with_mocap_errors': len({(r['video_id'], r['rep_id']) for r in reps if r['needs_mocap_review']}),
               'unique_reps_with_extra_person_in_either_camera': len({(r['video_id'], r['rep_id']) for r in reps if r['needs_video_review']}),
               'full_video_decode_performed': args.decode_all}
    if args.decode_all:
        checks = []
        for row in videos:
            path = OUTPUT / row['path']
            sha256 = digest(path, 'sha256')
            cache = ROOT / 'decode_checks' / f"{row['video_id']}_c{row['camera']}.json"
            if cache.exists():
                check = json.loads(cache.read_text(encoding='utf8'))
                if (check.get('video_sha256') != sha256 or check.get('reported_frames') != row['frame_count']
                        or check.get('video_id') != row['video_id'] or check.get('camera') != row['camera']):
                    raise ValueError(f'Existing decode report does not match video: {cache}')
            else:
                decoded = decode_video(path)
                check = {'video_id': row['video_id'], 'camera': row['camera'], 'video_sha256': sha256,
                         'reported_frames': row['frame_count'], 'decoded_frames': decoded,
                         'matches_reported': decoded == row['frame_count']}
                write_same_or_new(cache, json.dumps(check, indent=2, sort_keys=True) + '\n')
            checks.append(check)
            print(f"{row['video_id']} c{row['camera']}: {check['decoded_frames']}/{row['frame_count']}", flush=True)
        summary['videos_decoded'] = len(checks)
        summary['video_frame_count_mismatches'] = sum(not c['matches_reported'] for c in checks)
        write_same_or_new(ROOT / 'full_decode_audit.jsonl', ''.join(json.dumps(r, sort_keys=True) + '\n' for r in checks))
    suffix = '_with_decode' if args.decode_all else ''
    write_same_or_new(ROOT / 'quality_review_manifest.jsonl', ''.join(json.dumps(r, sort_keys=True) + '\n' for r in audit))
    write_same_or_new(ROOT / f'quality_summary{suffix}.json', json.dumps(summary, indent=2, sort_keys=True) + '\n')
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
