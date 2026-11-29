"""Verify and extract original squat joint arrays; audit without changing labels."""
from collections import Counter
import json
from pathlib import Path
import re
import zipfile

import numpy as np

from prepare_rehab24_metadata import OUTPUT as META, write_same_or_new
from prepare_squat_datasets import EXTERNAL, OUTPUT, digest, extract_entry

SOURCES = {
    '2d': ('2d_joints.zip', 'dbfbc09d3f087482abc3f6c23bcf48bd',
           re.compile(r'^Ex6/(PM_\d+)-c(17|18)-(30|120)fps\.npy$')),
    '3d': ('3d_joints.zip', 'c75ae3fc13fcf16d7f4ca36b93849c74',
           re.compile(r'^Ex6/(PM_\d+)-(30|120)fps\.npy$')),
}


def audit_array(path, dimensions):
    array = np.load(path, allow_pickle=False, mmap_mode='r')
    expected_shape = (26, dimensions)
    if array.ndim != 3 or array.shape[1:] != expected_shape or not np.issubdtype(array.dtype, np.number):
        raise ValueError(f'Unexpected array structure: {path}: {array.shape}, {array.dtype}')
    finite = np.isfinite(array)
    return {'shape': list(array.shape), 'dtype': str(array.dtype),
            'nonfinite_values': int(finite.size - np.count_nonzero(finite))}


def expected_keys(kind, video_ids):
    if kind == '2d':
        return {(video, camera, str(fps)) for video in video_ids for camera in ('17', '18') for fps in (30, 120)}
    return {(video, str(fps)) for video in video_ids for fps in (30, 120)}


def main():
    reps = [json.loads(line) for line in (META / 'manifest.jsonl').read_text(encoding='utf-8').splitlines()]
    videos = [json.loads(line) for line in (OUTPUT / 'rehab24_6/videos_manifest.jsonl').read_text(encoding='utf-8').splitlines()]
    video_ids = {row['video_id'] for row in reps}
    video_info = {(r['video_id'], r['camera']): r for r in videos}
    if set(video_info) != {(r['video_id'], r['camera']) for r in reps}:
        raise ValueError('Video manifest does not match rep manifest')
    # Validate both archives before extracting either, and preserve originals.
    for filename, md5, _ in SOURCES.values():
        if digest(EXTERNAL / 'rehab24_6' / filename, 'md5') != md5:
            raise ValueError(f'Archive checksum mismatch: {filename}')
    rows = []
    for kind, (filename, _, pattern) in SOURCES.items():
        with zipfile.ZipFile(EXTERNAL / 'rehab24_6' / filename) as archive:
            matches = [(name, pattern.fullmatch(name)) for name in archive.namelist()]
            matches = [(name, match) for name, match in matches if match]
            keys = [match.groups() for _, match in matches]
            if len(keys) != len(set(keys)) or set(keys) != expected_keys(kind, video_ids):
                raise ValueError(f'Unexpected or missing {kind} squat arrays')
            for member, match in matches:
                groups = match.groups()
                video, fps = groups[0], int(groups[-1])
                camera = groups[1] if kind == '2d' else None
                target = Path('rehab24_6/joints') / kind / Path(member).name
                path = extract_entry(archive, member, target)
                relevant = [r for r in reps if r['video_id'] == video]
                stats = audit_array(path, 2 if kind == '2d' else 4)
                rows.append({'video_id': video, 'camera': camera, 'fps': fps, 'kind': kind,
                             'path': target.as_posix(), 'source_member': member,
                             'subject_id': relevant[0]['subject_id'], 'split': relevant[0]['split'], **stats})
    by_key = {(r['kind'], r['video_id'], r['camera'], r['fps']): r for r in rows}
    pairs = []
    for kind, video, camera, fps in sorted(by_key, key=str):
        if fps != 30:
            continue
        row = by_key[(kind, video, camera, 30)]
        high = by_key[(kind, video, camera, 120)]
        low_array = np.load(OUTPUT / row['path'], allow_pickle=False, mmap_mode='r')
        high_array = np.load(OUTPUT / high['path'], allow_pickle=False, mmap_mode='r')
        sampled = high_array[::4]
        same = sampled.shape == low_array.shape and bool(np.allclose(sampled, low_array, equal_nan=True))
        cameras = (camera,) if camera else ('17', '18')
        for cam in cameras:
            v = video_info[(video, cam)]
            pairs.append({'kind': kind, 'video_id': video, 'camera': cam,
                          'samples_30fps': row['shape'][0], 'video_frames': v['frame_count'],
                          'samples_minus_video_frames': row['shape'][0] - v['frame_count'],
                          'matches_120fps_every_fourth': same,
                          'frame_alignment_verified': False})
    summary = {'arrays': len(rows), 'arrays_with_nonfinite_values': sum(r['nonfinite_values'] > 0 for r in rows),
               'arrays_by_kind': dict(Counter(r['kind'] for r in rows)),
               'sample_minus_frame_counts': dict(Counter(str(r['samples_minus_video_frames']) for r in pairs)),
               'sampled_120fps_mismatches': sum(not r['matches_120fps_every_fourth'] for r in pairs),
               'frame_alignment_verified': False,
               'warning': 'Different skeleton from MediaPipe; 3D fourth channel not interpreted.'}
    destination = OUTPUT / 'rehab24_6'
    paired_reps = []
    for rep in reps:
        video, camera = rep['video_id'], rep['camera']
        video_row = video_info[(video, camera)]
        joints_2d = by_key[('2d', video, camera, 30)]
        joints_3d = by_key[('3d', video, None, 30)]
        last = rep['last_frame_source']
        in_bounds = all(last < count for count in (video_row['frame_count'], joints_2d['shape'][0], joints_3d['shape'][0]))
        paired_reps.append({**rep, 'video_path': video_row['path'],
                            'joints_2d_path': joints_2d['path'], 'joints_3d_path': joints_3d['path'],
                            'last_frame_in_bounds_if_zero_based': in_bounds,
                            'frame_alignment_verified': False,
                            'ready_for_frame_aligned_training': False})
    summary['rep_camera_rows'] = len(paired_reps)
    summary['rep_camera_rows_out_of_bounds_if_zero_based'] = sum(not r['last_frame_in_bounds_if_zero_based'] for r in paired_reps)
    for name, records in [('joints_manifest.jsonl', rows), ('alignment_audit.jsonl', pairs),
                          ('paired_reps_manifest.jsonl', paired_reps)]:
        write_same_or_new(destination / name, ''.join(json.dumps(r, sort_keys=True) + '\n' for r in records))
    write_same_or_new(destination / 'joints_summary.json', json.dumps(summary, indent=2, sort_keys=True) + '\n')
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()
