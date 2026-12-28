"""PrestaShop: the visits of a shop, its carts and its orders.

Read in the code of PrestaShop 8.2 in December 2026.
"""

from services.analytics.discovery.acts import Act, People, write_setup
from services.analytics.discovery.ask import Ask
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool

CUSTOMERS = People(
    "customer",
    key="id_customer",
    name="{id_customer}",
    says={
        "customer type": "CASE WHEN {is_guest} = 0 THEN 'registered' ELSE 'guest' END",
        "newsletter": "CASE WHEN {newsletter} = 1 THEN 'yes' ELSE 'no' END",
    },
)
COUNTRY = "{id_address_delivery>address.id_country>country.iso_code}"
ORDER = {
    "amount": "{total_paid} / {conversion_rate}",
    "country": COUNTRY,
    "payment": "{payment}",
}
REFUND = {"amount": "{amount} / {conversion_rate}"}
VISITOR = ["guest {id_guest}"]


def _order(name: str, when: str, only: str = "") -> Act:
    return Act(name, "orders", "id_customer", when, only, ORDER)


ACTS = [
    Act(
        "visited",
        "connections",
        "id_guest>guest.id_customer",
        "date_add",
        says={"first page": "{id_page>page.id_page_type>page_type.name}"},
        or_else=VISITOR,
    ),
    Act("account created", "customer", "id_customer", "date_add", "{is_guest} = 0"),
    Act(
        "cart started",
        "cart",
        "id_customer",
        "date_add",
        says={"country": COUNTRY},
        or_else=VISITOR,
    ),
    _order("order placed", "date_add"),
    # PrestaShop calls "valid" an order that is paid and that nobody cancelled.
    _order("order paid", "invoice_date", "{valid} = 1"),
    # Its date moves once more when it is delivered.
    _order("order shipped", "delivery_date", "{current_state>order_state.shipped} = 1"),
    Act("order refunded", "order_slip", "id_customer", "date_add", says=REFUND),
    Act("return asked", "order_return", "id_customer", "date_add"),
]


def find(tables: Tables, ask: Ask) -> Found:
    return write_setup(
        tables,
        ask,
        CUSTOMERS,
        ACTS,
        numbers=["amount"],
        filters=["country", "payment", "customer type"],
        notes=[
            "The dates are in the time zone of the shop, and the amounts in its currency.",
            "Somebody who buys without an account is a new customer each time.",
        ],
    )


TOOL = Tool(
    name="PrestaShop",
    needs={
        "orders": {"id_order", "current_state", "valid"},
        "customer": {"id_customer", "is_guest"},
        "cart": {"id_cart", "id_guest"},
    },
    find=find,
    has_prefix=True,
)
