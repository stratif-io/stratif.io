"""PrestaShop is recognised by its visits, its carts and its orders."""

import pytest

pytestmark = pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("mysql", "mariadb")
    ],
    indirect=True,
)
NEVER = "0000-00-00 00:00:00"

# As PrestaShop 8 creates them, without the columns that do not matter here.
SHOP = f"""
    SET sql_mode = '';
    CREATE TABLE ps_customer (
        id_customer INT(10) UNSIGNED PRIMARY KEY, email VARCHAR(255) NOT NULL,
        newsletter TINYINT(1) UNSIGNED NOT NULL DEFAULT 0, date_add DATETIME NOT NULL,
        is_guest TINYINT(1) NOT NULL DEFAULT 0, deleted TINYINT(1) NOT NULL DEFAULT 0);
    CREATE TABLE ps_guest (id_guest INT(10) UNSIGNED PRIMARY KEY,
        id_customer INT(10) UNSIGNED DEFAULT NULL);
    CREATE TABLE ps_page_type (id_page_type INT(10) UNSIGNED PRIMARY KEY,
        name VARCHAR(255) NOT NULL);
    CREATE TABLE ps_page (id_page INT(10) UNSIGNED PRIMARY KEY,
        id_page_type INT(10) UNSIGNED NOT NULL, id_object INT(10) UNSIGNED);
    CREATE TABLE ps_connections (id_connections INT(10) UNSIGNED PRIMARY KEY,
        id_guest INT(10) UNSIGNED NOT NULL, id_page INT(10) UNSIGNED NOT NULL,
        date_add DATETIME NOT NULL, http_referer VARCHAR(255));
    CREATE TABLE ps_country (id_country INT(10) UNSIGNED PRIMARY KEY,
        iso_code VARCHAR(3) NOT NULL);
    CREATE TABLE ps_address (id_address INT(10) UNSIGNED PRIMARY KEY,
        id_country INT(10) UNSIGNED NOT NULL, id_customer INT(10) UNSIGNED NOT NULL);
    CREATE TABLE ps_cart (id_cart INT(10) UNSIGNED PRIMARY KEY,
        id_address_delivery INT(10) UNSIGNED NOT NULL,
        id_customer INT(10) UNSIGNED NOT NULL, id_guest INT(10) UNSIGNED NOT NULL,
        date_add DATETIME NOT NULL);
    CREATE TABLE ps_order_state (id_order_state INT(10) UNSIGNED PRIMARY KEY,
        shipped TINYINT(1) UNSIGNED NOT NULL DEFAULT 0);
    CREATE TABLE ps_orders (
        id_order INT(10) UNSIGNED PRIMARY KEY, id_customer INT(10) UNSIGNED NOT NULL,
        id_cart INT(10) UNSIGNED NOT NULL,
        id_address_delivery INT(10) UNSIGNED NOT NULL,
        current_state INT(10) UNSIGNED NOT NULL, payment VARCHAR(255) NOT NULL,
        conversion_rate DECIMAL(13, 6) NOT NULL DEFAULT 1,
        total_paid DECIMAL(20, 6) NOT NULL DEFAULT 0,
        valid INT(1) UNSIGNED NOT NULL DEFAULT 0, invoice_date DATETIME NOT NULL,
        delivery_date DATETIME NOT NULL, date_add DATETIME NOT NULL);
    CREATE TABLE ps_order_slip (id_order_slip INT(10) UNSIGNED PRIMARY KEY,
        conversion_rate DECIMAL(13, 6) NOT NULL DEFAULT 1,
        id_customer INT(10) UNSIGNED NOT NULL, id_order INT(10) UNSIGNED NOT NULL,
        amount DECIMAL(20, 6) NOT NULL DEFAULT 0, date_add DATETIME NOT NULL);
    CREATE TABLE ps_order_return (id_order_return INT(10) UNSIGNED PRIMARY KEY,
        id_customer INT(10) UNSIGNED NOT NULL, id_order INT(10) UNSIGNED NOT NULL,
        date_add DATETIME NOT NULL);
    INSERT INTO ps_country VALUES (8, 'FR'), (21, 'US');
    INSERT INTO ps_order_state VALUES (2, 0), (5, 1), (6, 0);
    INSERT INTO ps_page_type VALUES (1, 'index'), (2, 'product');
    INSERT INTO ps_page VALUES (1, 1, NULL), (2, 2, 33);
    -- Ann has an account, and Bob bought without one.
    INSERT INTO ps_customer VALUES
        (1, 'ann@shop.com', 1, '2026-01-02 09:10:00', 0, 0),
        (2, 'bob@shop.com', 0, '2026-01-03 09:20:00', 1, 0);
    INSERT INTO ps_guest VALUES (71, 1), (72, 2), (73, NULL);
    INSERT INTO ps_connections VALUES
        (1, 71, 1, '2026-01-02 09:00:00', NULL), (2, 71, 2, '2026-01-04 09:00:00', NULL),
        (3, 72, 2, '2026-01-03 09:00:00', NULL), (4, 73, 2, '2026-01-03 09:00:00', NULL);
    INSERT INTO ps_address VALUES (31, 8, 1), (32, 21, 2);
    INSERT INTO ps_cart VALUES
        (1, 31, 1, 71, '2026-01-04 09:05:00'), (2, 32, 2, 72, '2026-01-03 09:05:00'),
        (3, 0, 0, 73, '2026-01-03 09:05:00'), (4, 31, 1, 71, '2026-01-09 09:05:00');
    -- Delivered. Cancelled before it left, in dollars. Waiting for its money.
    INSERT INTO ps_orders VALUES
        (1, 1, 1, 31, 5, 'Card', 1, 90, 1, '2026-01-04 09:10:00', '2026-01-07 09:00:00',
            '2026-01-04 09:09:00'),
        (2, 2, 2, 32, 6, 'Card', 2, 50, 0, '2026-01-03 09:21:00', '2026-01-03 15:00:00',
            '2026-01-03 09:20:00'),
        (3, 1, 4, 31, 2, 'Cheque', 1, 10, 0, '{NEVER}', '{NEVER}', '2026-01-09 09:10:00');
    INSERT INTO ps_order_slip VALUES (1, 2, 2, 2, 50, '2026-01-05 09:00:00');
    INSERT INTO ps_order_return VALUES (1, 1, 1, '2026-01-12 09:00:00')
"""


