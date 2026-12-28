"""Magento: the carts of a shop and its orders, until they are shipped or refunded.

Read in the code of Magento Open Source 2.4 in December 2026.
"""

from services.analytics.discovery.acts import Act, People, write_setup
from services.analytics.discovery.ask import Ask
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool

CUSTOMERS = People(
    "customer_entity",
    key="entity_id",
    name="{entity_id}",
    says={"group": "{group_id>customer_group.customer_group_code}"},
)
ORDER = {
    "amount": "{base_grand_total}",
    "country": "{billing_address_id>sales_order_address.country_id}",
    "coupon": "{coupon_code}",
}
ITS_ORDER = {
    "amount": "{base_grand_total}",
    "country": "{order_id>sales_order.billing_address_id>sales_order_address.country_id}",
}


def _of_an_order(name: str, table: str) -> Act:
    """An invoice, a parcel, a refund: their customer is the one of the order."""
    return Act(
        name,
        table,
        who="order_id>sales_order.customer_id",
        when="created_at",
        says=ITS_ORDER,
        or_else=["{order_id>sales_order.customer_email}"],
    )


ACTS = [
    Act("account created", "customer_entity", "entity_id", "created_at"),
    Act(
        "cart started",
        "quote",
        "customer_id",
        "created_at",
        "{items_count} > 0",
        # A guest has no number: their e-mail says who they are, once they give it.
        or_else=["{customer_email}", "cart {entity_id}"],
    ),
    Act(
        "order placed",
        "sales_order",
        "customer_id",
        "created_at",
        says=ORDER,
        or_else=["{customer_email}"],
    ),
    _of_an_order("order invoiced", "sales_invoice"),
    _of_an_order("order shipped", "sales_shipment"),
    _of_an_order("order refunded", "sales_creditmemo"),
    Act("wish added", "wishlist_item", "wishlist_id>wishlist.customer_id", "added_at"),
    Act(
        "review written", "review_detail", "customer_id", "review_id>review.created_at"
    ),
]


def find(tables: Tables, ask: Ask) -> Found:
    return write_setup(
        tables,
        ask,
        CUSTOMERS,
        ACTS,
        numbers=["amount"],
        filters=["country", "group", "coupon"],
        notes=[
            "Magento deletes the carts that nobody touched for 30 days, unless you changed "
            "it. Ask about the last month when a question starts with a cart.",
            "Somebody who buys without an account is known by their e-mail address.",
            "The amounts are in the base currency of the shop.",
        ],
    )


TOOL = Tool(
    name="Magento",
    needs={
        "sales_order": {"customer_is_guest", "base_grand_total"},
        "customer_entity": {"entity_id", "group_id"},
        "quote": {"reserved_order_id", "items_count"},
    },
    find=find,
    has_prefix=True,
)
