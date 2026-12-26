"""Matomo is recognised whatever the prefix of its tables, and is ready to use."""

import pytest

from services.analytics.tests.engines.known.script import insert

# As the code of Matomo 5 creates them, without the columns that do not matter here.
TABLES = """
    CREATE TABLE matomo_site (idsite INTEGER(10) UNSIGNED NOT NULL AUTO_INCREMENT,
        name VARCHAR(90) NOT NULL, main_url VARCHAR(255) NOT NULL, PRIMARY KEY (idsite));
    CREATE TABLE matomo_goal (idsite int(11) NOT NULL, idgoal int(11) NOT NULL,
        name varchar(50) NOT NULL, deleted tinyint(4) NOT NULL default '0',
        PRIMARY KEY (idsite, idgoal));
    CREATE TABLE matomo_custom_dimensions (idcustomdimension BIGINT UNSIGNED NOT NULL,
        idsite BIGINT UNSIGNED NOT NULL, name VARCHAR(100) NOT NULL,
        `index` SMALLINT UNSIGNED NOT NULL, scope VARCHAR(10) NOT NULL,
        active TINYINT UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (idcustomdimension, idsite));
    CREATE TABLE matomo_log_visit (idvisit BIGINT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
        idsite INTEGER(10) UNSIGNED NOT NULL, idvisitor BINARY(8) NOT NULL,
        visit_last_action_time DATETIME NOT NULL, config_id BINARY(8) NOT NULL,
        location_ip VARBINARY(16) NOT NULL, user_id VARCHAR(200) NULL,
        referer_type TINYINT(1) UNSIGNED NULL, referer_name VARCHAR(255) NULL,
        config_os CHAR(3) NULL, config_browser_name VARCHAR(40) NULL,
        config_device_type TINYINT(100) NULL, config_resolution VARCHAR(18) NULL,
        location_browser_lang VARCHAR(20) NULL, location_country CHAR(3) NULL,
        location_city varchar(255) NULL, custom_dimension_1 VARCHAR(255) NULL,
        custom_dimension_2 VARCHAR(255) NULL, PRIMARY KEY (idvisit),
        INDEX index_idsite_datetime (idsite, visit_last_action_time));
    CREATE TABLE matomo_log_action (
        idaction INTEGER(10) UNSIGNED NOT NULL AUTO_INCREMENT, name VARCHAR(4096),
        hash INTEGER(10) UNSIGNED NOT NULL, type TINYINT UNSIGNED NULL,
        url_prefix TINYINT(2) NULL, PRIMARY KEY (idaction),
        INDEX index_type_hash (type, hash));
    CREATE TABLE matomo_log_link_visit_action (
        idlink_va BIGINT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
        idsite int(10) UNSIGNED NOT NULL, idvisitor BINARY(8) NOT NULL,
        idvisit BIGINT(10) UNSIGNED NOT NULL, custom_float DOUBLE NULL DEFAULT NULL,
        server_time DATETIME NOT NULL, idaction_name INTEGER(10) UNSIGNED,
        idaction_url INTEGER(10) UNSIGNED DEFAULT NULL,
        idaction_event_action INTEGER(10) UNSIGNED DEFAULT NULL,
        idaction_event_category INTEGER(10) UNSIGNED DEFAULT NULL,
        custom_dimension_1 VARCHAR(255) NULL, PRIMARY KEY (idlink_va),
        INDEX index_idvisit (idvisit), INDEX index_idsite_servertime (idsite, server_time));
    CREATE TABLE matomo_log_conversion (idvisit BIGINT(10) unsigned NOT NULL,
        idsite int(10) unsigned NOT NULL, idvisitor BINARY(8) NOT NULL,
        server_time datetime NOT NULL, idgoal int(10) NOT NULL,
        buster int unsigned NOT NULL, idorder varchar(100) default NULL,
        url VARCHAR(4096) NOT NULL, revenue DOUBLE default NULL,
        PRIMARY KEY (idvisit, idgoal, buster),
        INDEX index_idsite_datetime (idsite, server_time))
"""
SHOP, BLOG = 1, 2
# Ann, Bob on two devices, and somebody who reads the blog.
VISITS = {
    1: (SHOP, "ann00000", None, "fr", "SF", "MAC", 0, 2, "Google", "free"),
    2: (SHOP, "bob-home", "bob", "us", "CM", "AND", 1, 1, "", "pro"),
    3: (SHOP, "bob-work", "bob", "us", "PS", "WIN", 0, 6, "spring", "pro"),
    4: (BLOG, "reader00", None, "xx", "ZZ", "???", None, 1, "", None),
}
PAGE, OUTLINK, DOWNLOAD, TITLE, SEARCH, EVENT, ACTION, LABEL, CONTENT = (
    *(1, 2, 3, 4, 8),
    *(10, 11, 12, 13),
)
NAMES = [
    ("shop.example/", PAGE),
    ("shop.example/pricing?plan=pro", PAGE),
    ("blog.example/hello", PAGE),
    ("Home", TITLE),
    ("Pricing", TITLE),
    ("shop.example/pricing?plan=pro", EVENT),
    ("Videos", EVENT),
    ("Play", ACTION),
    ("The tour", LABEL),
    ("shop.example/guide.pdf", DOWNLOAD),
    ("partner.example/", OUTLINK),
    ("blue shoes", SEARCH),
    ("shop.example/", CONTENT),
]
# When, the visit, the address and its kind, the name and its kind.
ACTIONS = [
    ("01-05 09:00", 1, ("shop.example/", PAGE), ("Home", TITLE)),
    ("01-05 09:01", 1, ("shop.example/pricing?plan=pro", PAGE), ("Pricing", TITLE)),
    ("01-05 09:03", 1, ("shop.example/guide.pdf", DOWNLOAD), None),
    ("01-05 09:04", 1, None, ("blue shoes", SEARCH)),
    ("01-05 09:05", 1, ("partner.example/", OUTLINK), None),
    ("01-06 10:00", 2, ("shop.example/", PAGE), ("Home", TITLE)),
    ("01-07 11:00", 3, ("shop.example/pricing?plan=pro", PAGE), ("Pricing", TITLE)),
    # Something was on the page. Nobody did it.
    ("01-07 11:01", 3, ("shop.example/", CONTENT), None),
    ("01-08 12:00", 4, ("blog.example/hello", PAGE), None),
]
# When, the visit, the goal, how much. 0 is an order, and -1 a cart.
CONVERSIONS = [
    ("01-05 09:02", 1, 1, None),
    ("01-07 11:04", 3, -1, 40),
    ("01-07 11:05", 3, 0, 40),
]


