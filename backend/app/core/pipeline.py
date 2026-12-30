"""Video-to-squat-assessment pipeline for the local MVP.

Results are experimental and the supplied camera view is not verified.
"""
import argparse
from dataclasses import asdict
import hashlib
import json
import math
from numbers import Real
from pathlib import Path

from app.config import settings
from app.core.biomechanics_insights import (
    append_kinematic_assessments,
    build_coaching_insights,
    compute_rep_advanced_metrics,
    compute_session_consistency,
    estimate_camera_view,
)
from app.core.evaluator import evaluate_squat, evaluate_squat_analysis
from app.core.evidence import render_rep_bottom_snapshots
from app.core.geometry import calculate_angle_2d, calculate_trunk_lean
from app.core.partial_landmark_analysis import analyze_detected_spans
from app.core.pose import PoseEngine
from app.core.smoothing import smooth_signal_1d


def load_squat_config(path=None):
    config_path = Path(path) if path is not None else settings.EXERCISES_CONFIG_DIR / 'squat.json'
    config = json.loads(config_path.read_text(encoding='utf8'))
    return config


def _parameters(config):
    if config.get('id') != 'squat':
        raise ValueError('Only squat is supported')
    counter = config.get('rep_counter', {})
    values = {
        'bottom_threshold': counter.get('enter_bottom_threshold'),
        'standing_threshold': counter.get('exit_top_threshold'),
        'min_duration_s': counter.get('min_duration_s'),
        'min_visibility': counter.get('min_visibility'),
        'prominence': config.get('phases', {}).get('bottom', {}).get('prominence'),
    }
    for name, value in values.items():
        if isinstance(value, bool) or not isinstance(value, Real) or not math.isfinite(value):
            raise ValueError(f'Invalid squat config value: {name}')
    if not 0 <= values['bottom_threshold'] < values['standing_threshold'] <= 180:
        raise ValueError('Invalid squat detection thresholds')
    if values['min_duration_s'] <= 0 or values['prominence'] <= 0 or not 0 <= values['min_visibility'] <= 1:
        raise ValueError('Invalid squat segmentation/visibility parameters')
    # Validate rules even if video has no detected reps.
    if not isinstance(config.get('rules'), list) or not config['rules']:
        raise ValueError('Squat config must define at least one rule')
    evaluate_squat({'bottom_frame': 0}, config, camera_view='unknown')
    return values


