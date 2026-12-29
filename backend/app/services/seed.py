"""Idempotent demo account and sample biomechanics session seeder for local testing."""
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from app.services.analysis_store import AnalysisStore
from app.services.auth import hash_password


def _make_sample_result(
    *,
    filename: str,
    reps: list[tuple[float, float, float]],  # (min_knee, trunk_lean, smoothness)
    fatigue: bool = False,
) -> dict:
    rep_items = []
    for idx, (knee, trunk, smooth) in enumerate(reps, start=1):
        rep_items.append(
            {
                'rep_id': idx,
                'start_time_s': round((idx - 1) * 3.0 + 0.4, 2),
                'bottom_time_s': round((idx - 1) * 3.0 + 1.8, 2),
                'end_time_s': round((idx - 1) * 3.0 + 2.9, 2),
                'eccentric_duration_s': 1.4,
                'concentric_duration_s': 1.1,
                'min_knee_angle': knee,
                'trunk_lean_at_bottom': trunk,
                'quality_status': 'no_low_visibility_detected',
                'advanced_metrics': {
                    'shin_angle_at_bottom_deg': 26.0,
                    'trunk_shin_diff_deg': round(abs(trunk - 26.0), 1),
                    'alignment_pattern': 'trunk_dominant' if trunk > 45 else 'balanced',
                    'smoothness_score': smooth,
                },
                'assessment': [
                    {
                        'rule_id': 'insufficient_depth',
                        'name': 'Góc gối tại đáy',
                        'status': 'finding' if knee > 100 else 'within_threshold',
                        'measured_value': knee,
                        'benchmark_value': 100.0,
                        'operator': '>',
                        'reason': None,
                        'evidence_frame': idx * 45,
                    },
                    {
                        'rule_id': 'excessive_trunk_lean',
                        'name': 'Độ ngả thân tại đáy',
                        'status': 'finding' if trunk > 45 else 'within_threshold',
                        'measured_value': trunk,
                        'benchmark_value': 45.0,
                        'operator': '>',
                        'reason': None,
                        'evidence_frame': idx * 45,
                    },
                ],
            }
        )

    mean_knee = round(sum(r[0] for r in reps) / len(reps), 1)
    # Build smooth synthetic kinematics_series so Expert Mode chart works on seeded sessions
    import math

    time_s: list[float] = []
    knee_deg: list[float] = []
    trunk_deg: list[float] = []
    total_dur = len(reps) * 3.0
    steps = max(30, len(reps) * 20)
    for step in range(steps + 1):
        t = round((step / steps) * total_dur, 2)
        rep_idx = min(len(reps) - 1, int(t // 3.0))
        local_t = (t % 3.0) / 3.0
        depth = 0.5 - 0.5 * math.cos(local_t * math.pi * 2)
        target_k, target_tr, _ = reps[rep_idx]
        time_s.append(t)
        knee_deg.append(round(170.0 - depth * (170.0 - target_k), 1))
        trunk_deg.append(round(8.0 + depth * (target_tr - 8.0), 1))

    return {
        'schema_version': '1.0',
        'exercise_id': 'squat',
        'outcome': 'reps_detected',
        'video': {
            'filename': filename,
            'fps': 30.0,
            'width': 1280,
            'height': 720,
            'decoded_frames': len(reps) * 90,
            'duration_s': round(total_dur, 1),
            'camera_view': 'side_90deg',
            'estimated_camera_view': {'estimated_view': 'side_90deg', 'confidence': 0.91, 'advisory_only': True},
        },
        'pose': {'detected_frames': len(reps) * 90, 'detection_rate': 0.98, 'dominant_side': 'left'},
        'coverage': {'status': 'complete', 'missing_frames': 0},
        'detected_rep_count': len(reps),
        'reps': rep_items,
        'kinematics_series': {
            'dominant_side': 'left',
            'time_s': time_s,
            'knee_deg': knee_deg,
            'trunk_deg': trunk_deg,
        },
        'session_summary': {
            'rep_count': len(reps),
            'available': True,
            'mean_knee_depth_deg': mean_knee,
            'knee_depth_cv_pct': 4.1,
            'trunk_lean_std_deg': 2.3,
            'fatigue_indicator': fatigue,
        },
        'warnings': [],
    }


def _insert_seeded_session(store: AnalysisStore, *, user_id: str, days_ago: int, filename: str, result: dict) -> None:
    analysis_id = str(uuid4())
    ts = (datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat()
    video_name = analysis_id + '.mp4'
    import json

    payload = json.dumps(result, ensure_ascii=False, allow_nan=False)
    with store.connect() as conn:
        conn.execute(
            '''INSERT INTO analyses
               (id, status, created_at, updated_at, video_name, camera_view, result, error, user_id, original_filename)
               VALUES (?, 'completed', ?, ?, ?, 'side_90deg', ?, NULL, ?, ?)''',
            (analysis_id, ts, ts, video_name, payload, user_id, filename),
        )


def seed_demo_data(store: AnalysisStore) -> None:
    """Create default Admin and Demo User accounts + sample sessions if absent."""
    # 1. Admin account
    if store.get_user_by_email('admin@biomechanics.local') is None:
        store.create_user(
            email='admin@biomechanics.local',
            full_name='Quản trị viên Hệ thống',
            password_hash=hash_password('Admin123!'),
            fitness_level='advanced',
            profile_completed=True,
            role='admin',
        )

    # 2. Demo User 1 (progressing beginner -> good depth)
    user1 = store.get_user_by_email('user@biomechanics.local')
    if user1 is None:
        user1 = store.create_user(
            email='user@biomechanics.local',
            full_name='Nguyễn Minh Anh',
            password_hash=hash_password('User123!'),
            height_cm=172.0,
            weight_kg=66.5,
            fitness_level='beginner',
            training_goal='technique',
            profile_completed=True,
            role='user',
        )
        _insert_seeded_session(
            store,
            user_id=user1['id'],
            days_ago=9,
            filename='squat_tuan1_buoi1.mp4',
            result=_make_sample_result(
                filename='squat_tuan1_buoi1.mp4',
                reps=[(110.2, 39.0, 74.0), (107.8, 41.2, 76.0), (112.5, 43.5, 72.0)],
                fatigue=True,
            ),
        )
        _insert_seeded_session(
            store,
            user_id=user1['id'],
            days_ago=5,
            filename='squat_tuan2_buoi2.mp4',
            result=_make_sample_result(
                filename='squat_tuan2_buoi2.mp4',
                reps=[(97.4, 35.1, 82.0), (96.0, 36.2, 83.0), (101.2, 37.8, 79.0), (98.5, 36.0, 81.0)],
                fatigue=False,
            ),
        )
        _insert_seeded_session(
            store,
            user_id=user1['id'],
            days_ago=1,
            filename='squat_tuan3_buoi3.mp4',
            result=_make_sample_result(
                filename='squat_tuan3_buoi3.mp4',
                reps=[(88.6, 31.5, 88.0), (87.2, 32.1, 89.0), (89.4, 33.0, 87.0), (90.1, 32.8, 86.0)],
                fatigue=False,
            ),
        )

    elif user1.get('weight_kg') is None:
        store.update_user_profile(user1['id'], weight_kg=66.5, training_goal='technique', profile_completed=True)

    # 3. Demo User 2 (intermediate athlete with trunk lean + fatigue signal)
    user2 = store.get_user_by_email('athlete2@biomechanics.local')
    if user2 is None:
        user2 = store.create_user(
            email='athlete2@biomechanics.local',
            full_name='Trần Hoàng Nam',
            password_hash=hash_password('User123!'),
            height_cm=178.0,
            weight_kg=76.0,
            fitness_level='intermediate',
            training_goal='strength',
            profile_completed=True,
            role='user',
        )
        _insert_seeded_session(
            store,
            user_id=user2['id'],
            days_ago=6,
            filename='squat_heavy_set1.mp4',
            result=_make_sample_result(
                filename='squat_heavy_set1.mp4',
                reps=[(92.0, 46.8, 79.0), (93.5, 48.2, 77.0), (95.1, 51.0, 73.0)],
                fatigue=True,
            ),
        )
        _insert_seeded_session(
            store,
            user_id=user2['id'],
            days_ago=2,
            filename='squat_heavy_set2.mp4',
            result=_make_sample_result(
                filename='squat_heavy_set2.mp4',
                reps=[(90.4, 44.0, 83.0), (91.2, 46.5, 80.0), (92.8, 48.9, 76.0), (94.0, 50.2, 74.0)],
                fatigue=True,
            ),
        )
    elif user2.get('weight_kg') is None:
        store.update_user_profile(user2['id'], weight_kg=76.0, training_goal='strength', profile_completed=True)
