"""WooCommerce is recognised by the tables of its reports, whatever their prefix."""

import pytest

from services.analytics.tests.engines.known.script import insert

pytestmark = pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("mysql", "mariadb")
    ],
    indirect=True,
)

# As the plugin and WordPress create them, without the columns that do not matter here.
TABLES = """
    CREATE TABLE {prefix}users (
        ID BIGINT(20) UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_login VARCHAR(60),
        user_email VARCHAR(100), user_registered DATETIME NOT NULL);
    CREATE TABLE {prefix}wc_customer_lookup (
        customer_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED DEFAULT NULL, username VARCHAR(60) NOT NULL DEFAULT '',
        email VARCHAR(100) NULL DEFAULT NULL, date_last_active TIMESTAMP NULL DEFAULT NULL,
        date_registered TIMESTAMP NULL DEFAULT NULL, country CHAR(2) NOT NULL DEFAULT '',
        postcode VARCHAR(20) NOT NULL DEFAULT '', city VARCHAR(100) NOT NULL DEFAULT '',
        state VARCHAR(100) NOT NULL DEFAULT '', UNIQUE KEY user_id (user_id));
    CREATE TABLE {prefix}wc_order_stats (
        order_id BIGINT(20) UNSIGNED NOT NULL PRIMARY KEY,
        parent_id BIGINT(20) UNSIGNED DEFAULT 0 NOT NULL,
        date_created DATETIME DEFAULT '0000-00-00 00:00:00' NOT NULL,
        date_created_gmt DATETIME DEFAULT '0000-00-00 00:00:00' NOT NULL,
        date_paid DATETIME DEFAULT '0000-00-00 00:00:00',
        date_completed DATETIME DEFAULT '0000-00-00 00:00:00',
        num_items_sold INT(11) DEFAULT 0 NOT NULL, total_sales DOUBLE DEFAULT 0 NOT NULL,
        net_total DOUBLE DEFAULT 0 NOT NULL,
        returning_customer TINYINT(1) DEFAULT NULL, status VARCHAR(20) NOT NULL,
        customer_id BIGINT(20) UNSIGNED NOT NULL)
"""
# Cleo has an account, and bought nothing. Bob has none.
ANN, BOB, CLEO = 1, 2, 3
CUSTOMERS = [
    {"customer_id": ANN, "user_id": 11, "date_registered": "2026-01-05 09:00:00"},
    {"customer_id": BOB, "user_id": None, "date_registered": None},
    {"customer_id": CLEO, "user_id": 12, "date_registered": "2026-01-06 09:00:00"},
]
COUNTRIES = {ANN: "FR", BOB: "US", CLEO: ""}
# Number, parent, who, created, paid, completed, total, status.
ORDERS = [
    (101, 0, ANN, "01-06 10:00", "01-06 10:02", "01-08 09:00", 40, "completed"),
    (102, 0, BOB, "01-07 10:00", None, None, 25, "cancelled"),
    (103, 0, BOB, "01-07 10:30", "01-07 10:31", None, 25, "refunded"),
    # A refund is a row too. It says that it is paid, and takes the money back.
    (104, 103, BOB, "01-09 12:00", "01-09 12:00", None, -25, "refunded"),
    # Somebody saw the checkout, and somebody threw an order away.
    (105, 0, CLEO, "01-10 10:00", None, None, 10, "checkout-draft"),
    (106, 0, ANN, "01-10 11:00", "01-10 11:01", None, 40, "trash"),
]


def script(prefix: str) -> str:
    def day(moment: str | None) -> str | None:
        return moment and f"2026-{moment}:00"

    customers = [
        insert(f"{prefix}wc_customer_lookup", **one, country=COUNTRIES[id])
        for one, id in zip(CUSTOMERS, COUNTRIES, strict=True)
    ]
    orders = [
        insert(
            f"{prefix}wc_order_stats",
            order_id=number,
            parent_id=parent,
            customer_id=who,
            date_created=day(created),
            date_created_gmt=day(created),
            date_paid=day(paid),
            date_completed=day(completed),
            total_sales=total,
            num_items_sold=1 if total > 0 else -1,
            status=f"wc-{status}",
        )
        for number, parent, who, created, paid, completed, total, status in ORDERS
    ]
    return ";".join([TABLES.format(prefix=prefix), *customers, *orders])


@pytest.fixture
def search(api, filled, engine):
    def search(*prefixes: str, **answers: list[str]) -> dict:
        tables = ";".join(map(script, prefixes or ("wp_",)))
        found = api.post(
            f"/api/connections/{filled(engine, tables)}/discover",
            json={"answers": answers},
        )
        assert found.status_code == 200, found.text
        return found.json()

    return search


def actions(found: dict) -> dict[str, int]:
    return {action["name"]: action["events"] for action in found["preview"]["actions"]}


def test_a_refund_is_not_an_order(search):
    found = search()
    assert found["tool"] == "WooCommerce"
    assert actions(found) == {
        "order created": 3,
        "account created": 2,
        "order paid": 2,
        "order completed": 1,
        "order refunded": 1,
    }
    # Those who bought without an account are people too.
    assert found["preview"]["people"] == 3


def test_an_answer_changes_what_is_found(search):
    assert actions(search(counted=["order paid"])) == {"order paid": 2}


def test_what_is_known_of_an_order_and_of_its_buyer(search):
    settings = search()["settings"]
    found = {prop["name"]: prop["type"] for prop in settings["custom_properties"]}
    assert found == {
        "status": "string",
        "total": "number",
        "items": "number",
        "country": "string",
    }


def test_two_shops_in_one_database(search):
    """WordPress lets people choose the prefix of the tables, and it is a question then."""
    [tool, *_] = search("wp_", "wp2_")["questions"]
    assert [(one["label"], one["detail"]) for one in tool["options"]] == [
        ("WooCommerce", "wp_"),
        ("WooCommerce", "wp2_"),
        ("Something else", ""),
    ]


def test_the_pages_of_stratif_read_it(api, filled, engine):
    connection = filled(engine, script("shop_"))
    url = f"/api/connections/{connection}"
    settings = api.post(f"{url}/discover", json={}).json()["settings"]
    assert api.put(f"{url}/schema", json=settings).status_code == 200

    def ask(page: str, **params) -> dict:
        answer = api.get(f"/api/{page}", params={"connection_id": connection, **params})
        assert answer.status_code == 200, answer.text
        return answer.json()

    steps = "order created,order paid,order completed"
    funnel = ask("path-funnel", events=steps)["data"]
    assert [step["users"] for step in funnel] == [2, 2, 1]
    asked = {"row_dimensions": "event_name", "measures": "sum:total"}
    rows = {row["event_name"]: row for row in ask("pivot", **asked)["data"]}
    assert rows["order paid"]["sum_total"] == 65
    assert rows["order refunded"]["sum_total"] == -25
