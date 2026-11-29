"""Produce visual QC contact sheets for train videos; no automatic alignment claims."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from prepare_squat_datasets import OUTPUT

ROOT = OUTPUT / 'rehab24_6'
EDGES = [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (3, 6), (6, 7), (7, 8),
         (8, 9), (9, 10), (3, 11), (11, 12), (12, 13), (13, 14), (14, 15),
         (0, 16), (16, 17), (17, 18), (18, 19), (19, 20),
         (0, 21), (21, 22), (22, 23), (23, 24), (24, 25)]


def paint(frame, points, label):
    height, width = frame.shape[:2]
    scale = min(480 / width, 400 / height)
    panel = cv2.resize(frame, (round(width * scale), round(height * scale)))
    xy = np.rint(points * scale).astype(np.int64)
    for a, b in EDGES:
        if all(0 <= xy[i, 0] < panel.shape[1] and 0 <= xy[i, 1] < panel.shape[0] for i in (a, b)):
            cv2.line(panel, tuple(xy[a]), tuple(xy[b]), (0, 255, 255), 2, cv2.LINE_AA)
    for x, y in xy:
        if 0 <= x < panel.shape[1] and 0 <= y < panel.shape[0]:
            cv2.circle(panel, (int(x), int(y)), 3, (0, 0, 255), -1)
    canvas = np.zeros((430, 500, 3), dtype=np.uint8)
    canvas[:panel.shape[0], :panel.shape[1]] = panel
    cv2.putText(canvas, label, (5, 420), cv2.FONT_HERSHEY_SIMPLEX, .48, (255, 255, 255), 1)
    return canvas


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'alignment_review_train')
    args = parser.parse_args()
    rows = [json.loads(line) for line in (ROOT / 'paired_reps_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    groups = {}
    for row in rows:
        if row['split'] == 'train':
            groups.setdefault((row['video_id'], row['camera']), []).append(row)
    args.output.mkdir(parents=True, exist_ok=True)
    for (video, camera), reps in sorted(groups.items()):
        reps.sort(key=lambda row: row['first_frame_source'])
        selections = [reps[0], reps[len(reps) // 2], reps[-1]]
        points = np.load(OUTPUT / reps[0]['joints_2d_path'], allow_pickle=False, mmap_mode='r')
        cap = cv2.VideoCapture(str(OUTPUT / reps[0]['video_path']))
        panels = []
        try:
            for rep in selections:
                for frame_id in (rep['first_frame_source'], (rep['first_frame_source'] + rep['last_frame_source']) // 2):
                    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_id)
                    ok, frame = cap.read()
                    if not ok or frame_id >= len(points):
                        raise ValueError(f'Cannot read {video} camera {camera} frame {frame_id}')
                    panels.append(paint(frame, points[frame_id], f'{video} c{camera} rep {rep["rep_id"]} frame {frame_id}'))
        finally:
            cap.release()
        target = args.output / f'{video}_camera{camera}.jpg'
        if target.exists():
            raise FileExistsError(f'Refusing to overwrite {target}')
        sheet = np.concatenate([np.concatenate(panels[i:i+2], axis=1) for i in (0, 2, 4)], axis=0)
        if not cv2.imwrite(str(target), sheet):
            raise OSError(f'Failed to write {target}')
        print(target)


if __name__ == '__main__':
    main()
