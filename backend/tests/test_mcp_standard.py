import asyncio
import os
import stat
import time

import pytest

from app.core import agent_token, config, window_key
from app.routers import mcp as mcp_router
from app.services import agent_paths, bridge, consent

SMILES = "CCO\n"


def _text(result: dict) -> str:
    return " ".join(c.get("text", "") for c in result.get("content", []))


def _agent_dir():
    return agent_paths.agent_dir()


@pytest.fixture()
def allow(monkeypatch):
    async def yes(*_a, **_k):
        return None
    monkeypatch.setattr(consent, "refusal", yes)


def test_window_key_claim_needs_the_code(client, monkeypatch):
    assert not hasattr(window_key, "CLAIM_CODE")
    assert os.environ.get(window_key.CLAIM_ENV) is None
    monkeypatch.setattr(window_key, "_CLAIM", {"given": True, "digest": None, "announced": False})
    assert client.post("/api/window/key", json={}).status_code == 404
    code = "c" * 24
    monkeypatch.setattr(window_key, "_CLAIM", {"given": True, "digest": window_key._digest(code), "announced": False})
    monkeypatch.setattr(window_key, "STATE", {"claimed": False, "secondClaim": False})
    assert client.post("/api/window/key", json={"code": "wrong" * 5}).status_code == 403
    assert client.post("/api/window/key").status_code == 403
    first = client.post("/api/window/key", json={"code": code})
    assert first.status_code == 200 and first.json()["key"] == window_key.KEY
    assert client.post("/api/window/key", json={"code": code}).status_code == 409


def _session(monkeypatch, tmp_path, code: str | None):
    import hashlib
    import hmac
    import json
    seal = hmac.new(code.encode(), window_key.SESSION_FILE.encode(), hashlib.sha256).digest() if code else None
    monkeypatch.setattr(window_key, "_CLAIM", {"given": bool(code), "digest": window_key._digest(code) if code else None, "announced": False, "seal": seal})
    monkeypatch.setattr(window_key, "STATE", {"claimed": False, "secondClaim": False})
    monkeypatch.setattr(window_key, "_DIGESTS", {"key": window_key._digest("real-key")})
    monkeypatch.setattr(window_key, "_SESSION", {"path": None})
    target = tmp_path / window_key.SESSION_FILE

    def plant(record: dict, mode: int = 0o600) -> None:
        if target.exists():
            target.unlink()
        target.write_text(json.dumps(record))
        os.chmod(target, mode)

    return target, plant


def test_session_record_cannot_be_planted(monkeypatch, tmp_path):
    code = "k" * 24
    _, plant = _session(monkeypatch, tmp_path, code)
    planted = window_key._digest("attacker-key")
    plant({"code": window_key._digest(code).hex(), "key": planted.hex()})
    assert window_key.restore(tmp_path) is False and window_key._DIGESTS["key"] != planted
    plant({"key": planted.hex(), "mac": "00" * 32})
    assert window_key.restore(tmp_path) is False and window_key._DIGESTS["key"] != planted


def test_session_record_round_trip_needs_a_private_file(monkeypatch, tmp_path):
    code = "r" * 24
    target, _ = _session(monkeypatch, tmp_path, code)
    window_key._SESSION["path"] = target
    window_key.STATE["claimed"] = True
    window_key._save()
    saved = target.read_text()
    assert window_key._digest(code).hex() not in saved
    if os.name != "nt":
        os.chmod(target, 0o644)
        window_key.STATE["claimed"] = False
        assert window_key.restore(tmp_path) is False
        os.chmod(target, 0o600)
    window_key.STATE["claimed"] = False
    assert window_key.restore(tmp_path) is True


def test_no_restore_without_a_claim_code(monkeypatch, tmp_path):
    _, plant = _session(monkeypatch, tmp_path, None)
    plant({"key": "00" * 32, "mac": "00" * 32})
    assert window_key.restore(tmp_path) is False


