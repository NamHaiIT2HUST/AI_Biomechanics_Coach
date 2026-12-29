"""Advanced squat biomechanics insights grounded in sports-science literature.

Provides:
1. Advisory camera-view estimation from 2D/3D MediaPipe landmarks.
2. Trunk-to-shin parallelism and hip/knee dominance classification at bottom.
3. Peak eccentric/concentric knee angular velocities (deg/s) and smoothness.
4. Rep-to-rep consistency (CV%) and neuromuscular fatigue drift across a set.
5. Evidence-based coaching cues and corrective drill suggestions (non-clinical).
"""
import math
from typing import Any

import numpy as np

from app.core.geometry import calculate_angle_2d, calculate_trunk_lean
from app.core.smoothing import smooth_signal_1d


def calculate_shin_inclination(knee: dict[str, Any] | tuple[float, float], ankle: dict[str, Any] | tuple[float, float]) -> float:
    """Calculate forward shin (tibia) inclination angle from vertical (degrees, image coords)."""
    if isinstance(knee, dict):
        kx, ky = float(knee['x']), float(knee['y'])
    else:
        kx, ky = float(knee[0]), float(knee[1])
    if isinstance(ankle, dict):
        ax, ay = float(ankle['x']), float(ankle['y'])
    else:
        ax, ay = float(ankle[0]), float(ankle[1])

    vec = np.array([kx - ax, ky - ay], dtype=float)
    norm = float(np.linalg.norm(vec))
    if not math.isfinite(norm) or norm < 1e-7:
        return 0.0
    vertical = np.array([0.0, -1.0], dtype=float)
    cos_val = float(np.clip(np.dot(vec, vertical) / norm, -1.0, 1.0))
    return float(np.degrees(np.arccos(cos_val)))


def estimate_camera_view(pose: dict[str, Any]) -> dict[str, Any]:
    """Estimate advisory camera viewpoint (side_90deg / diagonal_45deg / front_0deg / unknown).

    Uses 2D shoulder/hip horizontal span relative to torso height, optionally
    supported by 3D world-landmark depth ratio when available.
    """
    frames = pose.get('frames', [])
    width = float(pose.get('width', 1.0))
    height = float(pose.get('height', 1.0))
    width_ratios: list[float] = []
    z_ratios: list[float] = []

    for frame in frames:
        if not frame.get('is_detected'):
            continue
        pts = {p.get('name'): p for p in frame.get('landmarks', []) if isinstance(p, dict)}
        req = ('left_shoulder', 'right_shoulder', 'left_hip', 'right_hip')
        if not all(name in pts for name in req):
            continue
        ls, rs, lh, rh = (pts[n] for n in req)
        if min(float(p.get('visibility', 0.0)) for p in (ls, rs, lh, rh)) < 0.35:
            continue

        sh_w = abs(float(rs['x']) - float(ls['x'])) * width
        hip_w = abs(float(rh['x']) - float(lh['x'])) * width
        torso_h = 0.5 * (abs(float(lh['y']) - float(ls['y'])) + abs(float(rh['y']) - float(rs['y']))) * height
        if torso_h > 1e-3 and math.isfinite(sh_w) and math.isfinite(hip_w):
            width_ratios.append((sh_w + hip_w) / (2.0 * torso_h))

        wpts = {p.get('name'): p for p in frame.get('world_landmarks', []) if isinstance(p, dict)}
        if 'left_shoulder' in wpts and 'right_shoulder' in wpts:
            wx = abs(float(wpts['right_shoulder']['x']) - float(wpts['left_shoulder']['x']))
            wz = abs(float(wpts['right_shoulder']['z']) - float(wpts['left_shoulder']['z']))
            if math.isfinite(wx) and math.isfinite(wz) and (wx + wz) > 1e-4:
                z_ratios.append(wz / (wx + wz))

    if len(width_ratios) < 3:
        return {
            'estimated_view': 'unknown',
            'confidence': 0.0,
            'median_width_ratio': None,
            'median_depth_ratio': None,
            'advisory_only': True,
        }

    med_w = float(np.median(width_ratios))
    med_z = float(np.median(z_ratios)) if z_ratios else None

    # Combine 2D width-to-torso ratio with 3D world Z-ratio when available.
    if med_w < 0.24 or (med_z is not None and med_z > 0.65 and med_w < 0.32):
        est = 'side_90deg'
        conf = min(0.95, max(0.55, 1.0 - med_w * 1.5))
    elif med_w > 0.42 or (med_z is not None and med_z < 0.25 and med_w > 0.34):
        est = 'front_0deg'
        conf = min(0.95, max(0.55, med_w * 1.4))
    else:
        est = 'diagonal_45deg'
        conf = 0.65

    return {
        'estimated_view': est,
        'confidence': round(float(conf), 2),
        'median_width_ratio': round(med_w, 3),
        'median_depth_ratio': round(med_z, 3) if med_z is not None else None,
        'advisory_only': True,
    }


