"""The funnel that a new connection starts with, on every engine."""


def test_the_steps_come_in_the_order_people_do_them(ask):
    assert ask("path-funnel/first-steps") == {
        "steps": ["page_view", "signup", "add_to_cart", "checkout"]
    }


def test_there_are_none_when_nothing_happened(ask):
    nothing = ask("path-funnel/first-steps", start_date="2030-01-01")
    assert nothing == {"steps": []}
