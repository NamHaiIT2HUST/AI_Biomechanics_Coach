import numpy as np
import pytest

from app.core.biomechanics_insights import (
    build_coaching_insights,
    calculate_shin_inclination,
    compute_rep_advanced_metrics,
    compute_session_consistency,
    estimate_camera_view,
)


def _frame_with_torso(ls_x, rs_x, ls_y=0.2, lh_y=0.6, lz=0.0, rz=0.0):
    return {
        'is_detected': True,
        'landmarks': [
            {'name': 'left_shoulder', 'x': ls_x, 'y': ls_y, 'visibility': 0.95},
            {'name': 'right_shoulder', 'x': rs_x, 'y': ls_y, 'visibility': 0.95},
            {'name': 'left_hip', 'x': ls_x, 'y': lh_y, 'visibility': 0.95},
            {'name': 'right_hip', 'x': rs_x, 'y': lh_y, 'visibility': 0.95},
        ],
        'world_landmarks': [
            {'name': 'left_shoulder', 'x': -0.15 if abs(rs_x - ls_x) > 0.1 else 0.0, 'y': 0.2, 'z': lz},
            {'name': 'right_shoulder', 'x': 0.15 if abs(rs_x - ls_x) > 0.1 else 0.0, 'y': 0.2, 'z': rz},
        ],
    }


def test_estimate_camera_view_distinguishes_side_front_and_diagonal():
    side_pose = {'width': 1000, 'height': 1000, 'frames': [_frame_with_torso(0.49, 0.51, lz=-0.18, rz=0.18) for _ in range(5)]}
    front_pose = {'width': 1000, 'height': 1000, 'frames': [_frame_with_torso(0.35, 0.65, lz=0.0, rz=0.02) for _ in range(5)]}
    diag_pose = {'width': 1000, 'height': 1000, 'frames': [_frame_with_torso(0.43, 0.57, lz=-0.08, rz=0.08) for _ in range(5)]}

    assert estimate_camera_view(side_pose)['estimated_view'] == 'side_90deg'
    assert estimate_camera_view(front_pose)['estimated_view'] == 'front_0deg'
    assert estimate_camera_view(diag_pose)['estimated_view'] == 'diagonal_45deg'


def test_shin_inclination_and_trunk_shin_alignment():
    # Vertical shin: knee directly above ankle -> 0 deg
    assert calculate_shin_inclination((100.0, 200.0), (100.0, 400.0)) == pytest.approx(0.0, abs=1e-3)
    # 45 deg forward shin
    assert calculate_shin_inclination((200.0, 300.0), (100.0, 400.0)) == pytest.approx(45.0, abs=1e-3)


def test_compute_rep_advanced_metrics_and_session_consistency():
    frames = []
    for i in range(40):
        t = abs(i - 20) / 18.0
        knee_x = 0.50 if t >= 1.0 else 0.50 + 0.20 * (1.0 - t)
        frames.append({
            'is_detected': True,
            'landmarks': [
                {'name': 'right_shoulder', 'x': 0.50 + 0.15 * max(0.0, 1.0 - t), 'y': 0.25, 'visibility': 0.95},
                {'name': 'right_hip', 'x': 0.50, 'y': 0.50, 'visibility': 0.95},
                {'name': 'right_knee', 'x': knee_x, 'y': 0.70, 'visibility': 0.95},
                {'name': 'right_ankle', 'x': 0.50, 'y': 0.90, 'visibility': 0.95},
            ],
        })
    pose = {'fps': 30.0, 'width': 600, 'height': 1000, 'frames': frames}
    rep = {'start_frame': 2, 'bottom_frame': 20, 'end_frame': 38, 'trunk_lean_at_bottom': 32.0, 'source_side': 'right'}
    adv = compute_rep_advanced_metrics(pose, rep, default_side='right')
    assert adv['shin_angle_at_bottom_deg'] is not None
    assert adv['peak_eccentric_vel_deg_s'] > 0
    assert adv['peak_concentric_vel_deg_s'] > 0
    assert 0.0 <= adv['smoothness_score'] <= 100.0

    reps = [
        {'min_knee_angle': 85.0, 'trunk_lean_at_bottom': 28.0, 'total_duration_s': 2.0,
         'advanced_metrics': {'peak_concentric_vel_deg_s': 120.0}},
        {'min_knee_angle': 92.0, 'trunk_lean_at_bottom': 36.0, 'total_duration_s': 2.4,
         'advanced_metrics': {'peak_concentric_vel_deg_s': 90.0}},
    ]
    summary = compute_session_consistency(reps)
    assert summary['available'] is True
    assert summary['concentric_vel_drop_pct'] == pytest.approx(25.0, abs=0.1)
    assert summary['trunk_drift_first_to_last_deg'] == pytest.approx(8.0, abs=0.1)
    assert summary['fatigue_indicator'] is True


def test_build_coaching_insights_respects_camera_view_and_quality():
    rep_bad_view = {'quality_status': 'no_low_visibility_detected', 'assessment': [{'rule_id': 'insufficient_depth', 'status': 'finding'}]}
    assert build_coaching_insights(rep_bad_view, camera_view='front_0deg') == []

    rep_good_view = {
        'quality_status': 'no_low_visibility_detected',
        'eccentric_duration_s': 0.6,
        'assessment': [{'rule_id': 'insufficient_depth', 'status': 'finding'}],
        'advanced_metrics': {'alignment_pattern': 'trunk_dominant', 'peak_eccentric_vel_deg_s': 240.0},
    }
    insights = build_coaching_insights(rep_good_view, camera_view='side_90deg')
    assert len(insights) == 3



def test_append_kinematic_assessments_flags_knee_dominant_bad_squat():
    from app.core.biomechanics_insights import append_kinematic_assessments
    from app.core.scoring import compute_session_form_score
    from app.services.coach_agent import build_structured_brief

    bad_rep = {
        'rep_id': 1,
        'bottom_frame': 54,
        'bottom_time_s': 1.8,
        'min_knee_angle': 59.1,
        'trunk_lean_at_bottom': 25.6,
        'quality_status': 'no_low_visibility_detected',
        'assessment': [
            {'rule_id': 'insufficient_depth', 'status': 'within_threshold', 'measured_value': 59.1, 'benchmark_value': 100.0},
            {'rule_id': 'excessive_trunk_lean', 'status': 'within_threshold', 'measured_value': 25.6, 'benchmark_value': 45.0},
        ],
        'advanced_metrics': {
            'shin_angle_at_bottom_deg': 43.5,
            'trunk_shin_diff_deg': -17.9,
            'alignment_pattern': 'shin_dominant',
            'peak_eccentric_vel_deg_s': 201.2,
            'smoothness_score': 79.9,
        },
    }
    rules = append_kinematic_assessments(bad_rep, camera_view='side_90deg')
    by_id = {r['rule_id']: r for r in rules}
    assert by_id['excessive_shin_angle']['status'] == 'finding'
    assert by_id['uncontrolled_descent']['status'] == 'finding'

    result = {'reps': [bad_rep], 'session_summary': {'fatigue_indicator': False}}
    score = compute_session_form_score(result)
    assert score is not None and score < 75

    brief = build_structured_brief(result)
    assert brief['verdict_tone'] == 'caution'
    assert 'gối' in brief['headline'].lower()
