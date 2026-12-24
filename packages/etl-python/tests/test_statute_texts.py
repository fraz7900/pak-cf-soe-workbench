"""The full statute texts shown in the app, and the excerpts that quote them."""

from __future__ import annotations

import pytest

from etl.build_verified_data import legal_corpus
from etl.statute_texts import statute_texts


@pytest.fixture(scope="module")
def acts() -> dict[str, dict]:
    return {act["act_id"]: act for act in statute_texts()}


def _entry(act: dict, kind: str, number: str) -> dict:
    return next(e for e in act["entries"] if e["kind"] == kind and e["number"] == number)


def _excerpt(clause_id: str) -> str:
    return next(c["text"] for c in legal_corpus()["clauses"] if c["clause_id"] == clause_id)


def test_each_act_is_complete(acts: dict) -> None:
    soe = acts["SOE-ACT-2023"]["entries"]
    assert [e["number"] for e in soe if e["kind"] == "section"] == [str(n) for n in range(1, 38)]
    assert [e["number"] for e in soe if e["kind"] == "schedule"] == ["I", "II", "III", "IV", "V", "VI"]
    pfm = acts["PFM-ACT-2019"]["entries"]
    assert len(pfm) == 51
    assert [e["number"] for e in pfm if e["number"].startswith("40")] == ["40", "40A", "40B", "40C", "40D", "40E"]


def test_every_entry_cites_a_file_and_pages(acts: dict) -> None:
    for act in acts.values():
        for entry in act["entries"]:
            assert entry["text"].strip(), entry["number"]
            assert entry["source_file"].endswith(".pdf"), entry["number"]
            assert 1 <= entry["page_from"] <= entry["page_to"], entry["number"]


def test_amendment_is_applied_and_old_wording_kept(acts: dict) -> None:
    removal = _entry(acts["SOE-ACT-2023"], "section", "13")
    assert "provisions of this Act.\nProvided that for reasons to be recorded" in removal["text"]
    assert any(a["original_text"] for a in removal["amendments"])


def test_known_printed_oddities_are_flagged(acts: dict) -> None:
    soe = acts["SOE-ACT-2023"]
    assert any("public service obligations" in n for n in _entry(soe, "schedule", "II")["notes"])
    assert any("apply mutatis mutandis" in n for n in _entry(soe, "section", "17")["notes"])


def test_excerpts_quote_the_gazette_punctuation(acts: dict) -> None:
    soe = acts["SOE-ACT-2023"]
    removal = _entry(soe, "section", "13")["text"].replace("\n", " ")
    excerpt = _excerpt("SOE-ACT-S13-REMOVAL")
    assert excerpt.split(" (2) ")[0] in removal
    schedule = _entry(soe, "schedule", "I")["text"]
    assert _excerpt("SOE-ACT-SCHED1") == f"Entities to Whom this Law is Extended\n{schedule}"
    assert "enterprise: ________ 13." in _excerpt("SOE-ACT-SCHED3-SCI")
