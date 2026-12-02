"""Generate visual QC sheets and a separate manual-review template for REHAB24-6 train supplements.

Only train pose caches with verified video/model SHA-256 provenance are eligible.
Never modifies source labels, never touches validation/test, and refuses to overwrite existing files.
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys

import cv2
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'backend'))

from app.config import settings
from app.core.geometry import calculate_angle_2d
from app.core.partial_landmark_analysis import analyze_detected_spans
from app.core.pipeline import _parameters, load_squat_config
from app.core.pose import POSE_CONNECTIONS
from app.core.smoothing import smooth_signal_1d
from benchmark_rehab24_rep_count import sha256
from prepare_squat_datasets import OUTPUT
from summarize_rehab24_train import conservative_supplements

DATA = OUTPUT / 'rehab24_6'
VALID_REVIEW_LABELS = ('valid', 'duplicate', 'uncertain')


def _compute_side_knee_series(pose: dict, side: str) -> np.ndarray:
    """Compute smoothed knee angle series for one side on complete pose data."""
    width = float(pose['width'])
    height = float(pose['height'])
    angles = []
    for frame in pose['frames']:
        points = {p.get('name'): p for p in frame.get('landmarks', [])}
        hip = points.get(f'{side}_hip')
        knee = points.get(f'{side}_knee')
        ankle = points.get(f'{side}_ankle')
        if not frame.get('is_detected') or not (hip and knee and ankle):
            angles.append(np.nan)
            continue
        coords = [(float(p['x']) * width, float(p['y']) * height) for p in (hip, knee, ankle)]
        angles.append(calculate_angle_2d(*coords))
    return smooth_signal_1d(angles)


def _draw_side_skeleton(image: np.ndarray, landmarks: list[dict], side: str, color: tuple[int, int, int]) -> np.ndarray:
    """Draw unilateral skeleton connections for the specified side."""
    h, w = image.shape[:2]
    out = image.copy()
    side_ids = {11, 13, 15, 23, 25, 27, 29, 31} if side == 'left' else {12, 14, 16, 24, 26, 28, 30, 32}
    points = {}
    for lm in landmarks:
        if lm.get('id') in side_ids and lm.get('visibility', 0.0) > 0.3:
            points[lm['id']] = (int(lm['x'] * w), int(lm['y'] * h))
    for a, b in POSE_CONNECTIONS:
        if a in points and b in points:
            cv2.line(out, points[a], points[b], color, 3, cv2.LINE_AA)
    for px, py in points.values():
        cv2.circle(out, (px, py), 5, (255, 255, 255), -1, cv2.LINE_AA)
        cv2.circle(out, (px, py), 6, color, 2, cv2.LINE_AA)
    return out


def _fit_panel(image: np.ndarray, label: str, target_w: int = 440, target_h: int = 380) -> np.ndarray:
    """Resize frame to fit panel and render a readable header bar."""
    h, w = image.shape[:2]
    scale = min(target_w / w, (target_h - 32) / h)
    resized = cv2.resize(image, (max(1, round(w * scale)), max(1, round(h * scale))))
    canvas = np.zeros((target_h, target_w, 3), dtype=np.uint8)
    x_off = (target_w - resized.shape[1]) // 2
    y_off = 32 + ((target_h - 32) - resized.shape[0]) // 2
    canvas[y_off:y_off + resized.shape[0], x_off:x_off + resized.shape[1]] = resized
    cv2.putText(canvas, label, (10, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (240, 240, 240), 1, cv2.LINE_AA)
    return canvas


def _render_trajectory_plot(
    left_angles: np.ndarray,
    right_angles: np.ndarray,
    candidate: dict,
    baseline_reps: list[dict],
    source_refs: list[dict],
    supplement_side: str,
    baseline_side: str,
    title: str,
    width_px: int = 1320,
    height_px: int = 360,
) -> np.ndarray:
    """Render dual-side knee angle plot around the candidate into a BGR numpy image."""
    n = len(left_angles)
    win_start = max(0, candidate['start_frame'] - 60)
    win_end = min(n - 1, candidate['end_frame'] + 60)
    frames = np.arange(win_start, win_end + 1)

    fig = Figure(figsize=(width_px / 100, height_px / 100), dpi=100)
    canvas = FigureCanvasAgg(fig)
    ax = fig.add_subplot(111)

    ax.plot(frames, left_angles[win_start:win_end + 1], color='#2563EB',
            linewidth=2.2 if supplement_side == 'left' else 1.4,
            linestyle='-' if supplement_side == 'left' else '--',
            label=f'Left knee ({"SUPP" if supplement_side == "left" else "BASE"})')
    ax.plot(frames, right_angles[win_start:win_end + 1], color='#16A34A',
            linewidth=2.2 if supplement_side == 'right' else 1.4,
            linestyle='-' if supplement_side == 'right' else '--',
            label=f'Right knee ({"SUPP" if supplement_side == "right" else "BASE"})')

    ax.axvspan(candidate['start_frame'], candidate['end_frame'], color='#06B6D4', alpha=0.22, label='Supplement span')
    ax.scatter([candidate['bottom_frame']], [candidate['min_knee_angle']], color='#DC2626', s=70, zorder=6,
               label=f'Supp bottom f{candidate["bottom_frame"]} ({candidate["min_knee_angle"]:.1f}°)')

    labeled_base = False
    for b in baseline_reps:
        if b['end_frame'] >= win_start and b['start_frame'] <= win_end:
            ax.axvspan(b['start_frame'], b['end_frame'], color='#9CA3AF', alpha=0.25,
                       label='Baseline rep' if not labeled_base else None)
            labeled_base = True

    labeled_src = False
    for s in source_refs:
        if s['last_frame_source'] >= win_start and s['first_frame_source'] <= win_end:
            ax.axvline(s['first_frame_source'], color='#D97706', linestyle=':', linewidth=1.6,
                       label='Source interval' if not labeled_src else None)
            ax.axvline(s['last_frame_source'], color='#D97706', linestyle=':', linewidth=1.6)
            labeled_src = True

    ax.axhline(150.0, color='#6B7280', linestyle=':', linewidth=1.0, alpha=0.7)
    ax.axhline(160.0, color='#374151', linestyle=':', linewidth=1.0, alpha=0.7)
    ax.set_xlim(win_start, win_end)
    ax.set_ylim(30, 185)
    ax.set_xlabel('Frame index (0-based)')
    ax.set_ylabel('Smoothed knee angle (deg)')
    ax.set_title(title, fontsize=10, fontweight='bold')
    ax.grid(True, linestyle=':', alpha=0.5)
    ax.legend(loc='lower right', fontsize=8, ncol=3, framealpha=0.9)
    fig.tight_layout()

    canvas.draw()
    rgba = np.asarray(canvas.buffer_rgba())
    return cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGR)


def _matching_source_context(refs: list[dict], candidate: dict) -> list[dict]:
    """Return read-only source intervals overlapping or containing the candidate."""
    matches = []
    for r in refs:
        if r['first_frame_source'] <= candidate['end_frame'] and candidate['start_frame'] <= r['last_frame_source']:
            matches.append({
                'rep_id': r['rep_id'],
                'first_frame_source': r['first_frame_source'],
                'last_frame_source': r['last_frame_source'],
                'bottom_in_source_interval': r['first_frame_source'] <= candidate['bottom_frame'] <= r['last_frame_source'],
                'cam17_orientation': r.get('cam17_orientation'),
                'extra_person': r.get('extra_person'),
                'mocap_erroneous': r.get('mocap_erroneous'),
                'quality_flags': r.get('quality_flags', []),
            })
    return matches


def generate_review_package(
    pose_dir: Path,
    output_dir: Path,
    *,
    data_dir: Path = DATA,
    output_root: Path = OUTPUT,
    model_path: Path | None = None,
) -> dict:
    """Build QC sheets and manual review JSONL template for train-only supplement candidates."""
    review_jsonl = output_dir / 'manual_review_train.jsonl'
    sheets_dir = output_dir / 'sheets'
    if review_jsonl.exists():
        raise FileExistsError(f'Refusing to overwrite {review_jsonl}')

    video_rows = [json.loads(line) for line in (data_dir / 'videos_manifest.jsonl').read_text(encoding='utf8').splitlines()]
    quality_path = data_dir / 'quality_review_manifest.jsonl'
    ref_source_path = quality_path if quality_path.exists() else (data_dir / 'paired_reps_manifest.jsonl')
    ref_rows = [json.loads(line) for line in ref_source_path.read_text(encoding='utf8').splitlines()]

    subjects = defaultdict(set)
    for row in video_rows:
        subjects[row['subject_id']].add(row['split'])
    if any(len(splits) != 1 for splits in subjects.values()):
        raise ValueError('Subject split leakage detected in manifest')

    train_videos = sorted((r for r in video_rows if r['split'] == 'train'), key=lambda r: (r['video_id'], r['camera']))
    if not train_videos:
        raise ValueError('No train videos found in manifest')

    params = _parameters(load_squat_config())
    model_hash = sha256(model_path if model_path is not None else settings.MODEL_PATH)

    sheets_dir.mkdir(parents=True, exist_ok=True)
    records = []

    for video in train_videos:
        video_id, camera = video['video_id'], video['camera']
        cache_path = pose_dir / f'{video_id}_c{camera}.json'
        if not cache_path.exists():
            raise FileNotFoundError(f'Missing pose cache: {cache_path}')
        cache = json.loads(cache_path.read_text(encoding='utf8'))
        provenance, pose = cache['provenance'], cache['pose']
        expected = {
            'dataset': 'REHAB24-6',
            'video_id': video_id,
            'camera': camera,
            'split': 'train',
            'video_sha256': sha256(output_root / video['path']),
            'model_sha256': model_hash,
        }
        if any(provenance.get(k) != v for k, v in expected.items()):
            raise ValueError(f'Pose provenance mismatch: {video_id} camera {camera}')
        if pose['total_frames'] != len(pose['frames']) or pose['total_frames'] != video['frame_count']:
            raise ValueError(f'Pose frame count mismatch: {video_id} camera {camera}')

        baseline = analyze_detected_spans(pose, **params)
        baseline_side = baseline['dominant_side']
        supplement_side = 'right' if baseline_side == 'left' else 'left'
        other = analyze_detected_spans(dict(pose, dominant_side=supplement_side), **params)
        supplements = conservative_supplements(baseline, other)
        if not supplements:
            continue

        refs = [r for r in ref_rows if r['video_id'] == video_id and r['camera'] == camera and r['split'] == 'train']
        left_angles = _compute_side_knee_series(pose, 'left')
        right_angles = _compute_side_knee_series(pose, 'right')

        cap = cv2.VideoCapture(str(output_root / video['path']))
        if not cap.isOpened():
            raise ValueError(f'Cannot open video {video["path"]}')
        try:
            for idx, cand in enumerate(supplements, start=1):
                candidate_id = f'{video_id}_c{camera}_supp_{idx:02d}'
                sheet_rel = f'sheets/{candidate_id}_f{cand["bottom_frame"]}.jpg'
                sheet_path = output_dir / sheet_rel
                if sheet_path.exists():
                    raise FileExistsError(f'Refusing to overwrite {sheet_path}')

                panels = []
                for tag, f_idx in (('START', cand['start_frame']), ('BOTTOM', cand['bottom_frame']), ('END', cand['end_frame'])):
                    cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
                    ok, frame = cap.read()
                    if not ok:
                        raise ValueError(f'Cannot read {video_id} c{camera} frame {f_idx}')
                    landmarks = pose['frames'][f_idx]['landmarks']
                    annotated = _draw_side_skeleton(frame, landmarks, baseline_side, (0, 140, 255))
                    annotated = _draw_side_skeleton(annotated, landmarks, supplement_side, (0, 255, 128))
                    panels.append(_fit_panel(annotated, f'{tag} f{f_idx} ({f_idx / pose["fps"]:.2f}s)'))

                top_row = np.concatenate(panels, axis=1)
                src_ctx = _matching_source_context(refs, cand)
                orient_str = ','.join(str(c['cam17_orientation']) for c in src_ctx) if src_ctx else 'none'
                extra_str = ','.join(str(c['extra_person']) for c in src_ctx) if src_ctx else '0'
                plot_title = (
                    f'{candidate_id} | sub={video["subject_id"]} | base={baseline_side} -> supp={supplement_side} | '
                    f'dur={cand["total_duration_s"]:.2f}s | min_knee={cand["min_knee_angle"]:.1f}deg | '
                    f'cam17_orient={orient_str} | extra_person={extra_str}'
                )
                bottom_row = _render_trajectory_plot(
                    left_angles, right_angles, cand, baseline['reps'], refs,
                    supplement_side, baseline_side, plot_title, width_px=top_row.shape[1],
                )
                sheet = np.concatenate([top_row, bottom_row], axis=0)
                if not cv2.imwrite(str(sheet_path), sheet):
                    raise OSError(f'Failed to write {sheet_path}')

                records.append({
                    'candidate_id': candidate_id,
                    'video_id': video_id,
                    'subject_id': video['subject_id'],
                    'camera': camera,
                    'split': 'train',
                    'baseline_side': baseline_side,
                    'supplement_side': supplement_side,
                    'start_frame': cand['start_frame'],
                    'bottom_frame': cand['bottom_frame'],
                    'end_frame': cand['end_frame'],
                    'start_time_s': cand['start_time_s'],
                    'bottom_time_s': cand['bottom_time_s'],
                    'end_time_s': cand['end_time_s'],
                    'total_duration_s': cand['total_duration_s'],
                    'min_knee_angle': cand['min_knee_angle'],
                    'quality_status': cand['quality_status'],
                    'source_context': src_ctx,
                    'sheet_path': sheet_rel,
                    'review_label': None,
                    'reviewer': None,
                    'reviewed_at': None,
                    'notes': '',
                })
        finally:
            cap.release()

    with review_jsonl.open('x', encoding='utf8') as out:
        for rec in records:
            out.write(json.dumps(rec, ensure_ascii=False, allow_nan=False) + '\n')

    return {'total_candidates': len(records), 'review_jsonl': str(review_jsonl), 'sheets_dir': str(sheets_dir)}


def summarize_reviews(review_jsonl: Path) -> dict:
    """Summarize manual review labels without modifying source data."""
    rows = [json.loads(line) for line in review_jsonl.read_text(encoding='utf8').splitlines() if line.strip()]
    counts = Counter()
    by_camera = defaultdict(Counter)
    by_subject = defaultdict(Counter)
    by_orientation = defaultdict(Counter)
    unreviewed = 0

    for row in rows:
        label = row.get('review_label')
        if label is None:
            unreviewed += 1
            label_key = 'unreviewed'
        elif label not in VALID_REVIEW_LABELS:
            raise ValueError(f'Invalid review_label {label!r} for {row.get("candidate_id")}')
        else:
            label_key = label
        counts[label_key] += 1
        by_camera[row['camera']][label_key] += 1
        by_subject[str(row['subject_id'])][label_key] += 1
        orients = {str(c.get('cam17_orientation')) for c in row.get('source_context', []) if c.get('cam17_orientation')}
        orient_key = '+'.join(sorted(orients)) if orients else 'none'
        by_orientation[orient_key][label_key] += 1

    return {
        'total_candidates': len(rows),
        'unreviewed': unreviewed,
        'label_counts': dict(counts),
        'by_camera': {k: dict(v) for k, v in sorted(by_camera.items())},
        'by_subject': {k: dict(v) for k, v in sorted(by_subject.items())},
        'by_cam17_orientation': {k: dict(v) for k, v in sorted(by_orientation.items())},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pose-dir', type=Path, default=ROOT / 'data/outputs/rehab24_pose')
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'data/outputs/rehab24_supplement_review')
    parser.add_argument('--summarize', type=Path, help='Summarize an existing manual_review_train.jsonl file')
    args = parser.parse_args()

    if args.summarize is not None:
        print(json.dumps(summarize_reviews(args.summarize), ensure_ascii=False, indent=2))
        return

    summary = generate_review_package(args.pose_dir, args.output_dir)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
