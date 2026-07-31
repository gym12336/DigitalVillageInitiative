"""Restore batch-generated village covers from their original ImageGen outputs."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageOps, ImageStat


OUTPUT_SIZE = (1536, 1024)
FINGERPRINT_SIZE = (96, 64)


def variants(image: Image.Image):
    width, height = image.size
    yield "full", image
    yield "pair_top", image.crop((width // 4, 0, width * 3 // 4, height // 2))
    yield "pair_bottom", image.crop((width // 4, height // 2, width * 3 // 4, height))
    yield "grid_tl", image.crop((0, 0, width // 2, height // 2))
    yield "grid_tr", image.crop((width // 2, 0, width, height // 2))
    yield "grid_bl", image.crop((0, height // 2, width // 2, height))
    yield "grid_br", image.crop((width // 2, height // 2, width, height))


def fitted(image: Image.Image, size=OUTPUT_SIZE) -> Image.Image:
    return ImageOps.fit(image, size, method=Image.Resampling.LANCZOS).convert("RGB")


def fingerprint(image: Image.Image) -> Image.Image:
    return fitted(image, FINGERPRINT_SIZE)


def match_error(left: Image.Image, right: Image.Image) -> float:
    # Compare the full top plus the lower-left area, excluding the old badge.
    regions = ((0, 0, 96, 44), (0, 44, 58, 64))
    total = 0.0
    pixels = 0
    for box in regions:
        difference = ImageChops.difference(left.crop(box), right.crop(box))
        width, height = difference.size
        count = width * height
        total += sum(ImageStat.Stat(difference).mean) / 3 * count
        pixels += count
    return total / pixels


def load_candidates(source_dir: Path):
    metadata = []
    fingerprints = []
    for source in sorted(source_dir.glob("*")):
        if not source.is_file():
            continue
        try:
            with Image.open(source) as opened:
                image = ImageOps.exif_transpose(opened).convert("RGB")
                for mode, panel in variants(image):
                    metadata.append((source, mode))
                    fingerprints.append(fingerprint(panel))
        except OSError:
            continue
    if not fingerprints:
        raise SystemExit(f"No readable source images found in {source_dir}")
    return metadata, fingerprints


def restore_candidate(source: Path, mode: str) -> Image.Image:
    with Image.open(source) as opened:
        image = ImageOps.exif_transpose(opened).convert("RGB")
        panels = dict(variants(image))
        return fitted(panels[mode])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("source_dir", type=Path)
    parser.add_argument("project_root", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    root = args.project_root.resolve()
    manifest_path = root / "docs" / "village-cover-production-manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    candidates, candidate_fingerprints = load_candidates(args.source_dir.resolve())

    matches = []
    for village in manifest["villages"]:
        target = root / "public" / village["output"].lstrip("/")
        with Image.open(target) as opened:
            target_fingerprint = fingerprint(opened.convert("RGB"))
        errors = [match_error(candidate, target_fingerprint) for candidate in candidate_fingerprints]
        best_index, second_index = sorted(range(len(errors)), key=errors.__getitem__)[:2]
        best_error = errors[best_index]
        confidence_gap = errors[second_index] - best_error
        source, mode = candidates[best_index]
        matches.append({
            "id": village["id"],
            "output": village["output"],
            "source": source.name,
            "cropMode": mode,
            "matchMae": round(best_error, 4),
            "confidenceGap": round(confidence_gap, 4),
        })

    ambiguous = [item for item in matches if item["matchMae"] > 3 or item["confidenceGap"] < 5]
    if ambiguous:
        raise SystemExit("Ambiguous matches; no files written:\n" + json.dumps(ambiguous, indent=2))

    if not args.dry_run:
        for item in matches:
            target = root / "public" / item["output"].lstrip("/")
            restored = restore_candidate(args.source_dir / item["source"], item["cropMode"])
            restored.save(target, "WEBP", quality=84, method=6)

        for village in manifest["villages"]:
            village.pop("watermarkEmbeddedAt", None)
        manifest["legacyAiCovers"] = [
            {key: value for key, value in cover.items() if key != "watermarkEmbeddedAt"}
            for cover in manifest.get("legacyAiCovers", [])
        ]
        manifest["watermarkPolicy"] = {
            "text": "AI 生成",
            "placement": "ui-overlay",
            "embeddedInPixels": False,
            "component": "AiCoverBadge",
        }
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        report_path = root / "docs" / "village-cover-unwatermark-report.json"
        report = {
            "restored": len(matches),
            "failed": 0,
            "method": "original ImageGen source reconstruction",
            "matches": matches,
        }
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "matched": len(matches),
        "maxMatchMae": max(item["matchMae"] for item in matches),
        "minConfidenceGap": min(item["confidenceGap"] for item in matches),
        "dryRun": args.dry_run,
    }, indent=2))


if __name__ == "__main__":
    main()
