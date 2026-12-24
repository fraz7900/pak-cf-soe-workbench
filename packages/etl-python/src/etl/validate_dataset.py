"""CLI validator for all canonical JSON datasets under apps/web/public/data/."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from etl.models import (
    DebtGuaranteeRecord,
    FinancialAnnual,
    FiscalFlow,
    GovernanceCompliance,
    MacroFrdlaParams,
    SoeMaster,
    StatutoryClause,
)
from etl.statute_texts import Act
from etl.validators import validate_all_records

T = TypeVar("T", bound=BaseModel)

REPO_ROOT = Path(__file__).resolve().parents[4]
DEFAULT_DATA_DIR = REPO_ROOT / "apps" / "web" / "public" / "data"


def _load_list(data_dir: Path, filename: str, model_cls: type[T]) -> list[T]:
    path = data_dir / filename
    if not path.exists():
        raise FileNotFoundError(f"Missing required dataset file: {path}")
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise ValueError(f"Expected JSON array in {path}, got {type(raw).__name__}")
    return [model_cls.model_validate(item) for item in raw]


def validate_dataset_dir(data_dir: Path = DEFAULT_DATA_DIR) -> tuple[bool, list[str], dict[str, int]]:
    """Validate all canonical JSON datasets and return (ok, errors, counts)."""
    errors: list[str] = []
    try:
        soes = _load_list(data_dir, "soes_master.json", SoeMaster)
        financials = _load_list(data_dir, "financials_annual.json", FinancialAnnual)
        fiscal_flows = _load_list(data_dir, "fiscal_flows.json", FiscalFlow)
        debt_records = _load_list(data_dir, "debt_and_guarantees.json", DebtGuaranteeRecord)
        governance = _load_list(data_dir, "governance_compliance.json", GovernanceCompliance)
        macro_params = _load_list(data_dir, "macro_frdla_params.json", MacroFrdlaParams)
        statutory = _load_list(data_dir, "statutory_corpus.json", StatutoryClause)
        acts = _load_list(data_dir, "statute_texts.json", Act)
    except (FileNotFoundError, ValueError, ValidationError) as exc:
        return False, [str(exc)], {}

    errors.extend(validate_all_records(soes, financials, fiscal_flows, debt_records, governance))

    provenance_path = data_dir / "provenance.json"
    if not provenance_path.exists():
        errors.append(f"Missing required manifest: {provenance_path}")
    else:
        provenance = json.loads(provenance_path.read_text(encoding="utf-8"))
        if not isinstance(provenance, dict) or "datasets" not in provenance:
            errors.append("provenance.json must be an object containing a 'datasets' key")

    counts = {
        "soes_master": len(soes),
        "financials_annual": len(financials),
        "fiscal_flows": len(fiscal_flows),
        "debt_and_guarantees": len(debt_records),
        "governance_compliance": len(governance),
        "macro_frdla_params": len(macro_params),
        "statutory_corpus": len(statutory),
        "statute_texts": len(acts),
    }
    return len(errors) == 0, errors, counts


def main() -> None:
    data_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DATA_DIR
    ok, errors, counts = validate_dataset_dir(data_dir)
    if not ok:
        print("DATASET VALIDATION FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        sys.exit(1)
    summary = ", ".join(f"{k}={v}" for k, v in counts.items())
    print(f"DATASET VALIDATION PASSED ({data_dir}): {summary}")


if __name__ == "__main__":
    main()
