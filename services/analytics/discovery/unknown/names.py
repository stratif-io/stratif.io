"""What the name of a table or of a column says, in English and in French."""

import re
from collections.abc import Iterable

# From the most to the least likely to be the people that a product follows.
PEOPLE = (
    *("user", "customer", "member", "person", "client", "subscriber", "visitor"),
    *("patient", "student", "player", "guest", "account", "contact", "profile"),
    *("utilisateur", "membre", "personne", "abonne", "adherent", "usager", "compte"),
)
# Somebody can be a user and one of these, or have a table for the rest: "user_profiles".
_ALSO_PEOPLE = {
    *("candidate", "applicant", "employee", "worker", "driver", "teacher", "learner"),
    *("seller", "buyer", "host", "tenant", "lead", "prospect", "donor", "freelancer"),
    *("interimaire", "candidat", "salarie", "employe", "chauffeur", "livreur"),
    *("enseignant", "professeur", "eleve", "etudiant", "apprenant", "vendeur"),
    *("acheteur", "locataire", "benevole", "donateur"),
}
_SHEETS = {"profile", "profil", "detail", "info", "preference", "setting"}
# Made by the software, or about the software.
_TECHNICAL = {
    *("migration", "schema", "version", "setting", "config", "token", "password"),
    *("permission", "job", "queue", "lock", "cache", "backup"),
}
# Done to people, and not by them.
_SENT = {"notification", "mail", "email", "sms", "reminder", "alert"}
_LAYERS = {"dim", "fct", "fact", "stg", "raw", "src", "tbl", "mart"}

_LOGS = {"event", "log", "track", "tracking", "action", "activity", "hit", "audit"}
_IDENTITIES = {"anonymous", "distinct", "device", "cookie"}
KINDS = {"type", "kind", "way", "direction", "sens"}
_ROLES = {"role", "type", "kind", "group", "category", "genre"}

_CREATION = re.compile(r"creat|^(datec|(add|insert|join|register)(ed)?|registered)$")
# The last ones are those of a loader: Airbyte, Fivetran, Stitch and dlt.
_NOT_A_DATE_OF_ACTION = re.compile(
    r"(^|_)(updat|modif|last|expir|birth|born|naissance|derni|deadline|echeance|schedul"
    r"|planned|prevu|(end|ends|start|starts|begin|debut|fin|until|due|next|valid|dob|maj"
    r"|upd|tms)(_|$)|airbyte|fivetran|sdc|dlt)"
)
_DATE = re.compile(r"date|time|creat|(^|_)(at|on|ts|day|jour|le)(_|$)")
_AFTERTHOUGHT = re.compile(r"(^|_)(delet|archiv|read|seen|synced|suppr|lue?(_|$))")
_AMOUNT = re.compile(
    r"(^|_)(amount|price|total|quantity|qty|duration|seconds|minutes|hours|score"
    r"|rating|cost|revenue|discount|montant|prix|quantite|duree|nb|nombre)(_|$)"
)
# "product_name" says what it is about, and "customer_name" who somebody is.
_PERSONAL = re.compile(
    rf"(^|_)(first|last|full|family|given|sur|nick|{'|'.join(PEOPLE)})_?name(_|$)|^name$"
    r"|mail|phone|mobile|address|street|birth|passw|secret|token|hash"
    r"|(^|_)(ip|iban|nom|prenom|adresse)(_|$)"
)
# Several people share it in a product for companies: it is then the name of theirs.
_CLIENT = re.compile(r"^(customer|client|account)_?name$|^nom_(client|compte)$")
_NOT_COUNTED = re.compile(
    r"(^|[^a-z])(test|staff|admin|internal|employee|bot|robot|demo|fake|qa|interne)"
    r"s?([^a-z]|$)",
    re.IGNORECASE,
)


def words(name: str) -> list[str]:
    """``gateLog`` and ``gate_log`` are the same two words."""
    apart = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name)
    return [word for word in re.split(r"[\W_]+", apart.lower()) if word]


def singular(word: str) -> str:
    if word == "people":
        return "person"
    if word.endswith("ies"):
        return f"{word[:-3]}y"
    if re.search(r"(ss|sh|ch|x)es$", word):
        return word[:-2]
    return word if re.search(r"(ss|us|is|[^s])$", word) else word[:-1]


