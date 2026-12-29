"""A question that is not right gets the reason, never the answer to another one."""

import pytest

from services.analytics.main import app

# Every address that reads the events, with its words, as the reference says them.
QUESTIONS = {
    path: {word["name"]: word for word in methods["get"]["parameters"]}
    for path, methods in app.openapi()["paths"].items()
    if "connection_id" in str(methods.get("get", {}).get("parameters"))
}
# What some of them cannot do without.
NEEDED = {
    "by": "country",
    "end": "Purchase",
    "event": "Home",
    "events": "Home,Purchase",
    "measures": "count_events",
    "metric": "unique_users",
    "start": "Home",
}
JSON = {"Content-Type": "application/json"}


def taking(name: str) -> list[str]:
    return [path for path, words in QUESTIONS.items() if name in words]


def values_of(word: dict) -> list[str]:
    return word["schema"].get("enum") or word.get("enum") or []


def out_of(word: dict) -> list[int]:
    """A number under the smallest one, and a number over the biggest one."""
    kinds = [word["schema"], *word["schema"].get("anyOf", [])]
    lowest = [kind["minimum"] - 1 for kind in kinds if "minimum" in kind]
    return lowest + [kind["maximum"] + 1 for kind in kinds if "maximum" in kind]


@pytest.fixture()
def refused(filterable_client):
    """What is said of a question that is not right."""

    def refused(path: str, **wrong) -> str:
        needed = {name: NEEDED[name] for name in NEEDED if name in QUESTIONS[path]}
        answer = filterable_client.get(path, params={**needed, **wrong})
        assert answer.status_code == 400, answer.text
        return answer.json()["detail"]

    return refused


@pytest.mark.parametrize("path", QUESTIONS)
def test_a_word_that_does_not_exist(refused, path):
    """It would be an answer about the whole history, and nothing would say so."""
    said = refused(path, strat_date="2024-03-15")
    assert said == "This question has no word 'strat_date'"


@pytest.mark.parametrize("path", taking("filters"))
@pytest.mark.parametrize("filters", ["country=US", '["country"]'])
def test_conditions_are_an_object(refused, path, filters):
    said = 'filters is a JSON object, such as {"country": "US"}'
    assert refused(path, filters=filters) == said


@pytest.mark.parametrize("path", taking("filters"))
def test_a_condition_on_nothing_that_exists(refused, path):
    said = refused(path, filters='{"contry": "US"}')
    assert said == "Unknown property: 'contry'"


def test_several_values_are_one_text(refused):
    said = refused("/api/events/top", filters='{"country": ["US", "FR"]}')
    assert said == "Write the values of 'country' as one text: US|FR"


@pytest.mark.parametrize(
    ("path", "name"),
    [
        (path, name)
        for path, words in QUESTIONS.items()
        for name, word in words.items()
        if values_of(word)
    ],
)
def test_a_word_that_has_a_few_values(refused, path, name):
    said = refused(path, **{name: "nothing like it"})
    missing = [value for value in values_of(QUESTIONS[path][name]) if value not in said]
    assert missing == []


@pytest.mark.parametrize(
    ("path", "name"),
    [(path, name) for name in ("start_date", "end_date") for path in taking(name)],
)
def test_a_day_that_does_not_exist(refused, path, name):
    assert "2024-13-01" in refused(path, **{name: "2024-13-01"})


@pytest.mark.parametrize(
    "path", ["/api/mission-control/metric", "/api/mission-control/trend"]
)
@pytest.mark.parametrize("name", ["start_date", "end_date"])
def test_a_number_and_the_one_before_need_both_days(refused, path, name):
    said = refused(path, metric="unique_users", **{name: "2024-03-15"})
    assert said == "start_date and end_date go together"


@pytest.mark.parametrize(
    ("path", "wrong", "said"),
    [
        ("/api/path-funnel", {"events": "Home"}, "A funnel needs two events or more"),
        ("/api/pivot", {"measures": ","}, "A pivot needs a measure"),
        ("/api/pivot", {"measures": "max:nowhere"}, "Unknown measure: 'max:nowhere'"),
        ("/api/pivot", {"row_dimensions": "nowhere"}, "Unknown property: 'nowhere'"),
        ("/api/pivot", {"column_dimensions": "no"}, "Unknown property: 'no'"),
        (
            "/api/path-analysis",
            {"min_path_length": 4, "max_path_length": 3},
            "max_path_length cannot be less than min_path_length",
        ),
        (
            "/api/path-analysis",
            {"event_filters": "{"},
            'event_filters is a JSON object, such as {"purchase": {"price_gt": 100}}',
        ),
    ],
)
def test_what_each_one_needs(refused, path, wrong, said):
    assert refused(path, **wrong) == said


@pytest.mark.parametrize(
    ("path", "name", "wrong"),
    [
        (path, name, wrong)
        for path, words in QUESTIONS.items()
        for name, word in words.items()
        for wrong in out_of(word)
    ],
)
def test_a_number_that_is_too_big_or_too_small(refused, path, name, wrong):
    assert refused(path, **{name: wrong}).startswith(f"{name}: ")


@pytest.mark.parametrize(
    ("path", "name"),
    [
        (path, name)
        for path, words in QUESTIONS.items()
        for name, word in words.items()
        if word["required"] and word["in"] == "query"
    ],
)
def test_a_word_that_is_missing(filterable_client, path, name):
    needed = {word: NEEDED[word] for word in NEEDED if word in QUESTIONS[path]}
    del needed[name]
    answer = filterable_client.get(path, params=needed)
    assert answer.status_code == 400
    assert name in answer.json()["detail"]


def test_what_a_program_sends_is_read_too(client):
    """Not only the words of an address."""
    answer = client.post("/api/query-studio/execute", json={"query": "SELECT 1"})
    assert (answer.status_code, answer.json()) == (
        400,
        {"detail": "sql: Field required"},
    )
    answer = client.post("/api/query-studio/execute", content="{", headers=JSON)
    assert answer.status_code == 400
    assert answer.json()["detail"].startswith("JSON decode error")


def test_the_reference_says_how_a_refusal_looks():
    refusals = {
        str(one["responses"].get("4XX", {}).get("content"))
        for ways in app.openapi()["paths"].values()
        for one in ways.values()
    }
    assert len(refusals) == 1
    assert "#/components/schemas/Refusal" in refusals.pop()
    assert "HTTPValidationError" not in app.openapi()["components"]["schemas"]
