import asyncio
import logging
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import auth as auth_router
from app.api.v1 import clients as clients_router
from app.api.v1 import templates as templates_router
from app.api.v1 import requests as requests_router
from app.api.v1 import client_requests as client_requests_router
from app.api.v1 import files as files_router
from app.api.v1 import audit as audit_router
from app.api.v1 import team as team_router
from app.core.config import settings
from app.db.session import SessionLocal
from app.services.reminders import send_due_reminders

logger = logging.getLogger("uvicorn.error")


def _run_due_reminders() -> int:
    db = SessionLocal()
    try:
        return send_due_reminders(db)
    finally:
        db.close()


async def _reminder_loop() -> None:
    # Shortly after startup, then on the interval. reminded_at stops a second email.
    await asyncio.sleep(8)
    while True:
        try:
            count = await asyncio.to_thread(_run_due_reminders)
            if count:
                logger.info("Due reminders sent: %s", count)
        except Exception as exc:
            logger.info("Due reminders failed: %s", type(exc).__name__)
        await asyncio.sleep(max(settings.REMINDER_INTERVAL_MINUTES, 1) * 60)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(_reminder_loop())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(title="IntakeFlow API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router, prefix="/api/v1")
app.include_router(clients_router.router, prefix="/api/v1")
app.include_router(templates_router.router, prefix="/api/v1")
app.include_router(requests_router.router, prefix="/api/v1")
app.include_router(client_requests_router.router, prefix="/api/v1")
app.include_router(files_router.router, prefix="/api/v1")
app.include_router(audit_router.router, prefix="/api/v1")
app.include_router(team_router.router, prefix="/api/v1")

@app.get("/")
def home():
    return {"message": "Welcome to IntakeFlow API", "status": "Running"}


@app.get("/health")
def health_check():
    return {"status": "healthy", "application": "IntakeFlow"}