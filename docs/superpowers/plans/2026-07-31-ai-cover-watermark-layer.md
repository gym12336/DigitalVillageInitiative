# AI village cover watermark layer implementation plan

1. Add a repeatable restoration script that maps existing batch covers to original ImageGen outputs and records confidence.
2. Restore 170 batch-generated covers and six legacy AI covers without the embedded badge.
3. Remove pixel-watermark behavior from all future image import and manifest synchronization scripts.
4. Update the production manifest to declare the frontend overlay as the sole watermark mechanism.
5. Verify image dimensions, restoration confidence, component behavior, targeted tests, build, and representative visual samples.
