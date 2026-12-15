from fastapi import HTTPException

from app.core import config

TERMINAL = ("FormChem for Android has no terminal of its own. Claude Code, Codex, OpenCode and Grok Build run in Termux: "
            "the Termux tab of the dock lists the ones it finds there and starts them.")
CLAUDE_CODE = "Claude Code (your sign-in) runs as a program on a computer, so it is not available in FormChem for Android; choose a model provider instead."
XTB = ("xtb and CREST are not available in FormChem for Android: they run as programs of their own, which Android does not let an app start. "
       "Use FormChem on a computer for them.")


def refuse(message: str) -> None:
    if config.is_android():
        raise HTTPException(status_code=501, detail=message)
