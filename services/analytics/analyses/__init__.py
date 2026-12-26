"""The standard analyses: a question whose words can change, its query and its answer.

Each one is a file of ``standard/``, and is found by itself. It then has a page in the
interface, a place in the menu, a table, its SQL, and a test on every engine.
"""

from importlib import import_module
from pkgutil import iter_modules

from services.analytics.analyses import standard
from services.analytics.analyses.analysis import Analysis

ANALYSES: dict[str, Analysis] = {
    module.name: import_module(f"{standard.__name__}.{module.name}").ANALYSIS
    for module in iter_modules(standard.__path__)
}
