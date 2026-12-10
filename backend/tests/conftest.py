import os
import sys
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

_ROOT = Path(tempfile.mkdtemp(prefix="formchem-tests-"))
os.environ["FORMCHEM_DATA_DIR"] = str(_ROOT / "data")
os.environ["HOME"] = str(_ROOT / "home")
os.environ["PYTHON_KEYRING_BACKEND"] = "keyring.backends.fail.Keyring"
os.environ.pop("FORMCHEM_WINDOW_CLAIM_CODE", None)
os.environ.pop("FORMCHEM_WINDOW_KEY_STDOUT", None)
(_ROOT / "home").mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

ENGINE = "http://127.0.0.1:8220"


@pytest.fixture(scope="session")
def client():
    from app.main import app
    with TestClient(app, base_url=ENGINE) as c:
        yield c


@pytest.fixture(scope="session")
def window_headers(client):
    from app.core import window_key
    return {window_key.HEADER: window_key.KEY, "origin": ENGINE}


@pytest.fixture(scope="session")
def agent_headers(client):
    from app.core import agent_token
    token = agent_token.read()
    assert token
    return {"Authorization": "Bearer " + token}


@pytest.fixture()
def mcp(client, agent_headers):
    init = {"jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "pytest", "version": "1"}}}
    r = client.post("/mcp", json=init, headers=agent_headers)
    assert r.status_code == 200
    sid = r.headers.get("mcp-session-id")
    headers = {**agent_headers, **({"mcp-session-id": sid} if sid else {})}

    def call(name: str, arguments: dict) -> dict:
        body = {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": name, "arguments": arguments}}
        answer = client.post("/mcp", json=body, headers=headers)
        assert answer.status_code == 200
        return answer.json()["result"]

    return call
