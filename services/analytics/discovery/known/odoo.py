"""Odoo: what the customers of a company do, from their visits to their invoices.

Each application has its tables, and the ones that are not installed are left out. Read in
the code of Odoo 18 in December 2026.
"""

from services.analytics.discovery.acts import Act, People, write_setup
from services.analytics.discovery.ask import Ask
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool

CUSTOMERS = People(
    "res_partner",
    # A company and its contacts are one customer. So are somebody and their addresses.
    name="COALESCE({commercial_partner_id}, {id})",
    says={
        "country": "{country_id>res_country.code}",
        "customer type": (
            "CASE WHEN {commercial_partner_id>res_partner.is_company} "
            "THEN 'company' ELSE 'individual' END"
        ),
        "language": "{lang}",
    },
)
VISIT = {
    "who": "visitor_id>website_visitor.partner_id",
    "when": "visit_datetime",
    "says": {
        "page": "{url}",
        "country": "{visitor_id>website_visitor.country_id>res_country.code}",
    },
    "or_else": ["visitor {visitor_id}"],
}
# Until somebody says who they are, their cart belongs to the public user of the website.
NOBODY = "{website_id>website.user_id>res_users.partner_id}"
ORDER = {"amount": "{amount_total}", "source": "{source_id>utm_source.name}"}
INVOICE = {"amount": "{amount_total}"}
LEAD = {"amount": "{expected_revenue}", "source": "{source_id>utm_source.name}"}


def _order(name: str, when: str, only: str) -> Act:
    return Act(name, "sale_order", "partner_id", when, only, ORDER)


def _invoice(name: str, kind: str) -> Act:
    only = f"{{move_type}} = '{kind}' AND {{state}} = 'posted'"
    return Act(name, "account_move", "partner_id", "invoice_date", only, INVOICE)


def _lead(name: str, when: str, only: str = "") -> Act:
    return Act(name, "crm_lead", "partner_id", when, only, LEAD, or_else=["lead {id}"])


ACTS = [
    Act("page viewed", "website_track", only="{product_id} IS NULL", **VISIT),
    Act("product viewed", "website_track", only="{product_id} IS NOT NULL", **VISIT),
    Act(
        "account created",
        "res_users",
        "partner_id",
        "create_date",
        "{share} AND {active}",
    ),
    _order("cart started", "create_date", f"{{partner_id}} <> {NOBODY}"),
    _order("quotation created", "create_date", "{website_id} IS NULL"),
    # Its date becomes the one of the day when it is confirmed.
    _order("order confirmed", "date_order", "{state} IN ('sale', 'done')"),
    _invoice("invoice issued", "out_invoice"),
    _invoice("credit note issued", "out_refund"),
    _lead("lead created", "create_date"),
    _lead("lead won", "date_closed", "{stage_id>crm_stage.is_won}"),
    _lead("lead lost", "date_closed", "NOT {active}"),
    Act(
        "bought at the counter",
        "pos_order",
        "partner_id",
        "date_order",
        "{state} IN ('paid', 'done', 'invoiced')",
        {"amount": "{amount_total}"},
    ),
    Act(
        "event booked",
        "event_registration",
        "partner_id",
        "create_date",
        "{state} <> 'cancel'",
    ),
    Act(
        "event attended",
        "event_registration",
        "partner_id",
        "date_closed",
        "{state} = 'done'",
    ),
]


def find(tables: Tables, ask: Ask) -> Found:
    return write_setup(
        tables,
        ask,
        CUSTOMERS,
        ACTS,
        numbers=["amount"],
        filters=["country", "customer type", "source", "language"],
        notes=[
            "A company and its contacts are one customer.",
            "The amounts are in the currency of each order.",
            "Odoo only keeps the visits of the pages that it is asked to track.",
        ],
    )


TOOL = Tool(
    name="Odoo",
    needs={
        "ir_module_module": {"state"},
        "res_partner": {"commercial_partner_id", "is_company", "country_id"},
        "res_users": {"partner_id", "share"},
    },
    find=find,
)
