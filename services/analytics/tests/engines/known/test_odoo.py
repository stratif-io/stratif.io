"""Odoo is recognised by its own tables, whatever the applications that are installed."""

import pytest

pytestmark = pytest.mark.parametrize(
    "engine",
    [pytest.param("postgresql", marks=pytest.mark.xdist_group("postgresql"))],
    indirect=True,
)

# As Odoo 18 creates them, without the columns that do not matter here.
BASE = """
    CREATE TABLE ir_module_module (id SERIAL PRIMARY KEY, name VARCHAR, state VARCHAR);
    CREATE TABLE res_country (id SERIAL PRIMARY KEY, code VARCHAR(2) NOT NULL,
        name JSONB NOT NULL);
    CREATE TABLE res_partner (id SERIAL PRIMARY KEY, name VARCHAR, email VARCHAR,
        type VARCHAR, lang VARCHAR, active BOOLEAN DEFAULT TRUE, is_company BOOLEAN,
        parent_id INTEGER, commercial_partner_id INTEGER, country_id INTEGER,
        create_date TIMESTAMP);
    CREATE TABLE res_users (id SERIAL PRIMARY KEY, login VARCHAR NOT NULL,
        partner_id INTEGER NOT NULL, active BOOLEAN, share BOOLEAN,
        create_date TIMESTAMP);
    INSERT INTO res_country VALUES
        (75, 'FR', '{"en_US": "France"}'), (20, 'BE', '{"en_US": "Belgium"}');
    -- The shop itself, its public user, a company with a contact, then two people.
    INSERT INTO res_partner (id, name, type, lang, active, is_company, parent_id,
        commercial_partner_id, country_id, create_date) VALUES
        (1, 'My Company', 'contact', 'en_US', TRUE, TRUE, NULL, 1, 75, '2026-01-01'),
        (4, 'Public user', 'contact', 'en_US', FALSE, FALSE, NULL, 4, NULL, '2026-01-01'),
        (10, 'Acme', 'contact', 'fr_BE', TRUE, TRUE, NULL, 10, 20, '2026-01-02'),
        (11, 'Ann, Acme', 'contact', 'fr_BE', TRUE, FALSE, 10, 10, 20, '2026-01-02'),
        (12, 'Bob', 'contact', 'fr_FR', TRUE, FALSE, NULL, 12, 75, '2026-01-03'),
        (13, 'Bob, at home', 'delivery', 'fr_FR', TRUE, FALSE, 12, 12, 75, '2026-01-03'),
        (14, 'Cleo', 'contact', 'fr_FR', TRUE, FALSE, NULL, 14, NULL, '2026-01-04');
    INSERT INTO res_users (login, partner_id, active, share, create_date) VALUES
        ('admin', 1, TRUE, FALSE, '2026-01-01 08:00:00'),
        ('public', 4, FALSE, TRUE, '2026-01-01 08:00:00'),
        ('bob@example.com', 12, TRUE, TRUE, '2026-01-03 09:00:00')
"""
UTM = """
    CREATE TABLE utm_source (id SERIAL PRIMARY KEY, name VARCHAR NOT NULL);
    INSERT INTO utm_source VALUES (1, 'Newsletter')
"""
SALES = """
    CREATE TABLE sale_order (id SERIAL PRIMARY KEY, name VARCHAR, partner_id INTEGER,
        state VARCHAR, date_order TIMESTAMP, amount_total NUMERIC, source_id INTEGER,
        create_date TIMESTAMP);
    -- A quotation that became an order the next day, one that waits, one for Ann.
    INSERT INTO sale_order (id, partner_id, state, create_date, date_order,
        amount_total, source_id) VALUES
        (1, 10, 'sale', '2026-01-05 10:00:00', '2026-01-06 10:00:00', 900, 1),
        (2, 10, 'sent', '2026-01-07 10:00:00', '2026-01-07 10:00:00', 50, NULL),
        (3, 11, 'cancel', '2026-01-08 10:00:00', '2026-01-08 10:00:00', 70, NULL)
"""
WEBSITE = """
    CREATE TABLE website (id SERIAL PRIMARY KEY, name VARCHAR, user_id INTEGER);
    CREATE TABLE website_visitor (id SERIAL PRIMARY KEY, access_token VARCHAR,
        partner_id INTEGER, country_id INTEGER, create_date TIMESTAMP);
    CREATE TABLE website_track (id SERIAL PRIMARY KEY, visitor_id INTEGER NOT NULL,
        page_id INTEGER, url TEXT, visit_datetime TIMESTAMP NOT NULL,
        product_id INTEGER);
    INSERT INTO website VALUES (1, 'My Website', 2);
    INSERT INTO website_visitor VALUES
        (5, '12', 12, 75, '2026-01-03 09:00:00'), (6, 'f00d', NULL, 75, '2026-01-04');
    INSERT INTO website_track (visitor_id, page_id, url, visit_datetime, product_id)
        VALUES (5, 1, '/', '2026-01-03 09:00:00', NULL),
        (5, NULL, '/shop/desk-7', '2026-01-03 09:05:00', 7),
        (6, 1, '/', '2026-01-04 09:00:00', NULL),
        (6, NULL, '/shop/desk-7', '2026-01-04 09:01:00', 7);
    ALTER TABLE sale_order ADD COLUMN website_id INTEGER;
    -- Bob buys. Then somebody that nobody knows fills a cart, and so does Cleo.
    INSERT INTO sale_order (id, partner_id, state, create_date, date_order,
        amount_total, website_id) VALUES
        (4, 13, 'sale', '2026-01-03 09:06:00', '2026-01-03 09:10:00', 120, 1),
        (5, 4, 'draft', '2026-01-04 09:02:00', '2026-01-04 09:02:00', 120, 1),
        (6, 14, 'draft', '2026-01-05 09:00:00', '2026-01-05 09:00:00', 30, 1)
"""
INVOICES = """
    CREATE TABLE account_move (id SERIAL PRIMARY KEY, move_type VARCHAR NOT NULL,
        state VARCHAR NOT NULL, partner_id INTEGER, invoice_date DATE,
        amount_total NUMERIC);
    INSERT INTO account_move VALUES
        (1, 'out_invoice', 'posted', 10, '2026-01-06', 900),
        (2, 'out_invoice', 'draft', 10, '2026-01-09', 50),
        (3, 'in_invoice', 'posted', 10, '2026-01-09', 33),
        (4, 'out_refund', 'posted', 10, '2026-01-12', 100)
"""
CRM = """
    CREATE TABLE crm_stage (id SERIAL PRIMARY KEY, name JSONB, is_won BOOLEAN);
    CREATE TABLE crm_lead (id SERIAL PRIMARY KEY, partner_id INTEGER, active BOOLEAN,
        stage_id INTEGER, expected_revenue NUMERIC, source_id INTEGER,
        date_closed TIMESTAMP, create_date TIMESTAMP);
    INSERT INTO crm_stage VALUES (1, '{"en_US": "New"}', NULL), (4, '{"en_US": "Won"}', TRUE);
    INSERT INTO crm_lead VALUES
        (1, 10, TRUE, 4, 900, 1, '2026-01-06 11:00:00', '2026-01-04 10:00:00'),
        (2, NULL, FALSE, 1, 40, NULL, '2026-01-09 11:00:00', '2026-01-05 10:00:00'),
        (3, NULL, TRUE, 1, 60, NULL, NULL, '2026-01-06 10:00:00')
"""
COUNTER_AND_EVENTS = """
    CREATE TABLE pos_order (id SERIAL PRIMARY KEY, partner_id INTEGER, state VARCHAR,
        date_order TIMESTAMP, amount_total NUMERIC);
    CREATE TABLE event_registration (id SERIAL PRIMARY KEY, partner_id INTEGER,
        state VARCHAR, create_date TIMESTAMP, date_closed TIMESTAMP);
    INSERT INTO pos_order VALUES
        (1, 14, 'done', '2026-01-10 15:00:00', 12), (2, NULL, 'paid', '2026-01-10', 5),
        (3, 14, 'draft', '2026-01-11 15:00:00', 9);
    INSERT INTO event_registration VALUES
        (1, 12, 'done', '2026-01-10 10:00:00', '2026-01-20 18:00:00'),
        (2, 14, 'cancel', '2026-01-10 11:00:00', NULL)
"""
EVERYTHING = ";".join([BASE, UTM, SALES, WEBSITE, INVOICES, CRM, COUNTER_AND_EVENTS])


