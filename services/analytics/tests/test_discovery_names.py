import pytest

from services.analytics.discovery.unknown import names


@pytest.mark.parametrize(
    ("table", "column", "said"),
    [
        ("orders", "paid_at", "order paid"),
        ("orders", "createdAt", "order created"),
        ("orders", "order_date", "order"),
        ("dim_customers", "timecreated", "customer created"),
        ("bookings", "booked_at", "booking"),
        ("gate_log", "date", "gate log"),
        ("categories", "created_on", "category created"),
        ("orders", "date_add", "order added"),
        ("customer_entity", "created_at", "customer created"),
        ("entity", "created_at", "entity created"),
    ],
)
def test_a_date_of_a_table_has_the_name_of_an_action(table, column, said):
    assert names.action(names.nouns([table])[table], column) == said


def test_a_word_that_starts_every_name_says_nothing():
    tables = ["mdl_user", "mdl_course", "mdl_logstore_standard_log"]
    assert list(names.nouns(tables).values()) == [
        "user",
        "course",
        "logstore standard log",
    ]


@pytest.mark.parametrize(
    "column",
    [
        *("updated_at", "expires_on", "lastAccess", "date_of_birth", "end_date"),
        *("date_upd", "tms"),
        # What Airbyte, Fivetran and Stitch add to every table.
        *("_airbyte_extracted_at", "_fivetran_synced", "_sdc_batched_at"),
    ],
)
def test_some_dates_say_nothing_of_what_people_do(column):
    assert not names.is_date_of_action(column)


@pytest.mark.parametrize("column", ["ended_at", "finished_at", "validated_on", "date"])
def test_the_others_do(column):
    assert names.is_date_of_action(column)


@pytest.mark.parametrize(
    "column", ["created_at", "createdAt", "date_add", "datec", "date_registered"]
)
def test_a_row_says_when_it_was_made(column):
    assert names.is_creation(column)


@pytest.mark.parametrize("column", ["paid_at", "date", "newsletter_date_add"])
def test_another_date_says_something_else(column):
    assert not names.is_creation(column)


@pytest.mark.parametrize(
    ("column", "thing"),
    [
        ("customer_id", "customer"),
        ("userId", "user"),
        ("userid", "user"),
        ("id_client", "client"),
        ("order_item_id", "order item"),
        ("id", ""),
        ("paid", ""),
    ],
)
def test_a_column_can_lead_to_another_table(column, thing):
    assert names.pointed_at(column) == thing


@pytest.mark.parametrize(
    "column", ["name", "firstName", "username", "customer_name", "email", "ip_address"]
)
def test_some_columns_say_who_somebody_is(column):
    assert names.is_personal(column)


@pytest.mark.parametrize("column", ["product_name", "plan_name", "country", "skip"])
def test_the_others_say_what_it_is_about(column):
    assert not names.is_personal(column)


@pytest.mark.parametrize("value", ["staff", "Admin", "is_test", "internal users"])
def test_some_people_do_not_count(value):
    assert names.is_not_counted(value)


@pytest.mark.parametrize("value", ["customer", "contest", "robotics"])
def test_the_others_count(value):
    assert not names.is_not_counted(value)
