from pathlib import Path
import sys

from PIL import Image, ImageOps

from village_cover_watermark import add_ai_watermark


def main() -> None:
    if len(sys.argv) not in (4, 5):
        raise SystemExit(
            "用法：python scripts/import-generated-village-cover.py <村庄id> <源图片> <项目根目录> [--replace]"
        )

    village_id = sys.argv[1]
    source = Path(sys.argv[2]).resolve()
    root = Path(sys.argv[3]).resolve()
    target = root / "public" / "images" / "villages" / f"{village_id}_cover.webp"

    if not source.is_file():
        raise SystemExit(f"源图片不存在：{source}")
    replace = len(sys.argv) == 5 and sys.argv[4] == "--replace"
    if target.exists() and not replace:
        print(f"SKIP {target}: 已存在")
        return

    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        image = ImageOps.fit(image, (1536, 1024), method=Image.Resampling.LANCZOS)
        image = add_ai_watermark(image)
        image.save(target, "WEBP", quality=84, method=6)

    print(f"CREATED {target} {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
