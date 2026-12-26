"""WooCommerce: the orders of a shop and its customers, in the tables of its reports.

They are in the database of WordPress, whose tables have a prefix. Read in the code of
WooCommerce in December 2026.
"""

from services.analytics.discovery.ask import Ask, Option
from services.analytics.discovery.found import Found, Property
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool

# The reports of WooCommerce do not count them either.
NOT_AN_ORDER = "'wc-auto-draft', 'wc-checkout-draft', 'wc-trash'"


def find(tables: Tables, ask: Ask) -> Found:
    write, quoted = tables.backend, tables.quoted
    order = tables.table("wc_order_stats", "o")
    customer = tables.table("wc_customer_lookup", "c")
    counts = f"{order['status']} NOT IN ({NOT_AN_ORDER})"
    # A refund is a row too: it has the order for a parent, and takes the money back.
    is_order = [counts, f"{order['parent_id']} = 0"]
    is_refund = [counts, f"{order['parent_id']} <> 0"]
    dates = {
        "order created": (order, "date_created", is_order),
        "order paid": (order, "date_paid", is_order),
        "order completed": (order, "date_completed", is_order),
        "order refunded": (order, "date_created", is_refund),
        "account created": (customer, "date_registered", []),
    }
    of_order = {
        "status": f"REPLACE({order['status']}, 'wc-', '')",
        "total": order["total_sales"],
        "items": order["num_items_sold"],
    }
    options, branches = [], {}
    for name, (table, date, is_one) in dates.items():
        # Some versions write a date full of zeros for "never".
        tests = " AND ".join([*is_one, f"{table[date]} > '1970-01-02'"])
        clauses = f"FROM {table}", f"WHERE {tests}"
        count = tables.rows(f"SELECT COUNT(*) {' '.join(clauses)}")[0][0]
        if count:
            options.append(Option(value=name, label=name, detail=f"{count:,}"))
        said = of_order if table is order else dict.fromkeys(of_order, "NULL")
        columns = {"customer": table["customer_id"], "timestamp": table[date]}
        columns |= {"event_name": write.text(name), **said}
        branches[name] = tables.select(columns, *clauses)
    everything = [option.value for option in options] or [*branches]
    chosen = ask.several("counted", "What counts?", options, everything)

    union = "\nUNION ALL\n".join(branches[name] for name in chosen)
    rows = union.replace("\n", "\n  ")
    names = ("timestamp", "event_name", *of_order)
    return Found(
        query=tables.select(
            {
                "user_id": write.cast_to_text(customer["customer_id"]),
                **{name: f"e.{quoted(name)}" for name in names},
                "country": f"NULLIF({customer['country']}, '')",
            },
            f"FROM (\n  {rows}\n) AS e",
            f"JOIN {customer} ON {customer['customer_id']} = e.{quoted('customer')}",
        ),
        properties=[
            Property("status", "string", "status"),
            Property("total", "number", "total"),
            Property("items", "number", "items"),
            Property("country", "string", "country"),
        ],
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
