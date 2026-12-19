.PHONY: test test-slow eval prepare fixtures

test:           ## fast tests (no network, no paid model)
	cd backend && .venv/bin/pytest -q -m "not slow"

test-slow:      ## real MCP subprocesses
	cd backend && .venv/bin/pytest -q -m slow

prepare:        ## build datasets/<id>/ from data/
	cd backend && .venv/bin/python -m observe.datasets.prepare

fixtures:       ## regenerate contracts/fixtures from the scripted model
	cd backend && OPENROUTER_MODEL=$${OPENROUTER_MODEL:-anthropic/claude-haiku-5.5} .venv/bin/python -m observe.fixtures

eval:           ## LIVE smoke eval, costs real money (DATASET=om BUDGET=1.00)
	set -a; . ./.env; set +a; backend/.venv/bin/python evals/run.py --dataset $${DATASET:-om} --budget $${BUDGET:-1.00}
