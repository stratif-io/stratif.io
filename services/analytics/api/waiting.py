"""Whether somebody still waits for the answer."""

from asyncio import create_task
from collections.abc import AsyncIterator, Callable
from threading import Event
from typing import Annotated

from fastapi import Depends, Request


async def _listen(request: Request) -> AsyncIterator[Callable[[], bool]]:
    """Behind the middlewares of the app, ``request.is_disconnected()`` is always false."""
    has_left = Event()

    async def wait() -> None:
        while (await request.receive())["type"] != "http.disconnect":
            pass
        has_left.set()

    waiting = create_task(wait())
    try:
        yield lambda: not has_left.is_set()
    finally:
        waiting.cancel()


# For a route that asks many things: it is false as soon as the browser closed the page,
# or gave up on its question.
IsWaitedFor = Annotated[Callable[[], bool], Depends(_listen)]
