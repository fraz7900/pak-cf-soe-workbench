.PHONY: offline intranet install check-schema-parity test-python test-domain test-web typecheck build-static check-gh-pages-budget verify-all

VITE_BASE_PATH ?= /pak-cf-soe-workbench/
MAX_DIST_MB ?= 100

install:
	uv sync --project packages/etl-python
	pnpm install

check-schema-parity:
	uv run --project packages/etl-python python -m etl.export_json_schema
	pnpm --filter @cf-workbench/domain-rules test

test-python:
	uv run --project packages/etl-python pytest
	uv run --project packages/etl-python python -m etl.validate_dataset

test-domain:
	pnpm --filter @cf-workbench/domain-rules test

test-web:
	pnpm --filter web test

typecheck:
	pnpm typecheck

build-static:
	VITE_BASE_PATH=$(VITE_BASE_PATH) pnpm --filter web build

offline:
	pnpm --filter web build:offline

# Same site with relative addresses, for any folder on an intranet server.
intranet:
	VITE_BASE_PATH=./ pnpm --filter web build --outDir dist-intranet
	python3 -c "import shutil; shutil.make_archive('apps/web/cf-workbench-intranet', 'zip', 'apps/web/dist-intranet')"

check-gh-pages-budget:
	@if [ ! -d "apps/web/dist" ]; then \
		echo "ERROR: apps/web/dist does not exist. Run 'make build-static' first."; \
		exit 1; \
	fi
	@SIZE_MB=$$(du -sm apps/web/dist | awk '{print $$1}'); \
	echo "Built dist/ size: $${SIZE_MB} MB (budget: <= $(MAX_DIST_MB) MB)"; \
	if [ "$$SIZE_MB" -gt "$(MAX_DIST_MB)" ]; then \
		echo "ERROR: dist/ exceeds GitHub Pages budget of $(MAX_DIST_MB) MB"; \
		exit 1; \
	fi
	@LARGE=$$(find apps/web/dist -type f -size +50M); \
	if [ -n "$$LARGE" ]; then \
		echo "ERROR: File exceeds 50 MB GitHub threshold: $$LARGE"; \
		exit 1; \
	fi
	@if grep -q 'src="/assets/' apps/web/dist/index.html; then \
		echo "ERROR: Unprefixed /assets/ path found in dist/index.html (breaks subpath GitHub Pages)"; \
		exit 1; \
	fi

verify-all: check-schema-parity test-python test-domain test-web typecheck build-static check-gh-pages-budget offline
	@echo "All verification checks passed."
