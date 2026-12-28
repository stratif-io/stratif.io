"""WooCommerce: the orders of a shop and its customers, in the tables of its reports.

They are in the database of WordPress, whose tables have a prefix. Read in the code of
WooCommerce in December 2026.
"""

from services.analytics.discovery.acts import Act, People, write_setup
from services.analytics.discovery.ask import Ask
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool

CUSTOMERS = People(
    "wc_customer_lookup",
    key="customer_id",
    name="{customer_id}",
    says={"country": "{country}"},
)
ORDER = {
    "status": "REPLACE({status}, 'wc-', '')",
    "total": "{total_sales}",
    "items": "{num_items_sold}",
}
# The reports of WooCommerce do not count the others either.
COUNTS = "{status} NOT IN ('wc-auto-draft', 'wc-checkout-draft', 'wc-trash')"
# A refund is a row too: it has the order for a parent, and takes the money back.
IS_ORDER, IS_REFUND = (
    f"{COUNTS} AND {{parent_id}} = 0",
    f"{COUNTS} AND {{parent_id}} <> 0",
)


def _order(name: str, when: str, only: str = IS_ORDER) -> Act:
    return Act(name, "wc_order_stats", "customer_id", when, only, ORDER)


ACTS = [
    _order("order created", "date_created"),
    _order("order paid", "date_paid"),
    _order("order completed", "date_completed"),
    _order("order refunded", "date_created", IS_REFUND),
    Act("account created", "wc_customer_lookup", "customer_id", "date_registered"),
]


def find(tables: Tables, ask: Ask) -> Found:
    return write_setup(
        tables,
        ask,
        CUSTOMERS,
        ACTS,
        numbers=["total", "items"],
        filters=["status", "country"],
        notes=["The dates are in the time zone of the shop."],
    )


TOOL = Tool(
    name="WooCommerce",
    needs={
        "wc_order_stats": {
            "order_id",
            "parent_id",
            "date_created",
            "date_paid",
            "date_completed",
            "num_items_sold",
            "total_sales",
            "status",
            "customer_id",
        },
        "wc_customer_lookup": {"customer_id", "date_registered", "country"},
    },
    find=find,
    has_prefix=True,
)
