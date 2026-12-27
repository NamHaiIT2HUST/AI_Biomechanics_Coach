from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent
DATA_DIR = PROJECT_ROOT / 'data'


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(PROJECT_ROOT / '.env', BACKEND_DIR / '.env'),
        env_file_encoding='utf-8',
        extra='ignore',
    )
    APP_NAME: str = 'AI Biomechanics Coach API'
    APP_VERSION: str = '0.2.0'
    DEBUG: bool = False
    CORS_ORIGINS: list[str] = ['http://localhost:3000', 'http://127.0.0.1:3000']
    DATA_PATH: Path = DATA_DIR
    RAW_VIDEO_DIR: Path = DATA_DIR / 'raw'
    OUTPUT_OVERLAY_DIR: Path = DATA_DIR / 'outputs' / 'overlays'
    OUTPUT_FRAME_DIR: Path = DATA_DIR / 'outputs' / 'evidence_frames'
    EXERCISES_CONFIG_DIR: Path = BACKEND_DIR / 'app' / 'exercises'
    MODEL_PATH: Path = PROJECT_ROOT / 'ai' / 'models' / 'pretrained' / 'pose_landmarker_heavy.task'
    ANALYSES_DIR: Path = DATA_DIR / 'outputs' / 'analyses'
    MAX_UPLOAD_BYTES: int = 100 * 1024 * 1024
    MAX_PENDING_JOBS: int = 8
    LOGIN_MAX_FAILURES_PER_MIN: int = 10
    MEDIA_TICKET_TTL_S: int = 3600

    # AI Coach Agent settings (Gemini for dev/testing, OpenAI for demo, offline fallback)
    AI_COACH_PROVIDER: str = 'auto'
    GEMINI_API_KEY: str = ''
    GEMINI_API_KEY_FALLBACK: str = ''
    GEMINI_MODEL: str = 'gemini-3.1-flash-lite'
    OPENAI_API_KEY: str = ''
    OPENAI_MODEL: str = 'gpt-4o-mini'
    AI_COACH_TIMEOUT_S: float = 25.0


settings = Settings()
