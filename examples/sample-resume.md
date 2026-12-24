<!-- layout: resume -->
# Alex Rivera

Springfield · alex.rivera@example.com · [github.com/example](https://github.com/example)

Backend developer: Python, Go, PostgreSQL · BSc Computer Science 2024

Builds small services that stay up. Writes the tests and the runbook with the code. Open to remote roles.

## Experience

### Backend Developer · Example Logistics · Mar 2024 – present · remote
- Built the parcel-tracking API in Go; p95 response time fell from 480 ms to 120 ms after adding a read cache.
- Wrote 210 automated tests and a load test that runs before every release.
- Moved nightly batch jobs to a queue, so one failed job no longer stops the rest.

### Junior Developer · Sample Bakery Co · Jun 2022 – Feb 2024
- Built the order system for three shops in Python and PostgreSQL.
- Added daily backups with a monthly restore test.

## Projects

### queue-lite · github.com/example/queue-lite
A small job queue on top of PostgreSQL.
Stack: Python, PostgreSQL, pytest

- Added retries with backoff and a dead-letter table for jobs that keep failing.
- Kept it to one table and one worker loop, so it runs anywhere PostgreSQL runs.
- 64 tests, including a crash test that kills the worker mid-job.

### status-page · github.com/example/status-page
A static status page fed by health checks.
Stack: Go, GitHub Actions

- Reads health checks from a JSON file and builds a plain HTML page.
- Publishes on every push, so the page is never older than the last check.

## Core skills
**Languages:** Python, Go, SQL · **Data:** PostgreSQL, Redis · **Tools:** Docker, GitHub Actions, pytest

## Education
**BSc Computer Science** · Example State University · GPA 3.4/4.0 · graduated May 2024
