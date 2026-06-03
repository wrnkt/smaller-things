from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    SECRET_KEY: str = "dev-secret-change-me"
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = "sqlite:///./smaller_things.db"
    ANTHROPIC_API_KEY: str = ""
    STRIPE_SECRET_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""
    STRIPE_PRICE_SPARK: str = ""
    STRIPE_PRICE_FLOW: str = ""
    STRIPE_PRICE_DEEP: str = ""
    FRONTEND_URL: str = "http://localhost:5173"

    class Config:
        env_file = ".env"


settings = Settings()

PLAN_LIMITS = {
    "free":  {"daily": 1,   "topic_slots": 0},
    "spark": {"daily": 5,   "topic_slots": 3},
    "flow":  {"daily": 999, "topic_slots": 99},
    "deep":  {"daily": 999, "topic_slots": 99},
}

STRIPE_PLAN_MAP = {
    "spark": "STRIPE_PRICE_SPARK",
    "flow":  "STRIPE_PRICE_FLOW",
    "deep":  "STRIPE_PRICE_DEEP",
}
