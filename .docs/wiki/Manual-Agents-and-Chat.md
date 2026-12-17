# Agents and the Chat

FormChem lets AI agents work in the window you have open, and you stay in charge of every change. Part of the [User Manual](User-Manual); the developer's pages are [Agents and MCP](Agents-and-MCP), [Agent Activity](Agent-Activity), [Terminal](Terminal) and [Extensions](Extensions).

## The agent dock

View > Terminal and Claude Code (`` Mod+` ``) opens the dock, on the right or at the bottom. Its tabs:

| Tab | What it is |
| --- | --- |
| Chat | Talk to an AI model in the window (below) |
| Terminal | A shell in a dock tab (View > New Terminal adds another) |
| Claude Code, Codex, OpenCode, Grok Build, Cursor, Antigravity | Each agent program, already connected to FormChem. A program that is not on this computer shows an Install button that runs its maker's installer in a dock tab, with the command shown |
| Ollama | Runs the model chosen for Ollama, and can make an Ollama server the Chat's provider |

View > Claude Code (`` Shift+Mod+` ``) opens straight on Claude Code. Preferences > Plugins finds each program or takes its path. Find a Command has Install Claude Code, Install Codex, Install OpenCode, Install Grok Build, Install Cursor, Install Antigravity and Install Ollama.

## The Chat

View > Chat with Claude (`Alt+Mod+J`) opens the Chat. Its settings choose how it answers:

- **Connected agent (no key)**: an agent you connected (below) reads your messages and answers in the Chat.
- **Claude Code (your sign-in)**: Claude Code on this computer answers, with your own sign-in. Not on Android.
- **A model provider**: OpenCode, OpenCode Go, Anthropic, OpenAI, xAI, Google, OpenRouter, Ollama, LM Studio, or your own OpenAI-compatible provider with a name, address, key and model. Test connection lists the provider's models.

API keys are kept in your system's password store, or in an encrypted file only you can read when there is none; on Android the key is held by the Android Keystore. A key is sent only to its own provider, and never over plain http to another computer.

## Connecting an outside agent

From the FormChem source folder:

```sh
./formchem agents install
```

This sets up Claude Code, Codex, Cursor, Antigravity and OpenCode to reach FormChem, and installs FormChem's skills. Restart the agent and ask, for example, "Draw aspirin in FormChem and check it." Grok Build runs in its dock tab, already connected. For any other client, `./formchem mcp` is the stdio server, and Window > Agents and MCP... shows the setup lines.

## What agents may do

- **Reading** is always allowed.
- **Changing** is asked about in the window, tool by tool: Deny, Allow once, or Always for that tool until FormChem restarts. Window and extension commands are asked every time. With no window open, changes are refused.
- **Files**: agents read and write in FormChem's `Agent` and `Drawings` folders and the folders you add under Agent folders. Any other file, and any write over an existing file, is asked about every time with the file named.
- **Turning it off**: Preferences > Plugins > Outside Agents. Only the window can change this.
- FormChem's own dock tabs are trusted and are not asked.

While an agent edits the drawing you are looking at, the title bar shows its name with **Stop**. Stop refuses every further call of that agent. Every agent call is one undo step labelled with the tool.

## Agent Activity

Window > Agent Activity lists every call agents made, with Undo for the latest one of each drawing and Allow again for a stopped agent. Edit > Undo Agent Changes Since... takes back every agent change after a point.

## Extensions

Form extensions add commands and panels. FormPortal installs them; they appear in the Extensions menu (between Window and Help), the Extensions panel and Find a Command. Each runs in a sandbox and asks once, listing its permissions, before it reads or changes a drawing, opens or saves files, or reaches the internet. Extensions > Manage in FormPortal (also Preferences > Plugins > Manage Extensions) opens FormPortal.

## On Android

The terminal tabs and Claude Code as the Chat's engine do not run on Android. Claude Code, Codex, OpenCode and Grok Build run in Termux on the device from the dock's Termux tab ([Android and touch](Manual-Android)); the Chat works with a model provider.
