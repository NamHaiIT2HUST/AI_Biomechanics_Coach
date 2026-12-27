from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import secrets

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.admin import router as admin_router
from app.api.analyses import router
from app.api.auth import router as auth_router
from app.api.coach import router as coach_router
from app.config import settings
from app.core.pipeline import analyze_squat_video
from app.services.analysis_store import AnalysisStore
from app.services.seed import seed_demo_data


def create_app(
    *,
    storage_dir: Path | None = None,
    runner=None,
    max_upload_bytes: int | None = None,
    max_pending_jobs: int | None = None,
):
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        store = AnalysisStore(Path(storage_dir) if storage_dir is not None else settings.ANALYSES_DIR)
        store.mark_interrupted()
        store.purge_expired_sessions()
        if storage_dir is None:
            seed_demo_data(store)
        app.state.analysis_store = store
        app.state.analysis_runner = runner if runner is not None else analyze_squat_video
        app.state.max_upload_bytes = max_upload_bytes if max_upload_bytes is not None else settings.MAX_UPLOAD_BYTES
        if app.state.max_upload_bytes <= 0:
            raise ValueError('Upload limit must be positive')
        app.state.max_pending_jobs = max_pending_jobs if max_pending_jobs is not None else settings.MAX_PENDING_JOBS
        app.state.media_secret = secrets.token_bytes(32)
        app.state.login_failures = {}
        app.state.analysis_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix='analysis')
        try:
            yield
        finally:
            app.state.analysis_executor.shutdown(wait=True)

    app = FastAPI(title=settings.APP_NAME, version=settings.APP_VERSION,
                  description='Hệ thống phân tích video động tác gym.', lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS,
                       allow_credentials=True, allow_methods=['GET', 'POST', 'PATCH', 'DELETE'], allow_headers=['*'])
    app.include_router(auth_router)
    app.include_router(admin_router)
    app.include_router(coach_router)
    app.include_router(router)

    @app.get('/')
    def read_root():
        return {'app': settings.APP_NAME, 'version': settings.APP_VERSION, 'status': 'online', 'docs_url': '/docs'}

    @app.get('/health')
    def health_check():
        return {'status': 'healthy', 'app': settings.APP_NAME, 'version': settings.APP_VERSION}

    return app


app = create_app()
