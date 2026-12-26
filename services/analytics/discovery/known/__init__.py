"""The tools whose tables we know, one file each.

A new file is found by itself. It has a ``TOOL``: a name, the tables that prove that
it is there, and the function that writes the setup.
"""

from importlib import import_module
from pkgutil import iter_modules

from services.analytics.discovery.tool import Tool

TOOLS: list[Tool] = [
    import_module(f"{__name__}.{module.name}").TOOL for module in iter_modules(__path__)
]
