#!/usr/bin/env python3
"""Every 15 minutes on the Mac mini: is there an open request from Hannah?

Asks the app (no model involved). Only when a request is open and not held does it start a
headless Claude Code run with skill/requests-routine.md. Single flight; logs to
~/.notes-hannah/logs/requests.log. Scheduled by com.lxrbckl.notes-hannah-requests.
Installed copy: ~/.notes-hannah/requests-run.py (source: skill/requests-run.py in the repo).
"""
import datetime
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request

HOME = os.path.expanduser("~")
BASE = os.path.join(HOME, ".notes-hannah")
LOGS = os.path.join(BASE, "logs")
LOG = os.path.join(LOGS, "requests.log")
LOCK = os.path.join(LOGS, "requests.lock")
HELD = os.path.join(BASE, "held.json")
STATE = os.path.join(BASE, "state.json")
KEY_FILE = os.path.join(BASE, "api-key")
MCP_CONFIG = os.path.join(BASE, "mcp.json")
REPO = os.path.join(HOME, "lxrbckl-dev", "Project-NotesHannah")
PROMPT = os.path.join(REPO, "skill", "requests-routine.md")
CLAUDE = "/opt/homebrew/bin/claude"
MCP_URL = os.environ.get("NOTES_MCP_URL", "http://127.0.0.1:8060/mcp")
MAX_RUN_SECONDS = 3 * 3600
MAX_LAUNCHES = 3  # runs started for one request before it is held for Alex
STALE_LOCK_SECONDS = MAX_RUN_SECONDS + 1800


def now():
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")


def log(msg):
    with open(LOG, "a") as f:
        f.write(f"{now()} {msg}\n")


def load(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, path)


def open_requests(key):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": "requests", "arguments": {"action": "list"}}}).encode()
    req = urllib.request.Request(MCP_URL, data=body, headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream", "X-Agent-Label": "Mac mini (request check)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        result = json.loads(r.read().decode(), strict=False)["result"]
    if result.get("isError"):
        raise RuntimeError(str(result.get("content"))[:200])
    data = result["structuredContent"]
    items = [i for i in data.get("items", []) if i.get("status") in ("waiting", "in_progress")]
    return data.get("counts", {}), [i["id"] for i in items]


def main():
    os.makedirs(LOGS, exist_ok=True)
    try:
        os.mkdir(LOCK)
    except FileExistsError:
        age = time.time() - os.path.getmtime(LOCK)
        if age < STALE_LOCK_SECONDS:
            log("a run is still going; skip")
            return 0
        log(f"lock is {int(age)}s old with no run behind it; clearing it")
    try:
        try:
            key = open(KEY_FILE).read().strip()
        except OSError:
            log("ERROR no key at ~/.notes-hannah/api-key")
            return 1
        try:
            counts, ids = open_requests(key)
        except Exception as e:  # app restarting during a rollout, network, a revoked key
            log(f"ERROR could not list requests: {type(e).__name__}: {str(e)[:200]}")
            return 1
        held = load(HELD)
        state = load(STATE)
        launches = state.get("launches", {})
        todo = []
        for rid in ids:
            if rid in held:
                continue
            if launches.get(rid, 0) >= MAX_LAUNCHES:
                held[rid] = {"since": now(), "reason": f"{MAX_LAUNCHES} runs did not finish it; needs Alex"}
                save(HELD, held)
                log(f"HELD {rid}: {MAX_LAUNCHES} runs did not finish it")
                continue
            todo.append(rid)
        state["lastCheck"] = now()
        state["lastCounts"] = counts
        if not todo:
            state["launches"] = {r: n for r, n in launches.items() if r in ids}
            save(STATE, state)
            if ids:
                log(f"open {len(ids)}, all held for Alex; nothing to do")
            return 0  # quiet when the list is empty: state.json carries the last check time
        for rid in todo:
            launches[rid] = launches.get(rid, 0) + 1
        state["launches"] = launches
        save(STATE, state)
        if not os.path.exists(PROMPT) or not os.access(CLAUDE, os.X_OK):
            log("ERROR the routine's instructions or the claude CLI are missing")
            return 1
        log(f"===== START {len(todo)} open: {', '.join(todo)}")
        env = dict(os.environ, NOTES_MCP_KEY=key,
                   PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin")
        prompt = open(PROMPT).read()
        stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        out_path = os.path.join(LOGS, f"run-{stamp}.txt")
        with open(out_path, "w") as out:
            p = subprocess.Popen(
                [CLAUDE, "--dangerously-skip-permissions", "--strict-mcp-config", "--mcp-config", MCP_CONFIG,
                 "-p", prompt], cwd=REPO, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT)
            try:
                rc = p.wait(timeout=MAX_RUN_SECONDS)
            except subprocess.TimeoutExpired:
                p.terminate()
                try:
                    p.wait(timeout=30)
                except subprocess.TimeoutExpired:
                    p.kill()
                rc = -1
                log(f"ERROR run exceeded {MAX_RUN_SECONDS}s and was stopped")
        text = open(out_path, errors="replace").read()
        if "Failed to authenticate" in text:
            # not the request's fault: do not count this launch against it
            for rid in todo:
                launches[rid] = max(0, launches.get(rid, 1) - 1)
            state["launches"] = launches
            save(STATE, state)
            log('ERROR claude sign-in expired: on the mini run claude, then /login, then claude -p "reply OK"')
            return 1
        log(f"===== END exit {rc}; output in {out_path}")
        runs = sorted(f for f in os.listdir(LOGS) if f.startswith("run-"))
        for old in runs[:-40]:
            os.remove(os.path.join(LOGS, old))
        return 0 if rc == 0 else 1
    finally:
        shutil.rmtree(LOCK, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