def test_from_the_visit_to_the_order(search, count):
    connection, found = search(SHOP)
    assert found["tool"] == "PrestaShop"
    assert count(connection, found) == {
        # Somebody who never says who they are is a person too.
        "visited": (4, 3),
        "account created": (1, 1),
        "cart started": (4, 3),
        "order placed": (3, 2),
        # Neither the one that was cancelled, nor the one that waits.
        "order paid": (1, 1),
        "order shipped": (1, 1),
        "order refunded": (1, 1),
        "return asked": (1, 1),
    }


def test_the_funnel_of_a_shop(search, funnel):
    steps = ("visited", "cart started", "order placed", "order paid")
    assert funnel(*search(SHOP), *steps) == [3, 3, 2, 1]


@pytest.mark.parametrize(
    ("by", "amounts"),
    [
        # In the currency of the shop: two dollars for one euro.
        ("country", {"FR": 100, "US": 25}),
        ("payment", {"Card": 115, "Cheque": 10}),
        ("customer type", {"registered": 100, "guest": 25}),
    ],
)
def test_what_is_sold(search, add_up, by, amounts):
    assert add_up(*search(SHOP), by, "sum:amount", of="order placed") == amounts


def test_the_page_of_a_visit(search, add_up):
    pages = add_up(*search(SHOP), "first page", "count_events", of="visited")
    assert pages == {"index": 1, "product": 3}