def test_from_the_visit_to_the_invoice(search, count):
    connection, found = search(EVERYTHING)
    assert found["tool"] == "Odoo"
    assert count(connection, found) == {
        "account created": (1, 1),
        "page viewed": (2, 2),
        "product viewed": (2, 2),
        # The cart of somebody that nobody knows would count for the public user.
        "cart started": (2, 2),
        "quotation created": (3, 1),
        "order confirmed": (2, 2),
        "invoice issued": (1, 1),
        "credit note issued": (1, 1),
        # A prospect without a name in the contacts is a person of their own.
        "lead created": (3, 3),
        "lead won": (1, 1),
        "lead lost": (1, 1),
        "bought at the counter": (1, 1),
        "event booked": (1, 1),
        "event attended": (1, 1),
    }


def test_an_odoo_that_only_sells(search, count):
    """No website, no invoices: neither their tables, nor their columns."""
    connection, found = search(";".join([BASE, SALES]))
    assert count(connection, found) == {
        "account created": (1, 1),
        "quotation created": (3, 1),
        "order confirmed": (1, 1),
    }
    names = [one["name"] for one in found["settings"]["custom_properties"]]
    assert names == ["amount", "country", "customer type", "language"]


def test_the_country_of_a_visitor_that_nobody_knows(search, add_up):
    of = {"of": "product viewed"}
    assert add_up(*search(EVERYTHING), "country", "count_events", **of) == {"FR": 2}


def test_a_visitor_who_buys(search, funnel):
    steps = ("product viewed", "cart started", "order confirmed")
    assert funnel(*search(EVERYTHING), *steps) == [2, 1, 1]


@pytest.mark.parametrize(
    ("by", "amounts"),
    [
        ("country", {"BE": 900, "FR": 120}),
        ("customer type", {"company": 900, "individual": 120}),
        ("source", {"Newsletter": 900, None: 120}),
    ],
)
def test_what_is_sold(search, add_up, by, amounts):
    assert (
        add_up(*search(EVERYTHING), by, "sum:amount", of="order confirmed") == amounts
    )
