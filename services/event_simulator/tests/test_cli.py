import subprocess
import sys

from services.event_simulator.cli import table_name
from services.event_simulator.stories import STORIES


def run_cli(*args):
    return subprocess.run(
        [sys.executable, "-m", "services.event_simulator.cli", *args],
        capture_output=True,
        text=True,
        check=False,
    )


def test_list_shows_every_story():
    printed = run_cli("--list").stdout
    assert [line.split()[0] for line in printed.splitlines()] == list(STORIES)


def test_unknown_story_shows_those_that_exist():
    result = run_cli("--story", "imaginary")
    assert result.returncode == 2
    assert "netflix" in result.stderr


def test_explains_settings_it_cannot_read():
    result = run_cli("--settings", "leave=3")
    assert result.returncode == 2
    assert "leave" in result.stderr
    assert "Traceback" not in result.stderr


def test_a_story_has_its_table_and_each_change_of_it_too():
    names = {table_name("netflix", link) for link in ("", "leave=0.1", "leave=0.2")}
    assert "stratifio_netflix" in names
    assert len(names) == 3


def test_table_names_are_kept_whole_by_postgresql():
    assert max(len(table_name(story, "leave=0.1")) for story in STORIES) <= 63
