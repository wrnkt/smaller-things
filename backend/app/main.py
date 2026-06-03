from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
from .database import init_db
from .config import settings
from .routers import auth, tidbits, feed, users, payments, ingest
from .auth import require_admin
from .services.ai import generate_tidbit

app = FastAPI(
    title="Smaller Things API",
    description="Backend for the Smaller Things knowledge drip app",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_URL, "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(auth.router)
app.include_router(tidbits.router)
app.include_router(feed.router)
app.include_router(users.router)
app.include_router(payments.router)
app.include_router(ingest.router)


@app.on_event("startup")
def startup():
    init_db()


@app.get("/health")
def health():
    return {"status": "ok", "version": "0.1.0"}


# AI generation endpoint (admin only)
class GenerateRequest(BaseModel):
    topic: str
    type: str


@app.post("/admin/generate")
async def admin_generate(req: GenerateRequest, _=Depends(require_admin)):
    try:
        result = await generate_tidbit(req.topic, req.type)
        return result
    except Exception as e:
        raise HTTPException(500, f"Generation failed: {str(e)}")
