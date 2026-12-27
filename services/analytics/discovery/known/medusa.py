"""Medusa: the carts and the orders of a shop, until the parcels are delivered.

Read in the code of Medusa 2 in December 2026.
"""

from services.analytics.discovery.acts import Act, People, write_setup
from services.analytics.discovery.ask import Ask
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool

CUSTOMERS = People(
    "customer",
    says={
        "customer type": "CASE WHEN {has_account} THEN 'registered' ELSE 'guest' END"
    },
)
CART = {
    "country": "{shipping_address_id>cart_address.country_code}",
    "currency": "{currency_code}",
}
ORDER = {
    "country": "{shipping_address_id>order_address.country_code}",
    "currency": "{currency_code}",
}
PARCEL = {
    "country": "{order_id>order.shipping_address_id>order_address.country_code}",
    "currency": "{order_id>order.currency_code}",
}


def _parcel(name: str, when: str) -> Act:
    who = "order_id>order.customer_id"
    return Act(
        name,
        "order_fulfillment",
        who,
        f"fulfillment_id>fulfillment.{when}",
        says=PARCEL,
    )


ACTS = [
    Act("account created", "customer", "id", "created_at", "{has_account}"),
    # Whoever fills a cart has no name until they give their address.
    Act(
        "cart started", "cart", "customer_id", "created_at", says=CART, or_else=["{id}"]
    ),
    Act(
        "order placed",
        "order",
        "customer_id",
        "created_at",
        "{status} <> 'draft'",
        ORDER,
    ),
    Act("order cancelled", "order", "customer_id", "canceled_at", says=ORDER),
    _parcel("order shipped", "shipped_at"),
    _parcel("order delivered", "delivered_at"),
]


def find(tables: Tables, ask: Ask) -> Found:
    filters = ["country", "customer type", "currency"]
    return write_setup(tables, ask, CUSTOMERS, ACTS, filters=filters)


TOOL = Tool(
    name="Medusa",
    needs={
        "customer": {"has_account", "created_at"},
        "cart": {"customer_id", "completed_at"},
        "order": {"customer_id", "canceled_at"},
        "order_fulfillment": {"order_id", "fulfillment_id"},
    },
    find=find,
)
