# Security policy

## Supported versions

Security fixes go into the newest release. Please update before reporting, and
check whether the problem is still there.

| Version | Supported |
| --- | --- |
| 0.1.x (in development, not yet released) | Yes |
| Anything older | No |

## Reporting a vulnerability

**Do not open a public issue for a security problem.** Use GitHub's private
reporting instead: on the repository's **Security** tab, choose **Report a
vulnerability**. Include what you found, the steps to reproduce it, the version and
platform, and what an attacker could do with it.

You can expect an acknowledgement within a week. We will keep you informed while it
is fixed and credit you in the release notes, unless you would rather not be named.

## What counts

FormChem runs on your own machine, so the things that matter most are the ways
something outside it could get in:

- **The engine** binds to loopback (127.0.0.1). Anything that makes it reachable
  from another machine without the person turning that on.
- **The terminal dock**: a terminal is code execution, so only the FormChem window
  may open, resize, restart or close one. Anything that lets another page, another
  origin or another program use a terminal session counts.
- **Extensions**: code from an extension escaping its sandboxed frame, reaching the
  network, or reading or changing a document without the permission shown.
- **Agents and the engine's settings**: an outside agent, which includes the app's
  own command line (`./formchem cli`), changing a document without the person's
  answer in the FormChem window. Only the window can change the agent choice, and the
  engine seals that saved value with a key in the system keychain, so a change made
  outside the window puts the choice back to asking. Anything that lets another
  program change it without the window counts.
- **Files**: opening or importing documents, structure files, media or archives in a
  way that writes outside where it should.

Bugs that need someone to already control your machine, or to run a modified build
of FormChem, are ordinary bugs: please open an issue for those.
