"""What the search finds in three applications that run on MySQL.

Their tables, shortened, with the names and the types that their code gives them, and
rows that we made up. Read in the code of each of them in December 2026.
"""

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

PRESTASHOP = f"""
    CREATE TABLE ps_shop (id_shop INT UNSIGNED PRIMARY KEY, name VARCHAR(64));
    CREATE TABLE ps_customer (
        id_customer INT(10) UNSIGNED PRIMARY KEY, id_shop INT(11) UNSIGNED,
        email VARCHAR(255), passwd VARCHAR(255), last_passwd_gen timestamp,
        birthday DATE, newsletter TINYINT(1) UNSIGNED, newsletter_date_add DATETIME,
        date_add DATETIME NOT NULL, date_upd DATETIME NOT NULL,
        reset_password_validity DATETIME);
    CREATE TABLE ps_orders (
        id_order INT(10) UNSIGNED PRIMARY KEY, reference VARCHAR(255),
        id_shop INT(11) UNSIGNED, id_customer INT(10) UNSIGNED, payment VARCHAR(255),
        total_paid DECIMAL(20, 6) NOT NULL DEFAULT '0.000000',
        invoice_date DATETIME NOT NULL, delivery_date DATETIME NOT NULL,
        date_add DATETIME NOT NULL, date_upd DATETIME NOT NULL);
    CREATE TABLE ps_configuration (id_configuration INT(10) UNSIGNED PRIMARY KEY,
        name VARCHAR(254), value TEXT, date_add DATETIME NOT NULL);
    INSERT INTO ps_shop VALUES (1, 'Shop');
    INSERT INTO ps_customer VALUES
        (1, 1, 'ann@shop.com', '', '2024-01-02 09:00:00', '0000-00-00', 1,
            '2024-01-02 09:30:00', '2024-01-02 09:00:00', '2024-01-09 09:00:00', '{NEVER}'),
        (2, 1, 'bob@shop.com', '', '2024-01-03 09:00:00', '1990-02-01', 0,
            NULL, '2024-01-03 09:00:00', '2024-01-03 09:00:00', '{NEVER}'),
        (3, 1, 'cleo@shop.com', '', '2024-01-04 09:00:00', NULL, 1,
            '{NEVER}', '2024-01-04 09:00:00', '2024-01-04 09:00:00', '{NEVER}');
    INSERT INTO ps_orders VALUES
        (1, 'XKBKNABJK', 1, 1, 'Card', 40.5, '2024-01-05 09:00:00',
            '2024-01-08 09:00:00', '2024-01-05 08:55:00', '2024-01-08 09:00:00'),
        (2, 'OHSATSERP', 1, 1, 'Card', 12, '2024-01-06 09:00:00',
            '{NEVER}', '2024-01-06 08:55:00', '2024-01-06 09:00:00'),
        (3, 'UOYEVOLI', 1, 2, 'Cheque', 8, '{NEVER}',
            '{NEVER}', '2024-01-07 08:55:00', '2024-01-07 08:55:00');
    INSERT INTO ps_configuration VALUES (1, 'PS_LANG', '1', '2024-01-01 00:00:00')
"""

# Every table leads to a store.
MAGENTO = """
    CREATE TABLE store (store_id SMALLINT UNSIGNED PRIMARY KEY, code VARCHAR(32));
    CREATE TABLE customer_entity (
        entity_id INT UNSIGNED PRIMARY KEY, email VARCHAR(255),
        store_id SMALLINT UNSIGNED, created_at timestamp, updated_at timestamp,
        dob DATE, rp_token VARCHAR(128), rp_token_created_at DATETIME,
        FOREIGN KEY (store_id) REFERENCES store (store_id));
    CREATE TABLE quote (
        entity_id INT UNSIGNED PRIMARY KEY, store_id SMALLINT UNSIGNED,
        created_at timestamp, updated_at timestamp, grand_total DECIMAL(20, 4),
        customer_id INT UNSIGNED, customer_email VARCHAR(255),
        FOREIGN KEY (store_id) REFERENCES store (store_id));
    CREATE TABLE sales_order (
        entity_id INT UNSIGNED PRIMARY KEY, status VARCHAR(32),
        store_id SMALLINT UNSIGNED, customer_id INT UNSIGNED,
        grand_total DECIMAL(20, 4), quote_id INT, created_at timestamp,
        updated_at timestamp,
        FOREIGN KEY (customer_id) REFERENCES customer_entity (entity_id),
        FOREIGN KEY (store_id) REFERENCES store (store_id));
    CREATE TABLE sales_invoice (
        entity_id INT UNSIGNED PRIMARY KEY, store_id SMALLINT UNSIGNED,
        order_id INT UNSIGNED, created_at timestamp, updated_at timestamp,
        FOREIGN KEY (order_id) REFERENCES sales_order (entity_id),
        FOREIGN KEY (store_id) REFERENCES store (store_id));
    INSERT INTO store VALUES (1, 'default'), (2, 'fr');
    INSERT INTO customer_entity VALUES
        (1, 'ann@shop.com', 1, '2024-01-02 09:00:00', '2024-01-02 09:00:00',
            NULL, '', '2024-01-02 09:00:00'),
        (2, 'bob@shop.com', 2, '2024-01-03 09:00:00', '2024-01-03 09:00:00',
            NULL, '', '2024-01-03 09:00:00');
    INSERT INTO quote VALUES
        (1, 1, '2024-01-05 08:50:00', '2024-01-05 09:00:00', 40.5, 1, ''),
        (2, 1, '2024-01-05 10:00:00', '2024-01-05 10:00:00', 12, 2, ''),
        (3, 1, '2024-01-05 10:00:00', '2024-01-05 10:00:00', 7, NULL, 'x@shop.com');
    INSERT INTO sales_order VALUES
        (1, 'complete', 1, 1, 40.5, 1, '2024-01-05 09:00:00', '2024-01-05 09:00:00'),
        (2, 'pending', 1, NULL, 7, 3, '2024-01-05 10:05:00', '2024-01-05 10:05:00');
    INSERT INTO sales_invoice VALUES
        (1, 1, 1, '2024-01-05 09:10:00', '2024-01-05 09:10:00')
"""

