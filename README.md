# Barcode

An Android app that scores packaged food out of 100, with the reasons. Scan a barcode and it looks
the product up in Open Food Facts; if the product isn't there, photograph the label and the phone
reads it (Google ML Kit, offline, English, Hindi and Marathi). How the score works: [SCORING.md](SCORING.md).

- Score out of 100 with a verdict, the reasons that moved it most, and what would raise it
- FSSAI's proposed front-of-pack warnings, and a check of the pack's claims against FSSAI rules
- Every additive with its risk level and why; every ingredient with its estimated share
- Profiles (goals, allergies, diet) for you and your family, as flags that never change the score
- Compare two or three products; shop mode ranks everything you scan on a trip
- Healthier options from the same category, from Open Food Facts
- Share the score as a picture, or hand the product to the Claude app
- Long-press the app icon for "Scan" and "Label photo"

## Mirage (experiment)

Settings has an experiment: Cactus Compute's Mirage, a 22 MB on-device vision model, can read label
photos too, side by side with ML Kit ("Compare both"). The engine (Cactus 4.2.2 for Android arm64)
is built into the app; the model is downloaded only if you tap "Download Mirage" and can be removed.
It reads Latin-script text only.

## Install

Each push builds a new release. On your phone, open the latest release on this repository's
Releases page, download **Barcode.apk** and open it. A new build installs over the old one.

## How it's built

- `app/src/main/assets/www`: the screens (HTML, CSS, JavaScript) and the scoring engine
  (`js/engine`), which is plain JavaScript and also runs in Node for tests.
- `app/src/main/java/com/shreyas/barcode`: the Android side: WebView host, barcode scanner
  (Google code scanner), label photos and ML Kit text reading, Open Food Facts requests, Mirage.
- `app/src/main/cpp`: the small bridge from Kotlin to the Cactus engine.
- `ci/`: fetching the Cactus engine, the emulator check, the real-product report.

Tests: `npm test` (engine), `python3 tests/web/run_ui.py` (every screen in Chrome with a pretend
phone). CI also scores real products sold in India from Open Food Facts and checks the engine's
Nutri-Score and NOVA against theirs, and runs the app on an Android emulator.

## Credits

Product data: Open Food Facts contributors (Open Database License). Additive names: Open Food
Facts taxonomy. Nutri-Score 2023; NOVA (University of São Paulo); EFSA, IARC, FSSAI and ICMR-NIN
for limits and risk levels. Google ML Kit. Mirage and the Cactus engine by Cactus Compute (Apache 2.0).
Fonts: Inter and Space Grotesk (SIL Open Font License).

Not medical advice.
