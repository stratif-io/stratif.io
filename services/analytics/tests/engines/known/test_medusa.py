"""Medusa is recognised by its carts and its parcels, and its orders lead to people."""

import pytest

pytestmark = pytest.mark.parametrize(
    "engine",
    [pytest.param("postgresql", marks=pytest.mark.xdist_group("postgresql"))],
    indirect=True,
)

# As its migrations create them, without the columns that do not matter here.
TABLES = """
    CREATE TABLE customer (id TEXT PRIMARY KEY, email TEXT,
        has_account BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL);
    CREATE TABLE cart_address (id TEXT PRIMARY KEY, country_code TEXT);
    CREATE TABLE cart (id TEXT PRIMARY KEY, customer_id TEXT, currency_code TEXT NOT NULL,
        shipping_address_id TEXT, completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL);
    CREATE TABLE order_address (id TEXT PRIMARY KEY, country_code TEXT);
    CREATE TABLE "order" (id TEXT PRIMARY KEY, customer_id TEXT, status TEXT NOT NULL,
        currency_code TEXT NOT NULL, shipping_address_id TEXT, canceled_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL);
    CREATE TABLE fulfillment (id TEXT PRIMARY KEY, shipped_at TIMESTAMPTZ,
        delivered_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL);
    CREATE TABLE order_fulfillment (order_id TEXT NOT NULL, fulfillment_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (order_id, fulfillment_id));
    -- Ann has an account, and Bob ordered without one.
    INSERT INTO customer VALUES
        ('cus_ann', 'ann@shop.com', TRUE, '2026-01-02 09:00+00'),
        ('cus_bob', 'bob@shop.com', FALSE, '2026-01-03 09:10+00');
    INSERT INTO cart_address VALUES ('ca_1', 'fr'), ('ca_2', 'be');
    INSERT INTO cart VALUES
        ('cart_1', 'cus_ann', 'eur', 'ca_1', '2026-01-02 10:00+00', '2026-01-02 09:30+00'),
        ('cart_2', 'cus_bob', 'eur', 'ca_2', '2026-01-03 09:20+00', '2026-01-03 09:00+00'),
        ('cart_3', NULL, 'eur', NULL, NULL, '2026-01-04 09:00+00');
    INSERT INTO order_address VALUES ('oa_1', 'fr'), ('oa_2', 'be');
    INSERT INTO "order" VALUES
        ('order_1', 'cus_ann', 'completed', 'eur', 'oa_1', NULL, '2026-01-02 10:00+00'),
        ('order_2', 'cus_bob', 'canceled', 'eur', 'oa_2', '2026-01-03 12:00+00',
            '2026-01-03 09:20+00'),
        ('order_3', 'cus_ann', 'draft', 'eur', 'oa_1', NULL, '2026-01-05 10:00+00');
    INSERT INTO fulfillment VALUES
        ('ful_1', '2026-01-03 08:00+00', '2026-01-05 15:00+00', '2026-01-02 18:00+00'),
        ('ful_2', '2026-01-04 08:00+00', NULL, '2026-01-02 18:00+00');
    INSERT INTO order_fulfillment VALUES
        ('order_1', 'ful_1', '2026-01-02 18:00+00'),
        ('order_1', 'ful_2', '2026-01-02 18:00+00')
"""


def test_from_the_cart_to_the_parcel(search, count):
    connection, found = search(TABLES)
    assert found["tool"] == "Medusa"
    assert count(connection, found) == {
        "account created": (1, 1),
        # The third cart belongs to somebody that nobody knows.
        "cart started": (3, 3),
        "order placed": (2, 2),
        "order cancelled": (1, 1),
        # An order in two parcels.
        "order shipped": (2, 1),
        "order delivered": (1, 1),
    }


def test_the_funnel_of_a_shop(search, funnel):
    steps = ("cart started", "order placed", "order shipped", "order delivered")
    assert funnel(*search(TABLES), *steps) == [3, 2, 1, 1]


@pytest.mark.parametrize(
    ("by", "value"), [("country", "fr"), ("customer type", "registered")]
)
def test_what_is_known_of_a_parcel(search, add_up, by, value):
    parcels = add_up(*search(TABLES), by, "count_events", of="order shipped")
    assert parcels == {value: 2}
