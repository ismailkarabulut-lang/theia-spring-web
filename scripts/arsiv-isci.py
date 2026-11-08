#!/usr/bin/env python3
"""Arşiv işçisi — 107 oturuma yerel modelle Türkçe başlık üretir.

Neden yerel: 107 oturum × 1 çağrı buluta gitseydi para+yük; burada CPU'da, bedava.
Yazdığı yer: data/oturum-basliklari.json (state.db'ye DOKUNMAZ).
"""
from __future__ import annotations
import json, os, sqlite3, sys, time, urllib.request, pathlib

DB = "/home/ismail/.hermes/state.db"
UC = "http://127.0.0.1:8791/api/yerel"
OUT = pathlib.Path("/home/ismail/projeler/theia-spring-web/data/oturum-basliklari.json")


def oturumlar(limit: int | None = None):
    c = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    c.row_factory = sqlite3.Row
    rows = c.execute("""
        SELECT s.id, s.started_at AS created_at, s.title,
               (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS adet,
               (SELECT content FROM messages m WHERE m.session_id = s.id AND m.role='user'
                ORDER BY m.timestamp ASC LIMIT 1) AS ilk,
               (SELECT content FROM messages m WHERE m.session_id = s.id AND m.role='user'
                ORDER BY m.timestamp DESC LIMIT 1) AS son
        FROM sessions s ORDER BY s.started_at DESC
    """).fetchall()
    c.close()
    out = [dict(r) for r in rows
           if (r["adet"] or 0) > 1 and not (r["title"] or "").strip()]
    return out[:limit] if limit else out


def yerel(sistem: str, mesaj: str, max_token: int = 40) -> dict:
    govde = json.dumps({"sistem": sistem, "mesaj": mesaj, "maxToken": max_token}).encode()
    istek = urllib.request.Request(UC, data=govde, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(istek, timeout=300) as r:
        return json.load(r)


def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else None
    mevcut = {}
    if OUT.exists():
        mevcut = json.loads(OUT.read_text(encoding="utf-8"))
    oturumlar_ = oturumlar(limit)
    print(f"başlıksız oturum: {len(oturumlar_)} (bu dosyada zaten işlenmiş: {len(mevcut)})")

    for i, o in enumerate(oturumlar_, 1):
        if o["id"] in mevcut:
            continue
        ilk = (o["ilk"] or "").replace("\n", " ")[:600]
        son = (o["son"] or "").replace("\n", " ")[:300]
        soru = f"Konuşmanın ilk mesajı: {ilk}\nSon mesaj: {son}\n\nBu konuşmaya 3-5 kelimelik başlık ver. Sadece başlığı yaz."
        try:
            c = yerel("Kısa başlık üreticisisin. Yalnızca başlığı yaz, açıklama yapma.", soru, 40)
            baslik = (c.get("cevap") or "").strip().strip('"').split("\n")[0][:80]
            mevcut[o["id"]] = {"baslik": baslik, "mesaj": o["adet"], "tarih": str(o["created_at"])[:19]}
            print(f"{i:>3}. {baslik[:60]:<60} ({c.get('tokS')} tok/s · {c.get('sureMs')} ms)")
        except Exception as e:
            print(f"{i:>3}. HATA: {e}")
        if i % 5 == 0:
            OUT.parent.mkdir(parents=True, exist_ok=True)
            OUT.write_text(json.dumps(mevcut, ensure_ascii=False, indent=1), encoding="utf-8")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(mevcut, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"bitti · {len(mevcut)} başlık → {OUT}")


if __name__ == "__main__":
    main()
