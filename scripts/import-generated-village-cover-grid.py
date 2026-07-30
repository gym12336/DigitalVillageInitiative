from pathlib import Path
import sys

from PIL import Image, ImageOps

from village_cover_watermark import add_ai_watermark


def main() -> None:
    if len(sys.argv) != 7:
        raise SystemExit(
            "用法：python scripts/import-generated-village-cover-grid.py <源图> <项目根目录> <左上id> <右上id> <左下id> <右下id>"
        )
    source = Path(sys.argv[1]).resolve()
    root = Path(sys.argv[2]).resolve()
    village_ids = sys.argv[3:7]
    if not source.is_file():
        raise SystemExit(f"源图片不存在：{source}")

    with Image.open(source) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        width, height = image.size
        boxes = (
            (0, 0, width // 2, height // 2),
            (width // 2, 0, width, height // 2),
            (0, height // 2, width // 2, height),
            (width // 2, height // 2, width, height),
        )
        for village_id, box in zip(village_ids, boxes):
            target = root / "public" / "images" / "villages" / f"{village_id}_cover.webp"
            if target.exists():
                print(f"SKIP {target}: 已存在")
                continue
            panel = image.crop(box)
            panel = ImageOps.fit(panel, (1536, 1024), method=Image.Resampling.LANCZOS)
            panel = add_ai_watermark(panel)
            target.parent.mkdir(parents=True, exist_ok=True)
            panel.save(target, "WEBP", quality=84, method=6)
            print(f"CREATED {target} {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