def test_claim_line_only_on_a_terminal(monkeypatch, capsys):
    monkeypatch.setattr(window_key, "_CLAIM", {"given": False, "digest": None, "announced": False})
    monkeypatch.setattr(window_key, "_tty", lambda: False)
    assert window_key.announce("http://127.0.0.1:8220") is False
    assert "claim=" not in capsys.readouterr().err
    monkeypatch.setattr(window_key, "_tty", lambda: True)
    assert window_key.announce("http://127.0.0.1:8220") is True
    assert "#claim=" in capsys.readouterr().err
    assert isinstance(window_key._CLAIM["digest"], bytes)


@pytest.mark.parametrize("path", ["/api/settings", "/api/documents", "/api//settings", "/api/x/../settings", "/api/./settings"])
def test_api_is_deny_by_default(client, path):
    assert client.get(path).status_code == 403


def test_window_key_opens_the_api(client, window_headers):
    assert client.get("/api/settings", headers=window_headers).status_code == 200


def test_agent_key_reaches_only_mcp_and_reads(client, agent_headers):
    assert client.get("/api/settings", headers=agent_headers).status_code == 403
    assert client.post("/api/settings", json={"locale": "en"}, headers=agent_headers).status_code == 403
    assert client.get("/api/structures", headers=agent_headers).status_code == 200
    assert client.post("/api/structures", json={}, headers=agent_headers).status_code == 403


def test_mcp_without_a_key_is_403_not_401(client):
    r = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert r.status_code == 403
    assert client.post("/mcp", json={}, headers={"Authorization": "Bearer nope"}).status_code == 403


def test_agent_key_file_is_private_and_only_its_digest_is_kept(client):
    path = agent_token._STATE["path"]
    assert path is not None and path.is_file()
    if os.name != "nt":
        assert stat.S_IMODE(path.stat().st_mode) == 0o600
    raw = agent_token.read()
    assert raw not in repr(agent_token._STATE)
    assert agent_token.valid("Bearer " + raw) and not agent_token.valid("Bearer x" + raw)


def _signed(path: str, query: str = "", exp: int | None = None) -> str:
    exp = exp or int(time.time()) + 600
    sig = window_key.sign(path, exp, query)
    return f"{path}?{query + '&' if query else ''}fcx={exp}&fcs={sig}"


def test_signed_reads(client):
    path = "/api/structures/none/picture.svg"
    assert client.get(path).status_code == 403
    assert client.get(_signed(path, "rev=1")).status_code != 403
    assert client.get(_signed(path, "rev=1").replace("rev=1", "rev=2")).status_code == 403
    assert client.get(_signed(path, exp=int(time.time()) - 5)).status_code == 403
    assert client.get(_signed(path, exp=int(time.time()) + window_key.SIGNED_MAX + 120)).status_code == 403
    assert client.get(f"{path}?fcx={int(time.time()) + 60}&fcs=%C3%A9").status_code == 403
    assert client.get(_signed("/api/settings")).status_code == 403


def test_signing_key_needs_the_window(client, window_headers, agent_headers):
    assert client.post("/api/window/signing-key").status_code == 403
    assert client.post("/api/window/signing-key", headers=agent_headers).status_code == 403
    assert client.post("/api/window/signing-key", headers=window_headers).json()["params"] == ["fcx", "fcs"]


def test_agent_folders_need_the_window_key(client, window_headers, agent_headers, tmp_path):
    folder = tmp_path / "granted"
    folder.mkdir()
    body = {"agentFolders": [str(folder)]}
    assert client.post("/api/settings", json=body, headers={**agent_headers, "origin": window_headers["origin"]}).status_code == 403
    assert client.post("/api/settings", json=body, headers={window_key.HEADER: window_key.KEY, "origin": "http://evil.example"}).status_code == 403
    assert client.post("/api/settings", json=body).status_code == 403
    ok = client.post("/api/settings", json=body, headers=window_headers)
    assert ok.status_code == 200
    assert config.read_settings()["agentFolders"] == [os.path.realpath(folder)]
    client.post("/api/settings", json={"agentFolders": []}, headers=window_headers)


