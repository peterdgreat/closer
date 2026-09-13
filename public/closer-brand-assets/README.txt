CLOSER — BRAND ASSET PACKAGE
=============================

/app-icon/ios/          Full-bleed square PNGs (no transparency, no rounded corners —
                         iOS applies its own mask). Drop straight into Xcode's
                         AppIcon.appiconset at the matching size.

/app-icon/android/
  /legacy/               Square PNGs for older Android launcher icons + Play Store (512).
  /adaptive/             Adaptive icon layers for Android 8+:
                           ic_launcher_foreground.png (mark, transparent, safe-zone padded)
                           ic_launcher_background.png (solid terracotta plate)
                         Reference both in an <adaptive-icon> XML in your project.

/favicon/                favicon.ico (16/32/48 combined), individual favicon-*.png,
                         and pwa-*.png / pwa-maskable-*.png for manifest.json
                         (use the "maskable" ones for the `purpose: "maskable"` entry).

/logo/symbol/            Symbol alone, transparent background, SVG + 2048px PNG,
                         in terracotta and cream.

/logo/lockup/            Horizontal symbol + "Closer" wordmark, transparent and
                         on-brand-background versions, for headers/splash/marketing.
                         NOTE: wordmark here is set in Liberation Serif as a stand-in.
                         For production, set it in Fraunces (Google Fonts) to match
                         the brand spec — swap the font-family in your own pipeline.

/logo/monochrome/        Pure black and pure white versions, SVG + PNG, for contexts
                         that can only print one color.

/social/                 800x800 avatar with safe padding for platforms that crop
                         profile photos into a circle (Twitter/X, LinkedIn, etc).

/colors/                 palette.json, palette.css (CSS variables), and a visual
                         swatch sheet (palette-swatches.png).

USAGE NOTES
-----------
- Minimum clear space around the symbol: half the symbol's own height, on all sides.
- Do not recolor the mark outside the palette; do not add drop shadows, outlines,
  or a rounded-square backing plate behind it except in the provided icon files.
- On dark backgrounds, always use the cream version of the mark — never terracotta
  on espresso (contrast drops too low at small sizes).
- The two terminal dots must remain visibly separate from the arc's stroke weight;
  don't shrink the symbol below ~24px without the padded favicon/icon versions.
