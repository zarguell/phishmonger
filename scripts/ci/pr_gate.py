"""PR trigger policy for the self-contained traditional-scanner CI bundle.

By default the onboarded workflow scans pull requests only when the author is
a code owner, read from the repository's ``CODEOWNERS``; without that file it
falls back to human-only scanning. Dependency bots (dependabot, renovate,
github-actions, ...) are skipped so a bot bump does not burn a runner and
publish a delta scan.

The policy is operator-owned data at the repository root,
``harness-ci-policy.json``::

    {"pull_request": {"mode": "auto", "authors": []}}

It is deliberately *not* part of the onboarding ``BUNDLE_PATHS`` and not the
``harness-ci.json`` marker, so an onboarding/update PR never overwrites an
operator's edits. The workflow reads the policy and ``CODEOWNERS`` from the
**base branch**, not the PR checkout, so a PR cannot widen its own gate. An
absent file (or an absent ``pull_request`` block) means the default
``{"mode": "auto", "authors": []}``.

Modes:

* ``auto`` (default) -- ``codeowners`` when a CODEOWNERS file is present,
  otherwise ``human``.
* ``codeowners`` -- run only when the PR author login (case-insensitive) is
  listed as an individual owner (``@login``) in CODEOWNERS. No CODEOWNERS
  file skips ("no CODEOWNERS"); CODEOWNERS with no individual owners skips
  too. ``@org/team`` owners and email owners are documented, not resolved.
* ``human`` -- run only for a human PR author. ``author_type`` ``Bot``
  (case-insensitive) skips, and so does a missing type on a login ending in
  ``[bot]`` (older event shapes).
* ``allowlist`` -- run only when the login (case-insensitive) is in
  ``authors``. A bot runs only when its login is listed; an empty list skips
  every PR.
* ``all`` -- every ``pull_request`` runs (pre-#885 behaviour).

Only ``pull_request`` is gated; ``push``, ``schedule`` and
``workflow_dispatch`` always run. A malformed policy or an unknown mode is a
hard error (non-zero exit): a broken gate must fail the job, never silently
fall back to a wider mode.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

GATED_EVENT = "pull_request"
MODES = ("auto", "codeowners", "human", "allowlist", "all")
DEFAULT_MODE = "auto"
DEFAULT_POLICY: dict = {"pull_request": {"mode": DEFAULT_MODE, "authors": []}}


class PolicyError(ValueError):
    """The policy document is malformed; the gate must fail, not widen."""


def _policy_block(policy: dict | None) -> tuple[str, list[str]]:
    """``(mode, lowered authors)`` from a parsed policy, validating the shape."""
    if policy is None:
        policy = DEFAULT_POLICY
    if not isinstance(policy, dict):
        raise PolicyError("policy must be a JSON object")
    block = policy.get("pull_request")
    if block is None:
        return DEFAULT_MODE, []
    if not isinstance(block, dict):
        raise PolicyError("policy 'pull_request' must be a JSON object")

    mode = block.get("mode", DEFAULT_MODE)
    if not isinstance(mode, str) or isinstance(mode, bool):
        raise PolicyError("policy 'pull_request.mode' must be a string")
    if mode not in MODES:
        raise PolicyError(
            f"unknown policy mode {mode!r}; expected one of {', '.join(MODES)}"
        )

    authors = block.get("authors", [])
    if not isinstance(authors, list):
        raise PolicyError("policy 'pull_request.authors' must be a list of strings")
    lowered: list[str] = []
    for entry in authors:
        if not isinstance(entry, str):
            raise PolicyError(
                "policy 'pull_request.authors' must be a list of strings"
            )
        if entry.strip():
            lowered.append(entry.strip().lower())
    return mode, lowered


def _is_bot(author: str, author_type: str) -> bool:
    """Bot detection: explicit type wins, otherwise the ``[bot]`` login suffix."""
    if author_type:
        return author_type.lower() == "bot"
    return bool(author) and author.lower().endswith("[bot]")


def parse_codeowners(text: str) -> list[str]:
    """Lowercased individual owner logins from CODEOWNERS text.

    ``#`` starts a comment (whole-line and inline), blank lines and
    ``[section]`` headers are skipped. A rule line is ``pattern owner...``;
    only ``@login`` tokens without a ``/`` are individual owners.
    ``@org/team`` owners and email addresses are ignored (documented, never
    resolved -- team membership would need an API call).
    """
    owners: list[str] = []
    seen: set[str] = set()
    for raw in str(text or "").splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or (line.startswith("[") and line.endswith("]")):
            continue
        tokens = line.split()
        for token in tokens[1:]:
            if not token.startswith("@") or "/" in token:
                continue
            login = token[1:].lower()
            if login and login not in seen:
                seen.add(login)
                owners.append(login)
    return owners


def decide(
    event: str,
    author: str | None,
    author_type: str | None,
    policy: dict | None,
    codeowners: str | None = None,
) -> tuple[bool, str]:
    """Pure gate decision: ``(run, reason)``.

    ``codeowners`` is the CODEOWNERS file text from the base branch, or
    ``None`` when the repository has no such file. Raises
    :class:`PolicyError` for a malformed policy; never widens silently.
    """
    event = str(event or "")
    if event != GATED_EVENT:
        return True, f"event {event or '<unknown>'} is not gated by the PR policy"

    mode, authors = _policy_block(policy)
    if mode == "auto":
        mode = "codeowners" if codeowners is not None else "human"
    login = (author or "").strip()
    kind = (author_type or "").strip()
    context = (
        f"mode={mode}, author={login or '<unknown>'}, type={kind or '<unknown>'}"
    )

    if mode == "all":
        return True, f"pull_request allowed ({context})"

    if mode == "codeowners":
        if codeowners is None:
            return False, f"Skipped by policy ({context}: no CODEOWNERS)"
        owners = parse_codeowners(codeowners)
        if login and login.lower() in owners:
            return True, f"pull_request allowed ({context}: is a code owner)"
        if not owners:
            return False, (
                f"Skipped by policy ({context}: CODEOWNERS lists no individual owners)"
            )
        return False, f"Skipped by policy ({context}: not a code owner)"

    if mode == "allowlist":
        if login and login.lower() in authors:
            return True, f"pull_request allowed ({context}: in allowlist)"
        if not authors:
            return False, f"Skipped by policy ({context}: empty allowlist)"
        return False, f"Skipped by policy ({context}: not in allowlist)"

    # mode == "human"
    if _is_bot(login, kind):
        return False, f"Skipped by policy ({context}: bot author)"
    if not login:
        return False, f"Skipped by policy ({context}: missing author)"
    return True, f"pull_request allowed ({context})"


def load_policy(path: str | Path | None) -> dict | None:
    """Parsed policy JSON, or ``None`` when the file is absent (= defaults)."""
    if path is None:
        return None
    source = Path(path)
    if not source.is_file():
        return None
    try:
        text = source.read_text(encoding="utf-8")
    except OSError as exc:
        raise PolicyError(f"cannot read policy file {source}: {exc}") from exc
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        raise PolicyError(f"policy file {source} is not valid JSON: {exc}") from exc


def load_codeowners(path: str | Path | None) -> str | None:
    """CODEOWNERS text, or ``None`` when the file is absent."""
    if path is None:
        return None
    source = Path(path)
    if not source.is_file():
        return None
    try:
        return source.read_text(encoding="utf-8")
    except OSError as exc:
        raise PolicyError(f"cannot read CODEOWNERS file {source}: {exc}") from exc


def _write_github_output(path: str | Path, run: bool, reason: str) -> None:
    # One line per output: a newline in reason would corrupt the file.
    reason = reason.replace("\r", " ").replace("\n", " ")
    with open(path, "a", encoding="utf-8") as handle:
        handle.write(f"run={'true' if run else 'false'}\n")
        handle.write(f"reason={reason}\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Decide whether a traditional-scanner run should proceed."
    )
    parser.add_argument("--event", default="", help="github.event_name")
    parser.add_argument("--author", default="", help="pull_request author login")
    parser.add_argument("--author-type", default="", help="pull_request author type")
    parser.add_argument(
        "--policy",
        default=None,
        help="path to harness-ci-policy.json (absent file = defaults)",
    )
    parser.add_argument(
        "--codeowners",
        default=None,
        help="path to CODEOWNERS (absent file = none)",
    )
    parser.add_argument(
        "--github-output",
        default="",
        help="GITHUB_OUTPUT file; receives run= and reason=",
    )
    args = parser.parse_args(argv)

    try:
        policy = load_policy(args.policy)
        codeowners = load_codeowners(args.codeowners)
        run, reason = decide(
            args.event, args.author, args.author_type, policy, codeowners
        )
    except PolicyError as exc:
        print(f"::error title=PR trigger policy::{exc}", file=sys.stderr)
        print(f"error: {exc}", file=sys.stderr)
        return 1

    if args.github_output:
        _write_github_output(args.github_output, run, reason)
    print(f"run={'true' if run else 'false'}")
    print(reason)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