def nouns(tables: Iterable[str]) -> dict[str, str]:
    """What one row of each table is: ``dim_customers`` holds a "customer".

    A word that starts all the names, such as the one of the software, says nothing.
    """
    said = {table: words(table) for table in tables}
    starts = {those[0] for those in said.values()}
    skipped = _LAYERS | (starts if len(starts) == 1 and len(said) > 2 else set())
    return {table: _noun(those, skipped) for table, those in said.items()}


def _noun(said: list[str], skipped: set[str]) -> str:
    while len(said) > 1 and said[0] in skipped:
        said = said[1:]
    # Some programs write "customer_entity" for a customer.
    if len(said) > 1 and said[-1] == "entity":
        said = said[:-1]
    return " ".join([*said[:-1], singular(said[-1])])


def describes_people(noun: str) -> bool:
    """Whether a row can say more about somebody, and not what they did."""
    return noun in {*PEOPLE, *_ALSO_PEOPLE} or noun.split()[-1] in _SHEETS


def is_technical(noun: str) -> bool:
    return any(singular(word) in _TECHNICAL for word in noun.split())


def verb(column: str) -> str:
    """``shipped_at`` says "shipped", and ``date`` nothing."""
    empty = {"at", "on", "le", "date", "day", "jour", "time", "timestamp", "ts"}
    said = " ".join(word for word in words(column) if word not in empty)
    return re.sub(r"\badd$", "added", re.sub(r"^time(?=.)|(?<=ed)at$", "", said))


def action(noun: str, column: str) -> str:
    """``orders.paid_at`` is "order paid". ``visits.visited_at`` is only "visit"."""
    how = verb(column)
    repeats = any(word[:4] == how[:4] for word in noun.split())
    return f"{noun} {how}" if how and not repeats else noun


def is_creation(column: str) -> bool:
    """Whether a date is the one of the row itself, and not of what came next."""
    return bool(_CREATION.search(verb(column)))


def is_date_of_action(column: str) -> bool:
    return not _NOT_A_DATE_OF_ACTION.search("_".join(words(column)))


def is_date(column: str) -> bool:
    return bool(_DATE.search("_".join(words(column))))


def is_afterthought(column: str) -> bool:
    return bool(_AFTERTHOUGHT.search("_".join(words(column))))


def is_amount(column: str) -> bool:
    return bool(_AMOUNT.search("_".join(words(column))))


def is_personal(column: str) -> bool:
    return bool(_PERSONAL.search("_".join(words(column))))


def is_client_name(column: str) -> bool:
    return bool(_CLIENT.search("_".join(words(column))))


def is_not_counted(text: str) -> bool:
    """Whether a role or a yes/no column says "not a customer"."""
    return bool(_NOT_COUNTED.search(text))


def is_own(column: str) -> bool:
    """Whether a column only tells the rows of its table apart: a loader adds one to
    every table, such as ``_airbyte_raw_id``."""
    return column.startswith("_") or column in ("uuid", "guid") or is_key(column)


def is_sent(noun: str) -> bool:
    """A mail is received: nobody did anything."""
    return noun.split()[-1] in _SENT


def is_role(column: str) -> bool:
    """Whether a column of the people puts them in groups."""
    return words(column)[-1] in _ROLES


def is_identity(column: str) -> bool:
    said = pointed_at(column)
    return said in PEOPLE or said in _IDENTITIES or words(column) == ["uid"]


def is_email(column: str) -> bool:
    return "mail" in column.lower()


def names_the_action(noun: str, column: str) -> bool:
    """``event_name`` does it anywhere, and ``type`` in a table of events."""
    said = "".join(words(column))
    if re.fullmatch(r"(event|action|activity)(name|type)?", said):
        return True
    return noun.split()[-1] in _LOGS and said in {"name", "type", "kind"}


def is_key(column: str) -> bool:
    """Whether a column tells the rows of a table apart, in any table."""
    return column in ("id", "rowid", "entity_id")


def pointed_at(column: str) -> str:
    """What a column leads to, if its name says so: ``customer_id`` is a "customer"."""
    said = words(column)
    if len(said) > 1 and said[-1] in ("id", "uuid", "key", "fk"):
        return " ".join([*said[:-2], singular(said[-2])])
    if len(said) > 1 and said[0] in ("id", "fk"):
        return " ".join([*said[1:-1], singular(said[-1])])
    if len(said) == 1 and said[0].endswith("id") and len(said[0]) > 4:
        return singular(said[0][:-2])
    return ""