def compute_rep_advanced_metrics(
    pose: dict[str, Any],
    rep: dict[str, Any],
    *,
    default_side: str,
) -> dict[str, Any]:
    """Compute trunk-shin parallelism, angular velocities, and movement smoothness for one rep."""
    frames = pose.get('frames', [])
    fps = float(pose.get('fps', 30.0))
    width = float(pose.get('width', 1.0))
    height = float(pose.get('height', 1.0))
    side = rep.get('source_side') or default_side

    lo = max(0, int(rep['start_frame']))
    hi = min(len(frames) - 1, int(rep['end_frame']))
    bottom = int(rep['bottom_frame'])

    knee_raw: list[float] = []
    shin_at_bottom: float | None = None
    trunk_at_bottom: float | None = rep.get('trunk_lean_at_bottom')

    for idx in range(lo, hi + 1):
        frame = frames[idx]
        pts = {p.get('name'): p for p in frame.get('landmarks', []) if isinstance(p, dict)}
        names = [f'{side}_{j}' for j in ('shoulder', 'hip', 'knee', 'ankle')]
        if not frame.get('is_detected') or any(n not in pts for n in names):
            knee_raw.append(float('nan'))
            continue
        coords = [(float(pts[n]['x']) * width, float(pts[n]['y']) * height) for n in names]
        knee_raw.append(calculate_angle_2d(*coords[1:]))
        if idx == bottom:
            shin_at_bottom = calculate_shin_inclination(coords[2], coords[3])
            if trunk_at_bottom is None:
                trunk_at_bottom = calculate_trunk_lean(coords[0], coords[1])

    trunk_shin_diff = None
    alignment_pattern = 'insufficient_data'
    if isinstance(trunk_at_bottom, (int, float)) and isinstance(shin_at_bottom, (int, float)):
        trunk_shin_diff = round(float(trunk_at_bottom - shin_at_bottom), 1)
        if abs(trunk_shin_diff) <= 12.0:
            alignment_pattern = 'balanced'
        elif trunk_shin_diff > 12.0:
            alignment_pattern = 'trunk_dominant'
        else:
            alignment_pattern = 'shin_dominant'

    peak_ecc_vel = None
    peak_con_vel = None
    smoothness_score = None
    if len(knee_raw) >= 5 and fps > 0:
        smooth_k = smooth_signal_1d(knee_raw, window_length=min(11, len(knee_raw) if len(knee_raw) % 2 else len(knee_raw) - 1))
        vel = np.gradient(smooth_k, 1.0 / fps)  # deg/s; negative = flexing (eccentric), positive = extending (concentric)
        rel_bottom = max(1, min(len(vel) - 2, bottom - lo))
        ecc_seg = vel[:rel_bottom + 1]
        con_seg = vel[rel_bottom:]
        peak_ecc_vel = round(float(abs(np.min(ecc_seg))), 1) if len(ecc_seg) else None
        peak_con_vel = round(float(max(0.0, np.max(con_seg))), 1) if len(con_seg) else None

        # Normalized smoothness indicator from 2nd derivative (acceleration RMS): 0..100 (higher = smoother).
        acc = np.gradient(vel, 1.0 / fps)
        acc_rms = float(np.sqrt(np.mean(acc ** 2))) if len(acc) else 0.0
        smoothness_score = round(float(100.0 * math.exp(-acc_rms / 1200.0)), 1)

    return {
        'shin_angle_at_bottom_deg': round(shin_at_bottom, 1) if shin_at_bottom is not None else None,
        'trunk_shin_diff_deg': trunk_shin_diff,
        'alignment_pattern': alignment_pattern,
        'peak_eccentric_vel_deg_s': peak_ecc_vel,
        'peak_concentric_vel_deg_s': peak_con_vel,
        'smoothness_score': smoothness_score,
    }


