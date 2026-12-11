"""Draft Day embeddings service.

POST /embed {"texts": [...]} -> {"service", "model", "dim", "vectors"}
GET  /health -> {"ok", "service", "model"}

Runs locally with fastembed (ONNX, no API key). The model downloads once on first use.
"""
from __future__ import annotations

import os
from pathlib import Path
from contextlib import asynccontextmanager
from functools import lru_cache

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

SERVICE = "draft-day-embed"
MODEL_NAME = os.environ.get("EMBED_MODEL", "BAAI/bge-small-en-v1.5")
MAX_TEXTS = 2000
# The model ships inside the deployment (backend/model_cache), so nothing is downloaded at
# runtime. This matters on serverless, where the first download can hang or time out.
BUNDLED_CACHE = Path(__file__).parent / "model_cache"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load the model when the service starts, so the first /embed call is not the one that
    # downloads it (on serverless a cold start would otherwise time the caller out).
    if os.environ.get("EMBED_WARM", "1") == "1":
        try:
            get_model()
        except Exception as exc:  # never keep the service down because the warm-up failed
            print(f"embed warm-up failed: {exc!r}")
    yield


app = FastAPI(title="Draft Day embeddings", lifespan=lifespan)


class EmbedRequest(BaseModel):
    texts: list[str] = Field(default_factory=list)


@lru_cache(maxsize=1)
def get_model():
    if BUNDLED_CACHE.is_dir() and MODEL_NAME == "BAAI/bge-small-en-v1.5":
        os.environ["HF_HUB_OFFLINE"] = "1"  # never try the network for the bundled model
        from fastembed import TextEmbedding

        return TextEmbedding(model_name=MODEL_NAME, cache_dir=str(BUNDLED_CACHE))

    from fastembed import TextEmbedding

    return TextEmbedding(model_name=MODEL_NAME)


def embed(texts: list[str]) -> list[list[float]]:
    model = get_model()
    return [vec.tolist() for vec in model.embed(texts)]


@app.get("/health")
def health() -> dict:
    return {"ok": True, "service": SERVICE, "model": MODEL_NAME}


@app.post("/embed")
def embed_route(req: EmbedRequest) -> dict:
    if not req.texts:
        raise HTTPException(status_code=400, detail="texts is empty")
    if len(req.texts) > MAX_TEXTS:
        raise HTTPException(status_code=413, detail=f"at most {MAX_TEXTS} texts")
    texts = [t.strip()[:2000] or "(empty)" for t in req.texts]
    vectors = embed(texts)
    return {"service": SERVICE, "model": MODEL_NAME, "dim": len(vectors[0]), "vectors": vectors}
