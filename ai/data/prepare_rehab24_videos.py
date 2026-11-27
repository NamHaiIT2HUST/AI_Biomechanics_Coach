"""Extract verified REHAB24-6 squat videos and audit video metadata."""
from collections import Counter
import json
from pathlib import Path
import re
import zipfile

import cv2

from prepare_rehab24_metadata import OUTPUT as META, write_same_or_new
from prepare_squat_datasets import EXTERNAL, OUTPUT, digest, extract_entry

ARCHIVE = EXTERNAL / 'rehab24_6/videos.zip'
MD5 = 'ed183a245a1b171638e422f7a288e5a8'
PATTERN = re.compile(r'^Ex6/(PM_\d+)-Camera(17|18)-30fps(?:-transposed)?\.mp4$')


def main():
    if digest(ARCHIVE, 'md5') != MD5:
        raise ValueError('Video archive checksum mismatch')
    reps = [json.loads(line) for line in (META / 'manifest.jsonl').read_text(encoding='utf-8').splitlines()]
    expected = {(row['video_id'], row['camera']) for row in reps}
    rows = []
    with zipfile.ZipFile(ARCHIVE) as archive:
        members = [(name, PATTERN.fullmatch(name)) for name in archive.namelist()]
        members = [(name, match) for name, match in members if match]
        keys = [match.groups() for _, match in members]
        if len(keys) != len(set(keys)) or set(keys) != expected:
            raise ValueError('Archive squat cameras do not match source metadata')
        for member, match in members:
            video, camera = match.groups()
            target = Path('rehab24_6/videos') / Path(member).name
            path = extract_entry(archive, member, target)
            cap = cv2.VideoCapture(str(path))
            ok, frame = cap.read()
            fps = cap.get(cv2.CAP_PROP_FPS)
            frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            cap.release()
            relevant = [r for r in reps if (r['video_id'], r['camera']) == (video, camera)]
            readable = bool(ok and frame is not None and fps > 0 and frames > 0)
            rows.append({'video_id': video, 'camera': camera, 'split': relevant[0]['split'],
                         'subject_id': relevant[0]['subject_id'], 'path': target.as_posix(),
                         'source_member': member, 'readable_first_frame': readable,
                         'fps': fps, 'frame_count': frames,
                         'width': int(frame.shape[1]) if ok else None,
                         'height': int(frame.shape[0]) if ok else None,
                         'source_last_frame_in_bounds_zero_based': all(r['last_frame_source'] < frames for r in relevant),
                         'frame_index_convention': 'unverified'})
    report = {'videos': len(rows), 'unreadable': sum(not r['readable_first_frame'] for r in rows),
              'out_of_bounds_if_zero_based': sum(not r['source_last_frame_in_bounds_zero_based'] for r in rows),
              'splits': dict(Counter(r['split'] for r in rows)),
              'note': 'First-frame checks do not guarantee every frame decodes; indexing remains unverified.'}
    destination = OUTPUT / 'rehab24_6'
    write_same_or_new(destination / 'videos_manifest.jsonl', ''.join(json.dumps(r, sort_keys=True) + '\n' for r in rows))
    write_same_or_new(destination / 'videos_summary.json', json.dumps(report, indent=2, sort_keys=True) + '\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
