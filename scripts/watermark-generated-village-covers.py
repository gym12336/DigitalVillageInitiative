import json
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

from village_cover_watermark import add_ai_watermark


ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "docs" / "village-cover-production-manifest.json"
LEGACY_AI_IDS = ("chenjiapu", "zhagana", "hemu", "yinxing", "dazhai", "longtan")


def watermark(path: Path) -> None:
    with Image.open(path) as image:
        output = add_ai_watermark(image.convert("RGB"))
        output.save(path, "WEBP", quality=84, method=6)


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    changed = []
    missing = []

    for village in manifest["villages"]:
        if village.get("status") != "completed" or village.get("watermarkEmbeddedAt"):
            continue
        path = ROOT / "public" / village["output"].lstrip("/")
        if not path.is_file():
            missing.append(village["id"])
            continue
        watermark(path)
        village["watermarkEmbeddedAt"] = datetime.now(timezone.utc).isoformat()
        changed.append(village["id"])

    legacy = manifest.setdefault("legacyAiCovers", [])
    legacy_by_id = {item["id"]: item for item in legacy}
    for village_id in LEGACY_AI_IDS:
        record = legacy_by_id.setdefault(village_id, {"id": village_id})
        if record.get("watermarkEmbeddedAt"):
            continue
        path = ROOT / "public" / "images" / "villages" / f"{village_id}_cover.webp"
        if not path.is_file():
            missing.append(village_id)
            continue
        watermark(path)
        record["watermarkEmbeddedAt"] = datetime.now(timezone.utc).isoformat()
        changed.append(village_id)
    manifest["legacyAiCovers"] = list(legacy_by_id.values())
    manifest["watermarkPolicy"] = {
        "text": "AI 生成",
        "placement": "bottom-right",
        "embeddedInPixels": True,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"watermarked": len(changed), "ids": changed, "missing": missing}, ensure_ascii=False))


if __name__ == "__main__":
    main()
