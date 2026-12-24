"""Export canonical JSON Schema from Pydantic v2 models into packages/domain-rules/schema/."""

from __future__ import annotations

import json
from pathlib import Path

from etl.models import CanonicalSchemaBundle

REPO_ROOT = Path(__file__).resolve().parents[4]
SCHEMA_OUTPUT_PATH = REPO_ROOT / "packages" / "domain-rules" / "schema" / "canonical.schema.json"


def export_canonical_schema(output_path: Path = SCHEMA_OUTPUT_PATH) -> Path:
    schema = CanonicalSchemaBundle.model_json_schema()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return output_path


def main() -> None:
    out = export_canonical_schema()
    print(f"Exported canonical JSON Schema to {out}")


if __name__ == "__main__":
    main()
