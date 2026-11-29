import json
import subprocess

import pytest

from scripts import update_agent


@pytest.mark.parametrize("fail_restart", [False, True])
def test_update_agent_pins_release_backs_up_and_recovers(monkeypatch, tmp_path, fail_restart):
    agent = update_agent.Updater(update_agent.PROJECT / "docker-compose.yml", tmp_path)
    agent.state.parent.mkdir()
    installed = iter([("sha256:old", "0.1.9"), ("sha256:new", "0.1.10")])
    events = []

    def compose(*args, tag, image=update_agent.IMAGE):
        events.append((args[0], image, tag))
        if args[0] == "up" and tag == "0.1.10" and fail_restart:
            raise subprocess.TimeoutExpired(args, 120)

    monkeypatch.setattr(agent, "installed", lambda: next(installed))
    monkeypatch.setattr(agent, "compose", compose)
    monkeypatch.setattr(agent, "backup", lambda version: events.append(("backup", version)))
    monkeypatch.setattr(update_agent, "latest_release", lambda: "0.1.10")
    monkeypatch.setattr(update_agent.subprocess, "check_output", lambda *a, **k: "0.1.10\n")
    monkeypatch.setattr(update_agent.subprocess, "run", lambda args, **kwargs: events.append(tuple(args[2:])))
    agent.run(apply=True)

    assert events[:4] == [
        ("pull", update_agent.IMAGE, "0.1.10"),
        ("backup", "0.1.9"),
        ("tag", "sha256:old", "bienabasto-local-rollback:0.1.9"),
        ("up", update_agent.IMAGE, "0.1.10"),
    ]
    state = json.loads(agent.state.read_text())
    assert state["latest"] == "0.1.10"
    if fail_restart:
        assert events[4:] == [("up", "bienabasto-local-rollback", "0.1.9")]
        assert state["phase"] == "rolled_back"
    else:
        assert state["phase"] == "updated"
