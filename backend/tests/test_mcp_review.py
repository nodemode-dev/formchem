import asyncio

import pytest

from app.core import config
from app.routers import mcp as mcp_router
from app.routers import system
from app.services import agent_log, agent_paths, consent, mcp_contract


def _text(result: dict) -> str:
    return " ".join(c.get("text", "") for c in result.get("content", []))


def _asking(monkeypatch, answer=None):
    seen = []

    async def refusal(label, tool, what, **kw):
        seen.append({"tool": tool, "what": what, **kw})
        return answer

    monkeypatch.setattr(consent, "refusal", refusal)
    return seen


def test_save_with_no_doc_asks_every_time_before_writing_over_the_active_file(monkeypatch, tmp_path):
    from app.services.store import STORE

    async def run():
        one, two = await STORE.new(), await STORE.new()
        target = tmp_path / "thesis.fchem"
        await STORE.save(two["id"], str(target))
        before = target.read_bytes()

        async def active():
            return two["id"]

        monkeypatch.setattr(mcp_router, "_active_doc", active)
        seen = _asking(monkeypatch, "no")
        out = await mcp_router._dispatch(mcp_router.Agent("k-save", "probe"), "save_document", {})
        after = target.read_bytes()
        await STORE.close(one["id"])
        await STORE.close(two["id"])
        return out, seen, before, after

    out, seen, before, after = asyncio.run(run())
    assert out["isError"] and before == after
    assert seen and seen[0]["asked_every_time"] and "thesis.fchem" in seen[0]["what"]


def test_blocked_agents_cannot_even_read(monkeypatch):
    monkeypatch.setattr(config, "read_settings", lambda: {"agentsBlocked": True})
    out = asyncio.run(mcp_router._dispatch(mcp_router.Agent("k-read", "probe"), "list_open_documents", {}))
    assert out["isError"] and "blocked" in _text(out)


def test_in_app_tabs_are_asked_for_window_commands(monkeypatch):
    seen = _asking(monkeypatch, "no")
    tab = mcp_router.Agent("k-tab", "Claude Code tab")
    tab.inapp = True
    asyncio.run(mcp_router._gate(tab, "run_command", {"id": "export"}))
    assert seen and seen[0]["asked_every_time"] and not seen[0]["inapp"]


def test_long_runs_and_library_changes_never_offer_always():
    for name in ("xtb_optimise", "crest_conformers", "abbreviation_define", "abbreviation_remove", "run_command", "extension_command"):
        assert name in mcp_router.NO_ALWAYS


@pytest.mark.parametrize("inner", [{"filePath": "x"}, {"opts": {"path": "x"}}, {"saveTo": "x"}, {"list": ["/etc/hosts"]}, {"where": "~/x"}])
def test_command_arguments_are_searched_for_paths(inner):
    assert mcp_contract.path_keys(inner)


def test_logs_and_questions_hide_the_same_names():
    for name in ("bearer", "auth", "accessKey", "private_key", "signing_key", "api_key", "token"):
        assert mcp_contract.secret_name(name)
        assert agent_log._value(name, "s3cret-value", True) == "(hidden)"
    assert agent_log._value("key", "s3cret-value", True) == "(hidden)"


def test_a_stopped_agent_cannot_come_back_under_another_name():
    consent.STOPPED.clear()
    try:
        consent.stop("first")
        assert consent.stopped("renamed")
        assert not consent.stopped("Claude Code tab", inapp=True)
    finally:
        consent.STOPPED.clear()


def test_agent_folders_inside_the_data_folder_are_refused():
    inside = str(agent_paths.real(config.data_dir()) / "AgentTokens")
    assert system._too_wide(inside)


def test_convert_writes_only_the_one_named_file(monkeypatch, tmp_path):
    from app.services import agent_convert
    _asking(monkeypatch)
    folder = agent_paths.identity(agent_paths.agent_dir())
    written = []

    def place(name, data):
        written.append(name)
        return agent_paths.write_in(folder, name, data)

    target = agent_paths.agent_dir() / "many.mol"
    if target.exists():
        target.unlink()
    with pytest.raises(agent_convert.ConvertError):
        agent_convert.convert("CCO\nCCN\n", "smiles", "mol", str(target), False, None, place)
    assert not written
