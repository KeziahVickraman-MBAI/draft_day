import math

from fastapi.testclient import TestClient

import app as service


class FakeModel:
    """Deterministic stand-in so tests never download a model."""

    def embed(self, texts):
        import numpy as np

        for t in texts:
            v = np.array([len(t), t.count("a"), t.count("e"), 1.0], dtype=float)
            yield v / np.linalg.norm(v)


def client(monkeypatch):
    monkeypatch.setattr(service, "get_model", lambda: FakeModel())
    return TestClient(service.app)


def test_health_identifies_the_service():
    r = TestClient(service.app).get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["service"] == "draft-day-embed"


def test_embed_returns_one_unit_vector_per_text(monkeypatch):
    r = client(monkeypatch).post("/embed", json={"texts": ["handball goalkeeper", "xG model", "men's netball"]})
    assert r.status_code == 200
    body = r.json()
    assert body["service"] == "draft-day-embed"
    assert len(body["vectors"]) == 3
    assert body["dim"] == 4
    for v in body["vectors"]:
        assert math.isclose(math.sqrt(sum(x * x for x in v)), 1.0, rel_tol=1e-6)


def test_embed_rejects_empty(monkeypatch):
    r = client(monkeypatch).post("/embed", json={"texts": []})
    assert r.status_code == 400
