"""What goes with an event that matters."""


def test_an_event_goes_with_the_goal_when_people_do_it_before(analyse):
    """Two of the three who signed up bought. Nobody else did."""
    answer = analyse("signals", event="buy")
    assert [column["name"] for column in answer["columns"]] == [
        "Event",
        "Without it",
        "With it",
        "People",
    ]
    assert answer["rows"] == [["sign up", 0.0, 2 / 3, 3]]


def test_the_title_compares_those_who_do_it_with_the_others(analyse):
    answer = analyse("signals", event="buy")
    assert answer["title"] == "67% of those who do “sign up” then do “buy”"
    assert answer["detail"] == (
        "Nobody does it without “sign up”. One goes with the other: it may not be the "
        "reason."
    )


def test_what_comes_after_the_goal_is_no_signal(analyse):
    """Everybody who signed up had visited before, and Ann visited after it too."""
    answer = analyse("signals", event="sign up")
    assert answer["rows"] == []
    assert answer["title"] == "Nothing tells those who do “sign up” from the others"