def script() -> str:
    ids = {name: number for number, name in enumerate(NAMES, start=1)}
    steps = [
        TABLES,
        insert(
            "matomo_site", idsite=SHOP, name="The shop", main_url="https://shop.example"
        ),
        insert(
            "matomo_site", idsite=BLOG, name="The blog", main_url="https://blog.example"
        ),
        insert("matomo_goal", idsite=SHOP, idgoal=1, name="Signed up"),
        *(
            insert(
                "matomo_custom_dimensions",
                idcustomdimension=index,
                idsite=SHOP,
                name=name,
                **{"`index`": index},
                scope="visit",
                active=active,
            )
            for index, name, active in [(1, "Plan", 1), (2, "Old", 0)]
        ),
        # The same name again, on an action this time.
        insert(
            "matomo_custom_dimensions",
            idcustomdimension=3,
            idsite=SHOP,
            name="Plan",
            **{"`index`": 1},
            scope="action",
            active=1,
        ),
        *(
            insert("matomo_log_action", idaction=id, name=name, hash=id, type=kind)
            for (name, kind), id in ids.items()
        ),
    ]
    for id, (site, who, known, country, browser, os, device, *source) in VISITS.items():
        kind, referrer, plan = source
        steps.append(
            insert(
                "matomo_log_visit",
                idvisit=id,
                idsite=site,
                idvisitor=who,
                user_id=known,
                visit_last_action_time="2026-01-08 12:00:00",
                config_id="12345678",
                location_ip="1234",
                location_country=country,
                config_browser_name=browser,
                config_os=os,
                config_device_type=device,
                referer_type=kind,
                referer_name=referrer,
                custom_dimension_1=plan,
                custom_dimension_2=plan,
            )
        )

    def happened(when: str, visit: int) -> dict:
        site, who, *_ = VISITS[visit]
        moment = f"2026-{when}:00"
        return {
            "idvisit": visit,
            "idsite": site,
            "idvisitor": who,
            "server_time": moment,
        }

    for when, visit, address, name in ACTIONS:
        said = {
            "idaction_url": address and ids[address],
            # Nothing is a zero here.
            "idaction_name": ids[name] if name else 0,
        }
        table = "matomo_log_link_visit_action"
        steps.append(insert(table, **happened(when, visit), **said))
    steps.append(
        insert(
            "matomo_log_link_visit_action",
            **happened("01-05 09:02", 1),
            idaction_url=ids["shop.example/pricing?plan=pro", EVENT],
            idaction_event_category=ids["Videos", EVENT],
            idaction_event_action=ids["Play", ACTION],
            idaction_name=ids["The tour", LABEL],
            custom_float=12.5,
            custom_dimension_1="enterprise",
        )
    )
    # An application can say what happened without saying where.
    steps.append(
        insert(
            "matomo_log_link_visit_action",
            **happened("01-06 10:01", 2),
            idaction_event_category=ids["Videos", EVENT],
            idaction_event_action=ids["Play", ACTION],
        )
    )
    steps += [
        insert(
            "matomo_log_conversion",
            **happened(when, visit),
            idgoal=goal,
            buster=0,
            url="https://shop.example/",
            revenue=revenue,
        )
        for when, visit, goal, revenue in CONVERSIONS
    ]
    return ";".join(steps)


