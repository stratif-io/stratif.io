"""How long people take from one event to another."""


def test_people_by_the_time_they_took(analyse):
    """Ann took 5 minutes, Eve 30, and Bob 14 days."""
    answer = analyse("delays", start="visit", end="sign up")
    assert [row for row in answer["rows"] if row[1]] == [
        ["1 to 10 minutes", 1],
        ["10 to 60 minutes", 1],
        ["7 to 30 days", 1],
    ]


def test_the_title_says_the_time_of_half_of_them(analyse):
    answer = analyse("delays", start="visit", end="sign up")
    assert answer["title"] == "Half of them take 30 minutes or less"
    assert (
        answer["detail"] == "3 people of the 6 who did “visit” then did “sign up”: 50%."
    )


def test_only_what_comes_after_counts(analyse):
    """Everybody buys after they sign up, never before."""
    answer = analyse("delays", start="buy", end="sign up")
    assert answer["rows"] == []


def test_the_same_event_can_be_timed_until_the_next_one(analyse):
    """Ann comes back after one day, Bob after 14. The others were seen once."""
    answer = analyse("delays", start="visit", end="visit")
    assert [row for row in answer["rows"] if row[1]] == [
        ["1 to 7 days", 1],
        ["7 to 30 days", 1],
    ]
