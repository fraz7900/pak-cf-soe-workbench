"""Puts the transcribed Acts into the one shape the app reads."""

from __future__ import annotations

import json
from pathlib import Path, PurePosixPath

from pydantic import BaseModel, ConfigDict, Field

FULL_TEXT_DIR = Path(__file__).resolve().parents[2] / "sources" / "full_text"
ACT_FILES = ("soe_act_2023.json", "pfm_act_2019.json")


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Amendment(_Strict):
    by: str = Field(min_length=1)
    detail: str | None
    original_text: str | None


class Entry(_Strict):
    kind: str = Field(pattern="^(preamble|section|schedule)$")
    number: str = Field(min_length=1)
    heading: str
    chapter: str | None
    text: str = Field(min_length=1)
    source_file: str = Field(min_length=1)
    page_from: int = Field(ge=1)
    page_to: int = Field(ge=1)
    amendments: tuple[Amendment, ...]
    notes: tuple[str, ...]


class Act(_Strict):
    act_id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    as_amended_to: str = Field(min_length=1)
    notes: tuple[str, ...]
    entries: tuple[Entry, ...]


def _file_name(documents: dict[str, str], key: str) -> str:
    return PurePosixPath(documents[key]).name


def _printed_note(item: dict) -> str:
    return f'Printed as "{item["printed"]}" (PDF page {item["page"]}). {item["note"]}'


def _amendment(item: dict) -> Amendment:
    detail = " ".join(part for part in (item.get("change"), item.get("note")) if part)
    return Amendment(by=item["by"], detail=detail or None, original_text=item.get("original_text"))


def _entry(raw: dict, kind: str, documents: dict[str, str]) -> Entry:
    return Entry(
        kind="preamble" if raw["number"] == "preamble" else kind,
        number=raw["number"],
        heading=raw["heading"],
        chapter=raw["chapter"],
        text=raw["text"],
        source_file=_file_name(documents, raw["doc"]),
        page_from=raw["pages"][0],
        page_to=raw["pages"][1],
        amendments=tuple(_amendment(a) for a in raw.get("amendments", [])),
        notes=(*raw.get("notes", []), *(_printed_note(p) for p in raw.get("printed_as", []))),
    )


def _act(raw: dict) -> Act:
    documents = raw["documents"]
    # Notes on how the law applies come first, ahead of notes on the transcription.
    applied = tuple(
        f'{n["note"]} ({_file_name(documents, n["doc"]) if n["doc"] in documents else PurePosixPath(n["doc"]).name}, PDF page {n["page"]})'
        for n in raw.get("application_notes", [])
    )
    return Act(
        act_id=raw["act_id"],
        title=raw["title"],
        as_amended_to=raw["as_amended_to"],
        notes=(*applied, *raw.get("notes", []), *raw.get("transcription_notes", [])),
        entries=(
            *(_entry(s, "section", documents) for s in raw["sections"]),
            *(_entry(s, "schedule", documents) for s in raw["schedules"]),
        ),
    )


def statute_texts() -> list[dict]:
    return [
        _act(json.loads((FULL_TEXT_DIR / name).read_text(encoding="utf-8"))).model_dump(mode="json")
        for name in ACT_FILES
    ]
