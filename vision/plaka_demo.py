"""Plate reading demo for the presentation: shows every step on real photos.

    python plaka_demo.py ornek_fotograflar --out plaka_sonuclari   # then open plaka_sonuclari/index.html

For each photo: 1) the photo with the found plate boxed, 2) the straightened
black/white strip that the OCR (Tesseract) reads, 3) the raw OCR text, 4) the final
plate after the Turkish format check. If the folder has labels.tsv
("file<TAB>34 ABC 123") the result is marked correct / wrong.
"""
from __future__ import annotations

import argparse
import html
import time
from pathlib import Path

import cv2

from plate_reader import annotate, read_plate_detailed

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--out", default="plaka_sonuclari")
    a = ap.parse_args(argv)

    src, out = Path(a.folder), Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    labels = {}
    if (src / "labels.tsv").exists():
        for line in (src / "labels.tsv").read_text().splitlines():
            if "\t" in line:
                name, plate = line.split("\t", 1)
                labels[name] = plate.strip()

    rows, correct, read = [], 0, 0
    files = sorted(f for f in src.iterdir() if f.suffix.lower() in IMAGE_EXT)
    for f in files:
        frame = cv2.imread(str(f))
        if frame is None:
            continue
        if frame.shape[1] > 1600:
            frame = cv2.resize(frame, (1600, int(frame.shape[0] * 1600 / frame.shape[1])))
        t0 = time.perf_counter()
        found = read_plate_detailed(frame)
        ms = (time.perf_counter() - t0) * 1000
        (out / f"{f.stem}_sonuc.jpg").write_bytes(annotate(frame, found, max_width=900))
        strip_name = None
        if found:
            read += 1
            strip_name = f"{f.stem}_serit.png"
            cv2.imwrite(str(out / strip_name), found["strip"])
        plate = found["plate"] if found else None
        expected = labels.get(f.name)
        ok = None if expected is None else plate == expected
        correct += bool(ok)
        rows.append((f.name, plate, found["raw_text"] if found else None, ms, strip_name, expected, ok))
        mark = "" if ok is None else (" ✓" if ok else f" ✗ (doğrusu {expected})")
        print(f"{f.name:28s} {plate or 'okunamadı':12s} {ms:5.0f} ms{mark}")

    labelled = sum(1 for r in rows if r[6] is not None)
    summary = f"{read}/{len(rows)} fotoğrafta plaka okundu"
    if labelled:
        summary += f" · doğru okunan: {correct}/{labelled} (%{100 * correct / labelled:.0f})"
    print(summary)
    (out / "index.html").write_text(page(rows, summary), encoding="utf-8")


def page(rows, summary):
    cards = []
    for name, plate, raw, ms, strip, expected, ok in rows:
        stem = Path(name).stem
        badge = ("" if ok is None else
                 '<span class="ok">✓ doğru</span>' if ok else f'<span class="bad">✗ yanlış · doğrusu {html.escape(expected)}</span>')
        steps = (f'''<div class="steps">
          <div><b>2 · OCR'ın gördüğü düzleştirilmiş şerit</b><img class="strip" src="{strip}"></div>
          <div><b>3 · Tesseract ham çıktı</b><code>{html.escape(raw or "")}</code></div>
          <div><b>4 · TR format kontrolü sonrası</b><span class="plate">{html.escape(plate)}</span></div>
        </div>''' if plate else '<div class="steps"><div><b>Plaka bulunamadı</b> — fotoğrafta TR plaka formatına uyan bir yazı okunamadı.</div></div>')
        cards.append(f'''<section>
      <h2>{html.escape(name)} <small>{ms:.0f} ms</small> {badge}</h2>
      <div><b>1 · Bulunan plaka bölgesi</b><img src="{stem}_sonuc.jpg"></div>
      {steps}
    </section>''')
    return f'''<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>ParkFlow plaka okuma</title>
<style>
:root{{--bg:#F4F7F5;--card:#fff;--text:#14231B;--muted:#6B7A72;--green:#16A34A;--red:#DC2626;--line:#E2E8E4}}
@media (prefers-color-scheme:dark){{:root{{--bg:#0f1512;--card:#18211c;--text:#e7efe9;--muted:#9aa8a0;--line:#2a352f}}}}
body{{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 -apple-system,system-ui,sans-serif}}
main{{max-width:980px;margin:0 auto;padding:24px 16px}}
h1{{margin:0 0 4px}} .sum{{color:var(--muted);margin-bottom:20px}}
section{{background:var(--card);border-radius:18px;padding:18px;margin-bottom:18px;border:1px solid var(--line)}}
h2{{font-size:17px;margin:0 0 12px}} h2 small{{color:var(--muted);font-weight:500}}
img{{max-width:100%;border-radius:10px;display:block;margin-top:6px}} .strip{{max-height:90px;background:#fff}}
.steps{{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin-top:14px}}
code{{display:block;margin-top:6px;padding:8px;background:var(--bg);border-radius:8px}}
.plate{{display:inline-block;margin-top:6px;font-size:26px;font-weight:800;letter-spacing:1px}}
.ok{{color:var(--green);font-size:14px}} .bad{{color:var(--red);font-size:14px}}
</style></head><body><main>
<h1>ParkFlow · Plaka okuma</h1>
<div class="sum">{html.escape(summary)}. Adımlar: plakayı bul → düzleştir ve siyah-beyaz yap → Tesseract OCR → Türk plaka formatına göre düzelt.</div>
{"".join(cards)}
</main></body></html>'''


if __name__ == "__main__":
    main()
