"""`applicant-selection` command: one-time Gmail consent and the polling loop."""

import argparse
import logging
import sys

from applicant_selection.config import get_settings
from applicant_selection.db.session import make_engine, make_session_factory
from applicant_selection.ingestion.gmail import (
    GmailEmailSource,
    GmailNotAuthorizedError,
    authorize_gmail,
    build_gmail_service,
)
from applicant_selection.ingestion.poll import ingest_once, poll_forever
from applicant_selection.queue.postgres import PostgresJobQueue
from applicant_selection.storage.s3 import S3DocumentStorage

log = logging.getLogger("applicant_selection")


def _poll(once: bool) -> None:
    settings = get_settings()
    session_factory = make_session_factory(make_engine(settings.database_url))
    storage = S3DocumentStorage.from_settings(settings)
    storage.ensure_bucket()
    queue = PostgresJobQueue(session_factory)
    source = GmailEmailSource(
        build_gmail_service(settings), lookback_days=settings.gmail_lookback_days
    )

    def run_pass() -> None:
        report = ingest_once(source, session_factory, storage=storage, queue=queue)
        log.info("poll done: %s, failed: %d", report.counts or "nothing new", len(report.failed))

    if once:
        run_pass()
    else:
        poll_forever(run_pass, interval_seconds=settings.gmail_poll_seconds)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="applicant-selection")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("gmail-auth", help="authorize read-only Gmail access (opens a browser)")
    poll = commands.add_parser("poll", help="ingest new applicant emails from Gmail")
    poll.add_argument("--once", action="store_true", help="run one pass and exit")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        if args.command == "gmail-auth":
            authorize_gmail(get_settings())
            log.info("Gmail authorized; token saved to %s", get_settings().gmail_token_path)
        else:
            _poll(args.once)
    except GmailNotAuthorizedError as e:
        log.error("%s", e)
        return 2
    except KeyboardInterrupt:
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
