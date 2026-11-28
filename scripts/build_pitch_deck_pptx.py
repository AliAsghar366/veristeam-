"""Packs the rendered pitch-deck slides into a PowerPoint file.

    cd frontend && node scripts/pitch-deck.mjs        # renders documentation/pitch-deck/.build/*.png
    python scripts/build_pitch_deck_pptx.py           # -> documentation/pitch-deck/VeriStream_Pitch_Deck.pptx

Each slide is one full-slide picture of the rendered design (so it looks identical to the PDF), with the slide's
heading as its title for outline view and screen readers, and its speaker notes in the notes pane. The text on a slide
is therefore not editable in PowerPoint: edit documentation/pitch-deck/slides/*.html and rebuild.
Needs `pip install python-pptx` (not a runtime dependency of the app).
"""
from __future__ import annotations

import io
import json
from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.util import Emu, Inches

DECK = Path(__file__).resolve().parents[1] / "documentation" / "pitch-deck"
BUILD = DECK / ".build"
OUT = DECK / "VeriStream_Pitch_Deck.pptx"


def main() -> None:
    meta = json.loads((BUILD / "slides.json").read_text(encoding="utf-8"))
    deck = json.loads((DECK / "deck.json").read_text(encoding="utf-8"))
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    prs.core_properties.title = deck["title"]
    prs.core_properties.author = "Guardians of the Gits (Asghar, Fatima)"
    prs.core_properties.subject = "VeriStream: escrow, payment streams and verified settlement for AI agents"
    title_only = prs.slide_layouts[5]

    for m in meta:
        slide = prs.slides.add_slide(title_only)
        # the heading lives in the picture; this title is for the outline and assistive technology, parked above the canvas
        slide.shapes.title.text = m["title"]
        slide.shapes.title.top, slide.shapes.title.height = Emu(-Inches(1.2)), Inches(1)
        png = BUILD / f"{m['n']:02d}-{m['id']}.png"
        jpg = io.BytesIO()  # JPEG keeps the file small; the PDF holds the lossless version
        Image.open(png).convert("RGB").save(jpg, "JPEG", quality=92, optimize=True)
        jpg.seek(0)
        pic = slide.shapes.add_picture(jpg, 0, 0, width=prs.slide_width, height=prs.slide_height)
        nv = pic._element.nvPicPr.cNvPr
        nv.set("name", f"Slide {m['n']}: {m['title']}")
        nv.set("descr", f"{m['title']}. {m['notes']}"[:1800])
        slide.notes_slide.notes_text_frame.text = m["notes"]

    prs.save(OUT)
    print(f"{len(meta)} slides -> {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
