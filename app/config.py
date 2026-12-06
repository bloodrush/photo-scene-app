from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    anthropic_api_key: str

    # Model IDs — edit here only, never at call sites
    scene_analysis_model: str = "claude-sonnet-4-6"
    director_model: str = "claude-sonnet-4-6"

    # Timeouts (seconds)
    scene_analysis_timeout_s: int = 90
    director_timeout_s: int = 180
    place_lookup_timeout_s: int = 10


settings = Settings()
