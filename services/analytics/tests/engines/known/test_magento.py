"""Magento is recognised by its orders and its carts, whatever the prefix of its tables."""

import pytest

pytestmark = pytest.mark.parametrize(
    "engine",
    [
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("mysql", "mariadb")
    ],
    indirect=True,
)

# As Magento 2 creates them, without the columns that do not matter here.
TABLES = """
    CREATE TABLE {prefix}customer_group (
        customer_group_id INT UNSIGNED PRIMARY KEY,
        customer_group_code VARCHAR(32) NOT NULL);
    CREATE TABLE {prefix}customer_entity (
        entity_id INT UNSIGNED PRIMARY KEY, email VARCHAR(255),
        group_id SMALLINT UNSIGNED NOT NULL DEFAULT 0, created_in VARCHAR(255),
        created_at timestamp NOT NULL);
    CREATE TABLE {prefix}quote (
        entity_id INT UNSIGNED PRIMARY KEY, created_at timestamp NOT NULL,
        items_count INT UNSIGNED DEFAULT 0, customer_id INT UNSIGNED,
        customer_email VARCHAR(255),
        base_grand_total DECIMAL(20, 4) DEFAULT 0, reserved_order_id VARCHAR(64));
    CREATE TABLE {prefix}sales_order_address (
        entity_id INT UNSIGNED PRIMARY KEY, parent_id INT UNSIGNED,
        country_id VARCHAR(2), address_type VARCHAR(255));
    CREATE TABLE {prefix}sales_order (
        entity_id INT UNSIGNED PRIMARY KEY, state VARCHAR(32), status VARCHAR(32),
        customer_id INT UNSIGNED, customer_is_guest SMALLINT UNSIGNED,
        customer_email VARCHAR(128), quote_id INT, billing_address_id INT,
        shipping_address_id INT, base_grand_total DECIMAL(20, 4),
        coupon_code VARCHAR(255), created_at timestamp NOT NULL);
    CREATE TABLE {prefix}sales_invoice (
        entity_id INT UNSIGNED PRIMARY KEY, order_id INT UNSIGNED NOT NULL,
        base_grand_total DECIMAL(20, 4), created_at timestamp NOT NULL);
    CREATE TABLE {prefix}sales_shipment (
        entity_id INT UNSIGNED PRIMARY KEY, order_id INT UNSIGNED NOT NULL,
        customer_id INT, created_at timestamp NOT NULL);
    CREATE TABLE {prefix}sales_creditmemo (
        entity_id INT UNSIGNED PRIMARY KEY, order_id INT UNSIGNED NOT NULL,
        base_grand_total DECIMAL(20, 4), created_at timestamp NOT NULL);
    CREATE TABLE {prefix}wishlist (
        wishlist_id INT UNSIGNED PRIMARY KEY, customer_id INT UNSIGNED NOT NULL);
    CREATE TABLE {prefix}wishlist_item (
        wishlist_item_id INT UNSIGNED PRIMARY KEY, wishlist_id INT UNSIGNED NOT NULL,
        added_at timestamp NULL);
    CREATE TABLE {prefix}review (
        review_id BIGINT UNSIGNED PRIMARY KEY, created_at timestamp NOT NULL);
    CREATE TABLE {prefix}review_detail (
        detail_id BIGINT UNSIGNED PRIMARY KEY, review_id BIGINT UNSIGNED NOT NULL,
        customer_id INT UNSIGNED, nickname VARCHAR(128));
    INSERT INTO {prefix}customer_group VALUES (1, 'General'), (2, 'Wholesale');
    INSERT INTO {prefix}customer_entity VALUES
        (1, 'ann@shop.com', 2, 'Default Store View', '2026-01-02 09:00:00'),
        (2, 'bob@shop.com', 1, 'Default Store View', '2026-01-03 09:00:00');
    -- Ann buys. Cleo buys twice without an account. Bob leaves an empty cart, and two
    -- people leave before they say who they are.
    INSERT INTO {prefix}quote VALUES
        (11, '2026-01-05 08:50:00', 2, 1, 'ann@shop.com', 90, '000000001'),
        (12, '2026-01-06 08:50:00', 1, NULL, 'cleo@shop.com', 20, '000000002'),
        (13, '2026-01-08 08:50:00', 1, NULL, 'cleo@shop.com', 25, '000000003'),
        (14, '2026-01-08 10:00:00', 0, 2, 'bob@shop.com', 0, NULL),
        (15, '2026-01-09 10:00:00', 3, NULL, '', 60, NULL),
        (16, '2026-01-09 11:00:00', 1, NULL, '', 15, NULL);
    INSERT INTO {prefix}sales_order_address VALUES
        (101, 1, 'FR', 'billing'), (102, 1, 'BE', 'shipping'), (103, 2, 'US', 'billing'),
        (104, 3, 'US', 'billing');
    INSERT INTO {prefix}sales_order VALUES
        (1, 'complete', 'complete', 1, 0, 'ann@shop.com', 11, 101, 102, 90, NULL,
            '2026-01-05 09:00:00'),
        (2, 'closed', 'closed', NULL, 1, 'cleo@shop.com', 12, 103, NULL, 20, 'HELLO',
            '2026-01-06 09:00:00'),
        (3, 'canceled', 'canceled', NULL, 1, 'cleo@shop.com', 13, 104, NULL, 25, NULL,
            '2026-01-08 09:00:00');
    INSERT INTO {prefix}sales_invoice VALUES
        (1, 1, 90, '2026-01-05 09:05:00'), (2, 2, 20, '2026-01-06 09:05:00');
    INSERT INTO {prefix}sales_shipment VALUES (1, 1, 1, '2026-01-06 15:00:00');
    INSERT INTO {prefix}sales_creditmemo VALUES (1, 2, 20, '2026-01-07 15:00:00');
    INSERT INTO {prefix}wishlist VALUES (7, 2);
    INSERT INTO {prefix}wishlist_item VALUES
        (1, 7, '2026-01-03 09:10:00'), (2, 7, '2026-01-04 09:10:00');
    INSERT INTO {prefix}review VALUES
        (5, '2026-01-20 09:00:00'), (6, '2026-01-21 09:00:00');
    INSERT INTO {prefix}review_detail VALUES (1, 5, 1, 'Ann'), (2, 6, NULL, 'Nobody')
"""
MAGENTO = TABLES.format(prefix="")


