"""During how many days, or weeks, people came."""


def test_people_by_the_number_of_days_they_came(analyse):
    answer = analyse("habits")
    assert answer["title"] == "50% of the people came on one day only"
    assert answer["detail"] == "1 person of 6 came on 4 days or more."
    assert answer["rows"] == [["1", 3], ["2", 2], ["3", 0], ["4", 0], ["5", 1]]


def test_only_the_days_of_one_event_count(analyse):
    answer = analyse("habits", event="sign up")
    assert answer["title"] == "Nobody did “sign up” on more than one day"
    assert answer["rows"] == [["1", 3]]


def test_weeks_count_too(analyse):
    answer = analyse("habits", unit="week")
    assert answer["title"] == "67% of the people came in one week only"
    assert answer["rows"] == [["1", 4], ["2", 1], ["3", 1]]