# The keys are called "rowid", and the customers "societe".
DOLIBARR = """
    CREATE TABLE llx_user (rowid INT PRIMARY KEY, employee TINYINT, login VARCHAR(50),
        datec DATETIME, tms timestamp, datelastlogin DATETIME);
    CREATE TABLE llx_societe (rowid INT PRIMARY KEY, nom VARCHAR(128),
        town VARCHAR(50), datec DATETIME, tms timestamp, fk_user_creat INT);
    CREATE TABLE llx_commande (
        rowid INT PRIMARY KEY, ref VARCHAR(30), fk_soc INT NOT NULL, tms timestamp,
        date_valid DATETIME, date_cloture DATETIME, date_creation DATETIME,
        fk_user_author INT, total_ht DOUBLE(24, 8),
        FOREIGN KEY (fk_soc) REFERENCES llx_societe (rowid),
        FOREIGN KEY (fk_user_author) REFERENCES llx_user (rowid));
    CREATE TABLE llx_facture (
        rowid INT PRIMARY KEY, ref VARCHAR(30), fk_soc INT NOT NULL, tms timestamp,
        datec DATETIME, fk_user_author INT, total_ttc DOUBLE(24, 8),
        FOREIGN KEY (fk_soc) REFERENCES llx_societe (rowid),
        FOREIGN KEY (fk_user_author) REFERENCES llx_user (rowid));
    INSERT INTO llx_user VALUES
        (1, 1, 'zoe', '2024-01-01 09:00:00', '2024-01-01 09:00:00', '2024-02-01 09:00:00');
    INSERT INTO llx_societe VALUES
        (1, 'Ann & Co', 'Paris', '2024-01-02 09:00:00', '2024-01-02 09:00:00', 1),
        (2, 'Bob', 'Lyon', '2024-01-03 09:00:00', '2024-01-03 09:00:00', 1);
    INSERT INTO llx_commande VALUES
        (1, 'CO1', 1, '2024-01-05 09:00:00', NULL, '2024-01-07 09:00:00',
            '2024-01-05 09:00:00', 1, 40.5),
        (2, 'CO2', 2, '2024-01-06 09:00:00', NULL, NULL, '2024-01-06 09:00:00', 1, 12);
    INSERT INTO llx_facture VALUES
        (1, 'FA1', 1, '2024-01-07 09:00:00', '2024-01-07 09:00:00', 1, 48.6)
"""

FOUND = {
    "PrestaShop": (
        PRESTASHOP,
        "ps_customer",
        {
            "customer added": 3,
            "order added": 3,
            "order invoice": 2,
            "order delivery": 1,
        },
    ),
    "Magento": (
        MAGENTO,
        "customer_entity",
        {
            "customer created": 2,
            "quote created": 2,
            "sales order created": 1,
            "sales invoice created": 1,
        },
    ),
    # Its users are the likeliest people, and the companies are one answer away.
    "Dolibarr": (
        DOLIBARR,
        "llx_societe",
        {
            "societe datec": 2,
            "commande creation": 2,
            "commande cloture": 1,
            "facture datec": 1,
        },
    ),
}


@pytest.mark.parametrize("shop", FOUND)
def test_the_search_finds_what_the_customers_do(api, filled, engine, shop):
    script, people, actions = FOUND[shop]
    connection = filled(engine, f"SET sql_mode = ''; {script}")
    url = f"/api/connections/{connection}/discover"
    found = api.post(url, json={}).json()
    [asked] = [one for one in found["questions"] if one["id"] == "people"]
    assert people in [option["value"] for option in asked["options"][:2]]
    if asked["answer"] != [people]:
        found = api.post(url, json={"answers": {"people": [people]}}).json()
    done = {one["name"]: one["events"] for one in found["preview"]["actions"]}
    assert done == actions


def test_a_group_that_is_everybody_is_not_left_out(api, filled, engine):
    """All the users of a Dolibarr are employees."""
    url = f"/api/connections/{filled(engine, DOLIBARR)}/discover"
    found = api.post(url, json={"answers": {"people": ["llx_user"]}}).json()
    assert "left_out" not in [one["id"] for one in found["questions"]]
    assert found["preview"]["people"] == 1


def test_the_pages_have_the_right_numbers(api, filled, engine):
    shop = filled(engine, f"SET sql_mode = ''; {PRESTASHOP}")
    url = f"/api/connections/{shop}"
    found = api.post(f"{url}/discover", json={}).json()
    assert api.put(f"{url}/schema", json=found["settings"]).status_code == 200
    asked = {
        "connection_id": shop,
        "events": "customer added,order added,order delivery",
    }
    funnel = api.get("/api/path-funnel", params=asked).json()["data"]
    assert [step["users"] for step in funnel] == [3, 2, 1]
    asked = {
        "connection_id": shop,
        "row_dimensions": "payment",
        "measures": "sum:total_paid",
        "event_filter": "order added",
    }
    rows = api.get("/api/pivot", params=asked).json()["data"]
    assert {row["payment"]: row["sum_total_paid"] for row in rows} == {
        "Card": 52.5,
        "Cheque": 8,
    }
