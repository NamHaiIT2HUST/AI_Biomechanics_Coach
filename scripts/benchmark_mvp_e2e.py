"""End-to-end FastAPI TestClient + real MediaPipe Heavy benchmark for the local MVP."""
import json
import os
from pathlib import Path
import platform
import shutil
import sys
import time

import cv2
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))

from app.main import create_app


def _wait_completed(client: TestClient, analysis_id: str, timeout: float = 180.0) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        resp = client.get(f'/api/v1/analyses/{analysis_id}')
        assert resp.status_code == 200, resp.text
        data = resp.json()
        if data['status'] in ('completed', 'failed'):
            return data
        time.sleep(0.1)
    raise TimeoutError(f'Analysis {analysis_id} timed out')


def run_case(client: TestClient, storage: Path, video_path: Path, *, camera_view: str, count_mode: str, bilateral_supplement: bool) -> dict:
    assert video_path.is_file(), f'Missing video: {video_path}'
    t0 = time.perf_counter()
    with video_path.open('rb') as stream:
        resp = client.post(
            '/api/v1/analyses',
            files={'file': (video_path.name, stream, 'video/mp4')},
            data={
                'exercise_id': 'squat',
                'camera_view': camera_view,
                'count_mode': count_mode,
                'bilateral_supplement': str(bilateral_supplement).lower(),
            },
        )
    assert resp.status_code == 202, resp.text
    analysis_id = resp.json()['id']

    job = _wait_completed(client, analysis_id)
    elapsed_s = time.perf_counter() - t0
    assert job['status'] == 'completed', f'Job failed: {job}'
    result = job['result']

    # Verify video streaming & HTTP Range 206 support.
    v_resp = client.get(f'/api/v1/analyses/{analysis_id}/video')
    assert v_resp.status_code == 200
    r_resp = client.get(f'/api/v1/analyses/{analysis_id}/video', headers={'Range': 'bytes=0-1023'})
    assert r_resp.status_code == 206

    # Verify bottom-frame evidence snapshots for every detected rep.
    snapshots_ok = 0
    for rep in result['reps']:
        if rep.get('has_snapshot'):
            s_resp = client.get(f'/api/v1/analyses/{analysis_id}/reps/{rep["rep_id"]}/snapshot')
            assert s_resp.status_code == 200 and s_resp.headers['content-type'] == 'image/jpeg'
            assert s_resp.content[:2] == b'\xff\xd8'
            snapshots_ok += 1

    # Verify camera_view != side_90deg refuses rule conclusions.
    if camera_view != 'side_90deg':
        for rep in result['reps']:
            for rule in rep['assessment']:
                assert rule['status'] == 'insufficient_data'
                assert rule['reason'] == 'unsupported_camera_view'

    # Verify clean deletion of video and evidence directory.
    d_resp = client.delete(f'/api/v1/analyses/{analysis_id}')
    assert d_resp.status_code == 204
    assert not (storage / 'evidence' / analysis_id).exists()
    assert not any(p.name.startswith(analysis_id) for p in (storage / 'videos').iterdir())

    decoded_frames = result['video']['decoded_frames']
    return {
        'video': video_path.name,
        'camera_view': camera_view,
        'count_mode': count_mode,
        'bilateral_supplement': bilateral_supplement,
        'decoded_frames': decoded_frames,
        'elapsed_s': round(elapsed_s, 3),
        'effective_fps': round(decoded_frames / elapsed_s, 2) if elapsed_s > 0 else 0.0,
        'outcome': result['outcome'],
        'coverage_status': result['coverage']['status'],
        'detected_rep_count': result['detected_rep_count'],
        'supplemented_rep_count': result['pose'].get('supplemented_rep_count', 0),
        'snapshots_verified': snapshots_ok,
        'short_motion_candidates': len(result['coverage'].get('short_motion_candidates', [])),
    }


def main():
    storage = ROOT / 'data/outputs/e2e_bench_tmp'
    if storage.exists():
        shutil.rmtree(storage)

    cases = [
        ('data/raw/squats_bad/test_squat.mp4', 'side_90deg', 'standard', False),
        ('data/raw/squats_bad/test_squat.mp4', 'side_90deg', 'fast', True),
        ('data/raw/squats_bad/test_squat.mp4', 'front_0deg', 'standard', False),
        ('data/raw/squats_good/sample_squat.mp4', 'side_90deg', 'standard', False),
    ]
    results = []
    try:
        with TestClient(create_app(storage_dir=storage)) as client:
            assert client.get('/health').status_code == 200
            for rel_path, view, mode, supp in cases:
                row = run_case(
                    client, storage, ROOT / rel_path,
                    camera_view=view, count_mode=mode, bilateral_supplement=supp,
                )
                results.append(row)
                print(json.dumps(row, ensure_ascii=False), flush=True)
    finally:
        if storage.exists():
            shutil.rmtree(storage)

    report = {
        'environment': {
            'os': platform.platform(),
            'python': platform.python_version(),
            'processor': platform.processor(),
            'cpu_count': os.cpu_count(),
        },
        'cases': results,
    }
    out_path = ROOT / 'data/outputs/e2e_benchmark_report.json'
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(f'Saved report to {out_path}')


if __name__ == '__main__':
    main()