def _build_kinematics_series(pose, dominant_side, spans, max_points=450):
    """Build lightweight per-span smoothed knee/trunk trajectory for synced UI charting."""
    frames = pose['frames']
    n = len(frames)
    fps = float(pose['fps'])
    width, height = float(pose['width']), float(pose['height'])
    knee_all: list[float | None] = [None] * n
    trunk_all: list[float | None] = [None] * n
    joints_all: list[list[float] | None] = [None] * n

    for span in spans:
        lo, hi = int(span['start_frame']), int(span['end_frame'])
        if hi - lo + 1 < 3:
            continue
        raw_k, raw_t = [], []
        for idx in range(lo, hi + 1):
            pts = {p.get('name'): p for p in frames[idx].get('landmarks', []) if isinstance(p, dict)}
            joint_objs = [pts[f'{dominant_side}_{j}'] for j in ('shoulder', 'hip', 'knee', 'ankle')]
            norm_pts = [(float(p['x']), float(p['y'])) for p in joint_objs]
            min_vis = min(float(p.get('visibility', 0.0)) for p in joint_objs)
            in_bounds = all(-0.03 <= nx <= 1.03 and -0.03 <= ny <= 1.03 for nx, ny in norm_pts)
            coords = [(nx * width, ny * height) for nx, ny in norm_pts]
            raw_k.append(calculate_angle_2d(*coords[1:]))
            raw_t.append(calculate_trunk_lean(coords[0], coords[1]))
            if min_vis >= 0.35 and in_bounds:
                joints_all[idx] = [round(v, 3) for pair in norm_pts for v in pair]
        smooth_k = smooth_signal_1d(raw_k)
        smooth_t = smooth_signal_1d(raw_t)
        for offset, idx in enumerate(range(lo, hi + 1)):
            knee_all[idx] = round(float(smooth_k[offset]), 2)
            trunk_all[idx] = round(float(smooth_t[offset]), 2)

    stride = max(1, n // max_points) if n > max_points else 1
    indices = list(range(0, n, stride))
    if indices and indices[-1] != n - 1:
        indices.append(n - 1)
    return {
        'dominant_side': dominant_side,
        'time_s': [round(i / fps, 3) for i in indices],
        'knee_deg': [knee_all[i] for i in indices],
        'trunk_deg': [trunk_all[i] for i in indices],
        'joints': [joints_all[i] for i in indices],
    }


def analyze_squat_video(video_path, *, camera_view, config=None, engine=None, evidence_dir=None):
    """Run pose → kinematics → segmentation → evaluator on one local video.

    Does not store the video or output automatically; an injected engine can be
    used for integration testing. Frame times use nominal constant video FPS.
    """
    video = Path(video_path)
    if not video.is_file():
        raise FileNotFoundError(f'Video not found: {video}')
    if camera_view not in ('side_90deg', 'front_0deg', 'unknown'):
        raise ValueError('Invalid camera view')
    config = config if config is not None else load_squat_config()
    params = _parameters(config)
    engine = engine if engine is not None else PoseEngine(model_path=str(settings.MODEL_PATH))
    extraction = engine.extract_from_video(str(video))
    pose = asdict(extraction)
    if not pose['frames'] or extraction.total_frames != len(pose['frames']):
        raise ValueError('No usable decoded frames or inconsistent extraction metadata')
    raw_supp = config.get('rep_counter', {}).get('bilateral_supplement', False)
    if not isinstance(raw_supp, bool):
        raise ValueError('Invalid squat config value: bilateral_supplement')
    bilateral_supplement = raw_supp
    analysis = analyze_detected_spans(pose, **params, bilateral_supplement=bilateral_supplement)
    evaluation = evaluate_squat_analysis(analysis, config, camera_view=camera_view)
    evaluations = {item['rep_id']: item for item in evaluation['reps']}
    snapshots = (
        render_rep_bottom_snapshots(
            video, pose, analysis['reps'], Path(evidence_dir), default_side=analysis['dominant_side']
        )
        if evidence_dir is not None and analysis['reps']
        else {}
    )
    reps = []
    for rep in analysis['reps']:
        entry = dict(rep)
        entry['assessment'] = list(evaluations[rep['rep_id']]['rules'])
        entry['advanced_metrics'] = compute_rep_advanced_metrics(pose, entry, default_side=analysis['dominant_side'])
        append_kinematic_assessments(entry, camera_view=camera_view)
        entry['coaching_insights'] = build_coaching_insights(entry, camera_view=camera_view)
        if rep['rep_id'] in snapshots:
            entry['has_snapshot'] = True
        reps.append(entry)
    estimated_view = estimate_camera_view(pose)
    session_summary = compute_session_consistency(reps)
    warnings = [analysis['warning'], evaluation['warning']]
    if (
        camera_view == 'side_90deg'
        and estimated_view['estimated_view'] in ('front_0deg', 'diagonal_45deg')
        and estimated_view['confidence'] >= 0.6
    ):
        warnings.append(
            f"Advisory: estimated camera view is {estimated_view['estimated_view']} "
            f"(confidence {estimated_view['confidence']:.2f}), which may distort 2D side-view angles."
        )
    if analysis.get('supplemented_rep_count', 0) > 0:
        warnings.append('Experimental bilateral supplement added reps from the secondary side; verify against video.')
    if camera_view != 'side_90deg':
        warnings.append('Side-view metrics are unavailable for the supplied camera view.')
    if analysis['analyzed_frames'] > 0 and (
        analysis['out_of_frame_frames'] / analysis['analyzed_frames'] >= 0.5
    ):
        warnings.append(
            'Lower-body landmarks were outside the camera frame for most of the video; '
            'place the camera 2-3m away showing full body from head to ankle.'
        )
    min_fps = config.get('camera', {}).get('min_fps')
    if isinstance(min_fps, Real) and not isinstance(min_fps, bool) and extraction.fps < min_fps:
        warnings.append(f'Video FPS is below the configured recommendation of {min_fps}.')
    if not analysis['analyzed_frames']:
        outcome = 'insufficient_data'
    elif not reps:
        outcome = 'no_reps_detected'
    else:
        outcome = 'reps_detected'
    canonical_config = json.dumps(config, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf8')
    return {
        'schema_version': '1.0', 'exercise_id': 'squat', 'outcome': outcome,
        'video': {'filename': video.name, 'fps': extraction.fps, 'width': extraction.width,
                  'height': extraction.height, 'decoded_frames': extraction.total_frames,
                  'duration_s': extraction.total_frames / extraction.fps,
                  'camera_view': camera_view, 'camera_view_verification': 'user_supplied_unverified',
                  'estimated_camera_view': estimated_view},
        'pose': {'detected_frames': extraction.detected_frames_count, 'detection_rate': extraction.detection_rate,
                 'dominant_side': analysis['dominant_side'],
                 'supplemented_rep_count': analysis.get('supplemented_rep_count', 0)},
        'coverage': {'status': analysis['status'], 'missing_frames': analysis['missing_frames'],
                     'analyzed_frames': analysis['analyzed_frames'], 'low_visibility_frames': analysis['low_visibility_frames'],
                     'out_of_frame_frames': analysis['out_of_frame_frames'],
                     'short_motion_candidates': analysis['short_motion_candidates'],
                     'spans': analysis['spans'],
                     'warnings': analysis['warnings']},
        'config': {'sha256': hashlib.sha256(canonical_config).hexdigest(), 'parameters': params,
                   'count_mode': config.get('rep_counter', {}).get('mode', 'configured'),
                   'bilateral_supplement': bilateral_supplement,
                   'experimental': True},
        'detected_rep_count': len(reps), 'reps': reps,
        'session_summary': session_summary,
        'kinematics_series': _build_kinematics_series(pose, analysis['dominant_side'], analysis['spans']),
        'warnings': warnings,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('video', type=Path)
    parser.add_argument('--camera-view', required=True, choices=('side_90deg', 'front_0deg', 'unknown'))
    parser.add_argument('--config', type=Path)
    parser.add_argument('--output', type=Path, help='Write JSON to a new file; never overwrite')
    args = parser.parse_args()
    if args.output is not None and args.output.exists():
        parser.error('Output file already exists; choose a new path')
    result = analyze_squat_video(args.video, camera_view=args.camera_view, config=load_squat_config(args.config))
    payload = json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False)
    if args.output is None:
        print(payload)
    else:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open('x', encoding='utf8') as file:
            file.write(payload + '\n')
        print(f'Analysis written to {args.output}')


if __name__ == '__main__':
    main()
