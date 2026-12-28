"""Discourse: what the members of a forum do, from their first day to their replies.

Read in the code of Discourse in December 2026.
"""

from services.analytics.discovery.acts import Act, People, write_setup
from services.analytics.discovery.ask import Ask
from services.analytics.discovery.found import Found
from services.analytics.discovery.tables import Tables
from services.analytics.discovery.tool import Tool

MEMBERS = People("users", says={"trust level": "{trust_level}", "language": "{locale}"})
# The robots have no positive number, and a private message is a topic too.
BY_SOMEBODY = "{user_id} > 0 AND {deleted_at} IS NULL"
DEVICE = {"device": "CASE WHEN {mobile} THEN 'mobile' ELSE 'desktop' END"}
ACTS = [
    Act("signed up", "users", "id", "created_at", "{id} > 0"),
    Act("visited", "user_visits", "user_id", "visited_at", says=DEVICE),
    Act(
        "topic started",
        "topics",
        "user_id",
        "created_at",
        f"{BY_SOMEBODY} AND {{archetype}} = 'regular'",
    ),
    Act(
        "replied",
        "posts",
        "user_id",
        "created_at",
        f"{BY_SOMEBODY} AND {{post_type}} = 1 AND {{post_number}} > 1 "
        "AND {topic_id>topics.archetype} = 'regular'",
    ),
    Act("liked", "user_actions", "user_id", "created_at", "{action_type} = 1"),
]


def find(tables: Tables, ask: Ask) -> Found:
    filters = ["trust level", "device", "language"]
    notes = ["Discourse keeps one visit a day for each member, without its hour."]
    return write_setup(tables, ask, MEMBERS, ACTS, filters=filters, notes=notes)


TOOL = Tool(
    name="Discourse",
    needs={
        "users": {"trust_level"},
        "user_visits": {"visited_at", "posts_read"},
        "topics": {"archetype", "user_id"},
        "posts": {"post_number", "topic_id"},
        "user_actions": {"action_type", "acting_user_id"},
    },
    find=find,
)