def compute_session_consistency(reps: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute rep-to-rep consistency (CV%) and fatigue drift across the set."""
    if not reps:
        return {'rep_count': 0, 'available': False}

    depths = [float(r['min_knee_angle']) for r in reps if isinstance(r.get('min_knee_angle'), (int, float))]
    trunks = [float(r['trunk_lean_at_bottom']) for r in reps if isinstance(r.get('trunk_lean_at_bottom'), (int, float))]
    durs = [float(r['total_duration_s']) for r in reps if isinstance(r.get('total_duration_s'), (int, float))]
    con_vels = [
        float(r['advanced_metrics']['peak_concentric_vel_deg_s'])
        for r in reps
        if isinstance(r.get('advanced_metrics', {}).get('peak_concentric_vel_deg_s'), (int, float))
    ]

    def _cv_pct(vals: list[float]) -> float | None:
        if len(vals) < 2:
            return None
        mean_v = float(np.mean(vals))
        if abs(mean_v) < 1e-6:
            return None
        return round(float(np.std(vals, ddof=0) / mean_v * 100.0), 1)

    vel_drop_pct = None
    if len(con_vels) >= 2 and con_vels[0] > 1e-3:
        vel_drop_pct = round(float((con_vels[0] - con_vels[-1]) / con_vels[0] * 100.0), 1)

    trunk_drift_deg = None
    if len(trunks) >= 2:
        trunk_drift_deg = round(float(trunks[-1] - trunks[0]), 1)

    fatigue_flag = bool(
        (vel_drop_pct is not None and vel_drop_pct >= 15.0)
        or (trunk_drift_deg is not None and trunk_drift_deg >= 6.0)
    )

    return {
        'rep_count': len(reps),
        'available': len(reps) >= 2,
        'mean_knee_depth_deg': round(float(np.mean(depths)), 1) if depths else None,
        'knee_depth_cv_pct': _cv_pct(depths),
        'mean_trunk_lean_deg': round(float(np.mean(trunks)), 1) if trunks else None,
        'trunk_lean_std_deg': round(float(np.std(trunks, ddof=0)), 1) if len(trunks) >= 2 else None,
        'tempo_cv_pct': _cv_pct(durs),
        'concentric_vel_drop_pct': vel_drop_pct,
        'trunk_drift_first_to_last_deg': trunk_drift_deg,
        'fatigue_indicator': fatigue_flag,
    }


SHIN_FORWARD_THRESHOLD_DEG = 35.5
ECCENTRIC_VEL_THRESHOLD_DEG_S = 170.0


def append_kinematic_assessments(rep: dict[str, Any], *, camera_view: str) -> list[dict[str, Any]]:
    """Append REHAB24-6 data-grounded shin-tracking and eccentric-control rules to rep['assessment']."""
    rules = list(rep.get('assessment') or [])
    existing_ids = {r.get('rule_id') for r in rules}
    adv = rep.get('advanced_metrics') or {}
    frame = int(rep.get('bottom_frame') or 0)
    qual_ok = rep.get('quality_status') == 'no_low_visibility_detected'

    specs = [
        (
            'excessive_shin_angle',
            'Góc đẩy gối / Ống chân',
            'shin_at_bottom',
            SHIN_FORWARD_THRESHOLD_DEG,
            'degree',
            adv.get('shin_angle_at_bottom_deg'),
            360.0,
        ),
        (
            'uncontrolled_descent',
            'Tốc độ hạ hông kiểm soát',
            'peak_eccentric_vel',
            ECCENTRIC_VEL_THRESHOLD_DEG_S,
            'deg_per_s',
            adv.get('peak_eccentric_vel_deg_s'),
            2000.0,
        ),
    ]

    for rule_id, name, metric, threshold, unit, val, upper in specs:
        if rule_id in existing_ids:
            continue
        item: dict[str, Any] = {
            'rule_id': rule_id,
            'name': name,
            'metric': metric,
            'benchmark_value': float(threshold),
            'operator': '>',
            'unit': unit,
            'evidence_frame': frame,
            'measured_value': None,
            'status': 'insufficient_data',
            'reason': None,
        }
        if camera_view != 'side_90deg':
            item['reason'] = 'unsupported_camera_view'
        elif not qual_ok:
            item['reason'] = 'pose_quality_not_sufficient'
        elif not isinstance(val, (int, float)) or isinstance(val, bool) or not math.isfinite(val) or not (0.0 <= val <= upper):
            item['reason'] = 'measurement_missing_or_invalid'
        else:
            fval = float(val)
            item['measured_value'] = fval
            # Also catch pronounced knee-dominant forward thrust (shin > 33.5 deg with trunk-shin diff < -14 deg)
            diff = adv.get('trunk_shin_diff_deg')
            shin_combo_fault = (
                rule_id == 'excessive_shin_angle'
                and fval > 33.5
                and isinstance(diff, (int, float))
                and float(diff) < -14.0
            )
            item['status'] = 'finding' if (fval > threshold or shin_combo_fault) else 'within_threshold'
        rules.append(item)

    rep['assessment'] = rules
    return rules


def build_coaching_insights(rep: dict[str, Any], *, camera_view: str) -> list[dict[str, str]]:
    """Generate actionable, non-clinical coaching cues and corrective drills per rep."""
    if camera_view != 'side_90deg' or rep.get('quality_status') != 'no_low_visibility_detected':
        return []

    insights: list[dict[str, str]] = []
    rules = {r['rule_id']: r for r in rep.get('assessment', [])}
    adv = rep.get('advanced_metrics', {})

    if rules.get('insufficient_depth', {}).get('status') == 'finding':
        insights.append({
            'focus': 'Độ sâu squat (Depth)',
            'cue': 'Hạ hông chậm và sâu hơn đến khi nếp gấp hông ngang hoặc thấp hơn gối nếu biên độ khớp cho phép.',
            'drill': 'Goblet Squat giữ đáy 2 giây + Box Squat ngang tầm song song.',
        })

    if rules.get('excessive_trunk_lean', {}).get('status') == 'finding' or adv.get('alignment_pattern') == 'trunk_dominant':
        insights.append({
            'focus': 'Cân bằng Thân – Ống chân',
            'cue': 'Giữ ngực mở và gồng chặt bụng (bracing) để trục lưng gần song song với ống chân, tránh gập thân kiểu good-morning.',
            'drill': 'Tempo Goblet Squat (3-1-1) + giãn cổ chân (Knee-to-Wall Dorsiflexion).',
        })

    if rules.get('excessive_shin_angle', {}).get('status') == 'finding':
        insights.append({
            'focus': 'Kiểm soát đẩy gối về trước (Knee Tracking)',
            'cue': 'Khởi động pha hạ bằng cách mở và lùi nhẹ hông ra sau (hip hinge) thay vì dồn toàn bộ trọng tâm đẩy gối trượt quá mạnh về phía mũi chân.',
            'drill': 'Box Squat lùi hông chạm ghế nhẹ (3 hiệp × 8 rep, giữ gót bám chặt sàn).',
        })

    ecc_dur = rep.get('eccentric_duration_s')
    peak_ecc = adv.get('peak_eccentric_vel_deg_s')
    if (
        rules.get('uncontrolled_descent', {}).get('status') == 'finding'
        or (isinstance(ecc_dur, (int, float)) and ecc_dur < 0.8)
        or (isinstance(peak_ecc, (int, float)) and peak_ecc > 170.0)
    ):
        insights.append({
            'focus': 'Kiểm soát pha hạ (Eccentric Control)',
            'cue': 'Hãm tốc độ hạ xuống trong 1,5–2,5 giây thay vì thả rơi tự do để giảm xung lực lên khớp gối.',
            'drill': 'Pause Squat (hạ 3 giây, dừng 1 giây ở đáy).',
        })

    if not insights:
        insights.append({
            'focus': 'Kỹ thuật ổn định trong ngưỡng tham khảo',
            'cue': 'Tiếp tục duy trì nhịp hạ có kiểm soát, độ sâu và độ cân bằng thân–ống chân đồng đều giữa các rep.',
            'drill': 'Giữ nguyên mức tải hoặc tăng dần biên độ kiểm soát theo giáo án.',
        })

    return insights