def test_from_the_cart_to_the_review(search, count):
    connection, found = search(MAGENTO)
    assert found["tool"] == "Magento"
    assert count(connection, found) == {
        "account created": (2, 2),
        # A guest is somebody by their e-mail, or by their cart until they give it.
        "cart started": (5, 4),
        "order placed": (3, 2),
        "order invoiced": (2, 2),
        "order shipped": (1, 1),
        "order refunded": (1, 1),
        "wish added": (2, 1),
        "review written": (1, 1),
    }


def test_a_guest_who_buys_is_the_one_of_the_cart(search, funnel):
    steps = ("cart started", "order placed", "order invoiced", "order refunded")
    assert funnel(*search(MAGENTO), *steps) == [4, 2, 2, 1]


@pytest.mark.parametrize(
    ("by", "amounts"),
    [
        ("country", {"FR": 90, "US": 45}),
        ("group", {"Wholesale": 90, None: 45}),
        ("coupon", {"HELLO": 20, None: 115}),
    ],
)
def test_what_is_sold(search, add_up, by, amounts):
    assert add_up(*search(MAGENTO), by, "sum:amount", of="order placed") == amounts


def test_the_tables_can_have_a_prefix(search, count):
    connection, found = search(TABLES.format(prefix="mg_"))
    assert found["tool"] == "Magento"
    assert count(connection, found)["order placed"] == (3, 2)


def test_the_carts_do_not_stay(search):
    _, found = search(MAGENTO)
    assert any("30 days" in note for note in found["notes"])
