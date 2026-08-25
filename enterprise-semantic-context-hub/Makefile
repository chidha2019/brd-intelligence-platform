.PHONY: help up down logs api ui test lint format bootstrap

help:
	@printf '%s\n' 'make up        Start PostgreSQL, API, and UI' 'make down      Stop the local stack' 'make logs      Follow stack logs' 'make api       Start the Python API locally' 'make ui        Start the React UI locally' 'make test      Run backend tests' 'make lint      Run Python and TypeScript checks'

up:
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f

api:
	cd backend && uvicorn app.main:app --reload --host 0.0.0.0 --port 8098

ui:
	cd frontend && npm run dev -- --host 0.0.0.0

test:
	cd backend && python -m unittest discover -s tests -v

lint:
	cd backend && ruff check app tests
	cd frontend && npm run typecheck

format:
	cd backend && ruff format app tests