@pytest.mark.parametrize("wide", ["/", "~", "DATA", "DATA_PARENT", "relative/folder", " /tmp", "/does/not/exist"])
def test_agent_folders_refuse_wide_or_bad_folders(client, window_headers, wide):
    value = {"~": os.path.expanduser("~"), "DATA": str(config.data_dir()), "DATA_PARENT": str(config.data_dir().parent)}.get(wide, wide)
    assert client.post("/api/settings", json={"agentFolders": [value]}, headers=window_headers).status_code == 400


def test_every_tool_follows_the_contract():
    for t in mcp_router.TOOLS:
        hints = t["annotations"]
        assert t.get("title") and t["title"] != t["name"], t["name"]
        assert set(hints) == {"title", "readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"}, t["name"]
        assert all(isinstance(hints[k], bool) for k in hints if k != "title"), t["name"]
        assert not (hints["readOnlyHint"] and hints["destructiveHint"]), t["name"]
        assert t["inputSchema"].get("additionalProperties") is False, t["name"]


def test_contract_helper_refuses_a_missing_hint():
    from app.services import mcp_contract
    with pytest.raises((TypeError, ValueError)):
        mcp_contract.tool("x_tool", "X tool", "Does x.", {}, readOnlyHint=True, destructiveHint=False, idempotentHint=True)
    with pytest.raises((TypeError, ValueError)):
        mcp_contract.tool("x_tool", "x_tool", "Does x.", {}, readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)


def test_unknown_arguments_are_a_tool_error(mcp):
    result = mcp("get_context", {"bogus": 1})
    assert result["isError"] and "bogus" in _text(result)


@pytest.mark.parametrize("bad", ["relative.smi", " /tmp/x.smi", "/tmp/../tmp/x.smi", ""])
def test_paths_must_be_exact_and_absolute(mcp, bad):
    result = mcp("open_3d_structure", {"path": bad})
    assert result["isError"]


def test_paths_outside_agent_folders_are_refused_without_a_window(mcp, tmp_path):
    outside = tmp_path / "secret.smi"
    outside.write_text(SMILES)
    result = mcp("convert", {"input": str(outside), "to": "smiles"})
    assert result["isError"] and "outside" in _text(result)


@pytest.mark.parametrize("pad", [" {}", "{} ", "{}\n", "\n{}", "\t{}"])
def test_convert_refuses_padded_paths(mcp, tmp_path, pad):
    outside = tmp_path / "padded.smi"
    outside.write_text(SMILES)
    result = mcp("convert", {"input": pad.format(outside), "to": "inchi"})
    assert result["isError"] and "InChI=" not in _text(result)


def test_convert_reads_are_confined_under_a_gate(tmp_path):
    from app.services import agent_convert
    outside = tmp_path / "direct.smi"
    outside.write_text(SMILES)
    token = agent_paths.gate(agent_paths.granted())
    try:
        with pytest.raises(agent_paths.OutsideAgentFolders):
            agent_convert.convert(str(outside), None, "inchi", None, False, [])
    finally:
        agent_paths.ungate(token)


def test_reads_inside_the_agent_folder_work(mcp):
    inside = _agent_dir() / "inside.smi"
    inside.write_text(SMILES)
    result = mcp("convert", {"input": str(inside), "to": "inchi"})
    assert not result.get("isError"), _text(result)
    assert "InChI=" in _text(result)


def test_symlink_out_of_the_agent_folder_is_refused(mcp, tmp_path):
    target = tmp_path / "away.smi"
    target.write_text(SMILES)
    link = _agent_dir() / "link.smi"
    if link.exists() or link.is_symlink():
        link.unlink()
    link.symlink_to(target)
    result = mcp("convert", {"input": str(link), "to": "inchi"})
    assert result["isError"]


