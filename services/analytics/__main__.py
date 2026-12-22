"""Start stratif.io: ``uv run serve``, or ``python -m services.analytics``."""

import argparse

import uvicorn

from services.analytics.config import settings


def main() -> None:
    parser = argparse.ArgumentParser(prog="serve", description="Start stratif.io")
    parser.add_argument("--reload", action="store_true", help="restart on code change")
    args = parser.parse_args()

    if settings.sample_data:
        from services.event_simulator.sample_db import ensure_sample

        ensure_sample(settings.data_dir / "sample.duckdb")

    print(
        f"stratif.io {settings.version} on http://{settings.host}:{settings.port}",
        flush=True,
    )
    uvicorn.run(
        "services.analytics.main:app",
        host=settings.host,
        port=settings.port,
        reload=args.reload,
        reload_dirs=["services"] if args.reload else None,
        log_config=None,  # logs go through structlog
        log_level=settings.log_level.lower(),
        access_log=False,  # AccessLogMiddleware does it, with the duration
    )


if __name__ == "__main__":
    main()
