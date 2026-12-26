"""Starts the backend API.

Run it from the backend folder:
    .venv\\Scripts\\python -m uvicorn app.main:app --reload

Then open http://localhost:8000/docs to see and try every API.
The website uses this API now, and the Android app can use it later.
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import config
from app.database import pool
from app.routes import (
    admin_routes, auth_routes, notification_routes, student_routes, teacher_routes,
)


@asynccontextmanager
async def application_life(application):
    """Code before "yield" runs at start. Code after it runs at the end."""
    config.check_settings()
    pool.open(wait=True, timeout=10)
    yield
    pool.close()


app = FastAPI(title="Tuition Fee API", lifespan=application_life)

# A browser blocks calls between two addresses unless the API allows it.
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.FRONTEND_ORIGINS,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth_routes.router)
app.include_router(notification_routes.router)
app.include_router(student_routes.router)
app.include_router(teacher_routes.router)
app.include_router(admin_routes.router)


@app.get("/api/health", tags=["Health"])
def health_check():
    """AWS can call this to check that the application is running."""
    return {"status": "ok"}
