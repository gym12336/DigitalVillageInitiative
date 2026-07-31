# AI village cover watermark layer design

## Goal

Show exactly one AI-origin label for generated village covers. The label remains a frontend overlay so it stays readable and consistent at every responsive size; generated image pixels must not contain a second fixed watermark.

## Scope

- Restore the 170 batch-generated covers from their original ImageGen outputs.
- Restore the six legacy AI covers from their pre-watermark Git versions.
- Keep `AiCoverBadge.vue` and the existing `coverSource === 'ai'` display logic unchanged.
- Stop all cover import and progress scripts from embedding or recording a pixel watermark.
- Record the restoration mapping and confidence for repeatable auditing.

## Data and UI contract

- `coverSource: "ai"` is the source-of-truth for whether the overlay is shown.
- `AiCoverBadge` is the only visible AI label.
- `watermarkPolicy.embeddedInPixels` is `false`; `placement` is `ui-overlay`.
- Existing non-AI photos are untouched.

## Safety and verification

Original generated pixels are re-cropped with the same import geometry and exported as 1536 x 1024 WebP. Matching ignores the old lower-right badge area, requires a low visual error and a clear lead over the second candidate, and stops before writing if any cover is ambiguous.
