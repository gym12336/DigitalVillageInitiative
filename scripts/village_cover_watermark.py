from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


WATERMARK_TEXT = "AI 生成"
FONT_CANDIDATES = (
    Path("C:/Windows/Fonts/msyhbd.ttc"),
    Path("C:/Windows/Fonts/msyh.ttc"),
    Path("C:/Windows/Fonts/simhei.ttf"),
)


def _load_font(size: int) -> ImageFont.FreeTypeFont:
    for candidate in FONT_CANDIDATES:
        if candidate.is_file():
            return ImageFont.truetype(str(candidate), size=size)
    raise RuntimeError("未找到可显示中文的微软雅黑或黑体字体")


def add_ai_watermark(image: Image.Image) -> Image.Image:
    """在右下角添加克制、清晰且不可由 CSS 隐藏的 AI 来源标识。"""
    base = image.convert("RGBA")
    width, height = base.size
    font_size = max(22, round(width * 0.0208))
    font = _load_font(font_size)
    draw = ImageDraw.Draw(base)
    bbox = draw.textbbox((0, 0), WATERMARK_TEXT, font=font)
    text_width = bbox[2] - bbox[0]
    text_height = bbox[3] - bbox[1]
    pad_x = max(14, round(width * 0.0117))
    pad_y = max(9, round(height * 0.0107))
    margin = max(20, round(width * 0.0182))
    badge_width = text_width + pad_x * 2
    badge_height = text_height + pad_y * 2
    left = width - margin - badge_width
    top = height - margin - badge_height

    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    overlay_draw = ImageDraw.Draw(overlay)
    overlay_draw.rounded_rectangle(
        (left, top, left + badge_width, top + badge_height),
        radius=max(8, badge_height // 4),
        fill=(26, 31, 27, 190),
        outline=(255, 255, 255, 80),
        width=max(1, round(width / 768)),
    )
    overlay_draw.text(
        (left + pad_x, top + pad_y - bbox[1]),
        WATERMARK_TEXT,
        font=font,
        fill=(255, 255, 255, 238),
    )
    return Image.alpha_composite(base, overlay).convert("RGB")