def test_hard_links_are_refused(tmp_path):
    first = _agent_dir() / "hard-a.smi"
    first.write_text(SMILES)
    second = _agent_dir() / "hard-b.smi"
    if second.exists():
        second.unlink()
    os.link(first, second)
    token = agent_paths.gate(agent_paths.granted())
    try:
        with pytest.raises(agent_paths.OutsideAgentFolders):
            agent_paths.read_bytes(second)
    finally:
        agent_paths.ungate(token)


def test_reads_fail_closed_without_a_gate():
    inside = _agent_dir() / "nogate.smi"
    inside.write_text(SMILES)
    with pytest.raises(agent_paths.OutsideAgentFolders):
        agent_paths.read_bytes(inside)


def test_writes_go_through_the_folder_and_never_overwrite(mcp, allow):
    out = _agent_dir() / "written.smi"
    if out.exists():
        out.unlink()
    first = mcp("convert", {"input": "CCO", "to": "smiles", "output": str(out)})
    assert not first.get("isError"), _text(first)
    assert out.read_text().strip().startswith("CCO")
    again = mcp("convert", {"input": "CCN", "to": "smiles", "output": str(out)})
    assert again["isError"] and "exists" in _text(again)
    assert out.read_text().strip().startswith("CCO")


def test_write_in_refuses_a_name_that_appears(tmp_path):
    folder = agent_paths.identity(tmp_path)
    agent_paths.write_in(folder, "a.txt", b"1")
    with pytest.raises(OSError):
        agent_paths.write_in(folder, "a.txt", b"2")
    assert (tmp_path / "a.txt").read_bytes() == b"1"


@pytest.mark.parametrize("name,inner", [("run_command", "params"), ("extension_command", "args")])
def test_commands_take_no_paths(mcp, name, inner):
    args = {"id": "x", inner: {"output_dir": "/tmp"}} if name == "run_command" else {"id": "x", "command": "y", inner: {"file": "/tmp/x"}}
    result = mcp(name, args)
    assert result["isError"] and "paths" in _text(result)


def _ask(monkeypatch, name: str, args: dict, agent: str = "probe"):
    asked = []

    async def fake_call(tool, question, doc=None, wait=60):
        asked.append(question)
        return {"content": [], "structuredContent": {"allowed": False}}

    monkeypatch.setattr(bridge, "window_connected", lambda: True)
    monkeypatch.setattr(bridge, "window_call", fake_call)
    monkeypatch.setattr(bridge, "windows", lambda doc=None: [])
    consent._declined.clear()
    a = mcp_router.Agent("k-" + agent, agent)
    refused = asyncio.run(mcp_router._gate(a, name, args))
    return refused, asked


def test_consent_never_offers_always_for_commands(monkeypatch):
    refused, asked = _ask(monkeypatch, "run_command", {"id": "export"})
    assert refused and asked and "always" not in asked[0]["answers"]
    refused, asked = _ask(monkeypatch, "add_atom", {"element": "C"})
    assert "always" in asked[0]["answers"]


def test_consent_shows_every_argument_escaped(monkeypatch):
    _, asked = _ask(monkeypatch, "add_text", {"text": "safe‮evil", "x": 1}, agent="Ａgent​" + "x" * 80)
    q = asked[0]
    assert "‮" not in q["what"] and "\\u{202e}" in q["what"] and "x=1" in q["what"]
    assert q["agent"].startswith("Outside agent: Agent") and "​" not in q["agent"]
    assert len(q["agent"]) <= len("Outside agent: ") + mcp_router.NAME_MAX


def test_consent_masks_secret_arguments_and_offers_no_always(monkeypatch):
    _, asked = _ask(monkeypatch, "add_text", {"text": "hi", "api_key": "sk-123456"})
    assert "sk-123456" not in asked[0]["what"] and "always" not in asked[0]["answers"]


def test_consent_limits(monkeypatch):
    assert consent.CONSENT_WAIT == 90
    assert consent.MAX_WAITING == 4
    monkeypatch.setattr(bridge, "window_connected", lambda: False)
    a = mcp_router.Agent("k-headless", "headless")
    assert asyncio.run(mcp_router._gate(a, "add_atom", {}))
