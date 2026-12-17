#!/usr/bin/env python3
"""Comprueba los datos antes de publicar y genera el resumen ligero de la página.

1. Valida docs/data/reviews.json: formato de cada reseña, sin duplicados y, sobre
   todo, que el histórico no pierde ni cambia ninguna reseña respecto a la última
   versión publicada (la de git HEAD).
2. Valida docs/data/informes.json: solo campos cifrados, nunca texto en claro.
3. Si todo está bien, escribe docs/data/summary.json (sin textos, salvo las últimas
   negativas de cada local), que es lo que carga la página al abrir.

Si algo falla, termina con error y no escribe nada: el flujo de GitHub no publica
y se queda la última versión buena.

Variables de entorno opcionales:
  DESCARGA   resultado del paso de descarga en GitHub Actions (success/failure).
             Si no es success, no se adelanta la fecha de «comprobado».
  BASE_REF   versión con la que comparar el histórico (por defecto HEAD).
"""
import datetime
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "data"
REVIEWS = DATA / "reviews.json"
INFORMES = DATA / "informes.json"
SUMMARY = DATA / "summary.json"
CONFIG = ROOT / "config.json"
TOPICS = ["sabor", "servicio", "precio", "espera", "ambiente", "porciones"]
LABELS = {"positiva": "p", "neutra": "u", "negativa": "n"}
INFORME_KEYS = {"id", "titulo", "periodo", "generado", "alg", "iter", "salt", "iv", "datos"}
NEG_POR_LOCAL = 6


def git_previous(path):
    ref = os.environ.get("BASE_REF", "HEAD")
    rel = path.relative_to(ROOT).as_posix()
    r = subprocess.run(["git", "show", f"{ref}:{rel}"], cwd=ROOT, capture_output=True)
    if r.returncode != 0:
        return None
    return json.loads(r.stdout.decode("utf-8"))


def validate_reviews(doc, prev, local_ids):
    errors = []
    rs = doc.get("reviews")
    if not isinstance(rs, list):
        return ["reviews.json no tiene la lista «reviews»"]
    today = datetime.datetime.now(datetime.timezone.utc).date()
    seen = set()
    for r in rs:
        rid = r.get("id")
        where = f"reseña {rid!r}"
        if not isinstance(rid, str) or ":" not in rid:
            errors.append(f"{where}: id no válido")
            continue
        if rid in seen:
            errors.append(f"{where}: duplicada")
        seen.add(rid)
        if r.get("local") not in local_ids:
            errors.append(f"{where}: local desconocido {r.get('local')!r}")
        d = str(r.get("date", ""))
        try:
            if not (datetime.date(2005, 1, 1) <= datetime.date.fromisoformat(d) <= today + datetime.timedelta(days=1)):
                raise ValueError
        except ValueError:
            errors.append(f"{where}: fecha no válida {d!r}")
        if r.get("rating") is not None and r.get("rating") not in (1, 2, 3, 4, 5):
            errors.append(f"{where}: estrellas no válidas")
        if not isinstance(r.get("text", ""), str):
            errors.append(f"{where}: texto no válido")
        if "label" in r:
            if r["label"] not in LABELS:
                errors.append(f"{where}: tono no válido")
            if r.get("by") not in ("claude", "estimacion"):
                errors.append(f"{where}: falta quién la clasificó («by»)")
            for t in r.get("topics", []):
                if t.get("t") not in TOPICS or t.get("s") not in (-1, 0, 1):
                    errors.append(f"{where}: tema no válido {t}")
        if len(errors) > 30:
            errors.append("… demasiados errores, se para aquí")
            return errors
    if prev:
        old = {r["id"]: r for r in prev.get("reviews", [])}
        missing = [i for i in old if i not in seen]
        if missing:
            errors.append(f"se perderían {len(missing)} reseñas del histórico (p. ej. {missing[0]})")
        now = {r["id"]: r for r in rs}
        changed = [i for i in old if i in now and any(old[i].get(k) != now[i].get(k) for k in ("local", "date", "text", "rating"))]
        if changed:
            errors.append(f"cambiarían {len(changed)} reseñas ya guardadas (p. ej. {changed[0]})")
    return errors


def validate_informes(doc):
    errors = []
    for inf in doc.get("informes", []):
        extra = set(inf) - INFORME_KEYS
        if extra:
            errors.append(f"informe {inf.get('id')}: campos no permitidos {sorted(extra)} (solo se publican datos cifrados)")
        for k in ("salt", "iv", "datos"):
            if not re.fullmatch(r"[A-Za-z0-9+/=]+", str(inf.get(k, ""))):
                errors.append(f"informe {inf.get('id')}: «{k}» no parece cifrado")
    return errors


def build_summary(doc, prev_summary, download_ok):
    locals_ = doc.get("locals", [])
    idx = {l["id"]: n for n, l in enumerate(locals_)}
    rows = []
    for r in doc["reviews"]:
        if "label" not in r:
            continue
        topics = "".join(f"{TOPICS.index(t['t'])}{'+' if t['s'] > 0 else '-' if t['s'] < 0 else '='}" for t in r.get("topics", []))
        rows.append([idx[r["local"]], r.get("rating") or 0, r["date"], LABELS[r["label"]], topics, 1 if r.get("by") == "claude" else 0])
    neg = []
    for l in locals_:
        ls = [r for r in doc["reviews"] if r["local"] == l["id"] and r.get("label") == "negativa"]
        ls.sort(key=lambda r: (r["date"], r["id"]), reverse=True)
        for r in ls[:NEG_POR_LOCAL]:
            neg.append({k: r.get(k) for k in ("id", "local", "rating", "date", "text", "topics", "by")})
    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    checked = now if download_ok else (prev_summary or {}).get("comprobado") or doc.get("updated")
    return {
        "v": 1,
        "updated": doc.get("updated"),
        "comprobado": checked,
        "total": len(doc["reviews"]),
        "locals": locals_,
        "topics": TOPICS,
        "cols": ["local", "estrellas", "fecha", "tono", "temas", "claude"],
        "rows": rows,
        "negativas": neg,
    }


def main():
    errors = []
    cfg_ids = {l["id"] for l in json.loads(CONFIG.read_text(encoding="utf-8"))["locals"]}
    try:
        doc = json.loads(REVIEWS.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        sys.exit(f"ERROR: no se puede leer reviews.json ({e})")
    local_ids = cfg_ids | {l["id"] for l in doc.get("locals", [])}
    errors += validate_reviews(doc, git_previous(REVIEWS), local_ids)
    if INFORMES.exists():
        try:
            errors += validate_informes(json.loads(INFORMES.read_text(encoding="utf-8")))
        except ValueError as e:
            errors.append(f"informes.json no se puede leer ({e})")
    if errors:
        print("ERROR: los datos no pasan la validación; no se publica nada.")
        for e in errors:
            print("  -", e)
        sys.exit(2)

    prev_summary = None
    if SUMMARY.exists():
        try:
            prev_summary = json.loads(SUMMARY.read_text(encoding="utf-8"))
        except ValueError:
            pass
    summary = build_summary(doc, prev_summary, os.environ.get("DESCARGA", "success") == "success")
    tmp = SUMMARY.with_suffix(".tmp")
    tmp.write_text(json.dumps(summary, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(SUMMARY)
    n_claude = sum(r[5] for r in summary["rows"])
    print(f"Datos válidos: {summary['total']} reseñas ({n_claude} por Claude). "
          f"summary.json: {SUMMARY.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