@pytest.fixture(
    scope="module",
    params=[
        pytest.param(name, marks=pytest.mark.xdist_group(name))
        for name in ("mysql", "mariadb")
    ],
)
def connection(filled, request) -> str:
    return filled(request.param, script())


@pytest.fixture
def search(api, connection):
    def search(**answers: list[str]) -> dict:
        response = api.post(
            f"/api/connections/{connection}/discover", json={"answers": answers}
        )
        assert response.status_code == 200, response.text
        return response.json()

    return search


def names(found: dict) -> dict[str, int]:
    return {action["name"]: action["events"] for action in found["preview"]["actions"]}


def test_it_is_recognised_and_needs_no_answer(search):
    found = search()
    assert found["tool"] == "Matomo"
    assert names(found) == {
        "/": 2,
        "/pricing?plan=pro": 2,
        "Videos: Play": 2,
        "Signed up": 1,
        "download": 1,
        "order": 1,
        "outlink": 1,
        "site search": 1,
    }
    # Bob has two devices, and said who he was on both.
    assert found["preview"]["people"] == 2
    assert found["preview"]["first"][:16] == "2026-01-05T09:00"
    assert found["preview"]["last"][:16] == "2026-01-07T11:05"


def test_the_questions_have_a_first_answer(search):
    questions = {question["id"]: question for question in search()["questions"]}
    website = questions["website"]
    assert website["answer"] == [str(SHOP)]
    assert [option["label"] for option in website["options"]] == [
        "The shop",
        "The blog",
    ]
    counted = [(one["label"], one["detail"]) for one in questions["counted"]["options"]]
    assert counted == [
        ("Page views", "4"),
        ("Events that the site sends", "2"),
        ("Searches on the site", "1"),
        ("Downloads", "1"),
        ("Links to other sites", "1"),
        ("Goals", "1"),
        ("Orders", "1"),
    ]
    examples = [option["detail"] for option in questions["pages"]["options"]]
    assert examples == ["/pricing?plan=pro", "Pricing", "page view"]


def test_an_answer_changes_what_is_found(search):
    assert names(search(website=[str(BLOG)])) == {"/hello": 1}
    assert names(search(pages=["title"], counted=["pages"])) == {
        "Home": 2,
        "Pricing": 2,
    }
    assert names(search(pages=["one"], counted=["pages", "goals"])) == {
        "page view": 4,
        "Signed up": 1,
    }


def test_the_codes_have_names(api, connection, search):
    """Matomo writes SF, MAC and 0 for Safari, a Mac and a computer."""
    found = search()
    said = {one["name"]: one["type"] for one in found["settings"]["custom_properties"]}
    assert said == {
        "page": "string",
        "page_title": "string",
        "search": "string",
        "link": "string",
        "label": "string",
        "value": "number",
        "revenue": "number",
        "country": "string",
        "device": "string",
        "browser": "string",
        "os": "string",
        "channel": "string",
        "referrer": "string",
        "utm_campaign": "string",
        # What the action says, and what the visitor is.
        "Plan": "string",
        "visit_Plan": "string",
    }
    url = f"/api/connections/{connection}"
    assert api.put(f"{url}/schema", json=found["settings"]).status_code == 200
    who = ["country", "device", "browser", "os", "channel", "referrer", "visit_Plan"]
    asked = {
        "connection_id": connection,
        "row_dimensions": ",".join(who),
        "measures": "unique_users",
    }
    rows = api.get("/api/pivot", params=asked).json()["data"]
    assert {tuple(row[name] for name in who) for row in rows} == {
        ("FR", "desktop", "Safari", "Mac", "search engine", "Google", "free"),
        ("US", "smartphone", "Chrome Mobile", "Android", "direct", None, "pro"),
        ("US", "desktop", "Microsoft Edge", "Windows", "campaign", None, "pro"),
    }


def test_the_pages_of_stratif_read_it(api, connection, search):
    url = f"/api/connections/{connection}"
    settings = search()["settings"]
    assert api.put(f"{url}/schema", json=settings).status_code == 200

    def ask(page: str, **params) -> dict:
        answer = api.get(f"/api/{page}", params={"connection_id": connection, **params})
        assert answer.status_code == 200, answer.text
        return answer.json()

    steps = "/,/pricing?plan=pro,Signed up"
    funnel = ask("path-funnel", events=steps)["data"]
    assert [step["users"] for step in funnel] == [2, 2, 1]
    asked = {"row_dimensions": "event_name", "measures": "sum:revenue"}
    rows = ask("pivot", **asked)["data"]
    assert {"event_name": "order", "sum_revenue": 40} in rows
