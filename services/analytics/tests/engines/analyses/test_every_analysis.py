"""Every analysis there is, on every engine. A new one needs nothing here."""

import pytest

from services.analytics.analyses import ANALYSES

# What its words are in this test, by their kind.
WORDS = {"event": "sign up", "property": "utm_source", "unit": "week"}


@pytest.mark.parametrize("id", ANALYSES)
def test_it_gives_the_same_answer_as_on_duckdb(id, analyse, reference):
    words = {name: WORDS[word.kind] for name, word in ANALYSES[id].words.items()}
    answer, expected = (
        analyse(id, **words, **where) for where in ({}, {"connection_id": reference})
    )
    assert answer.pop("sql") and expected.pop("sql")
    assert answer == expected
    assert [len(row) for row in answer["rows"]] == [
        len(answer["columns"]) for _ in answer["rows"]
    ]
