---
name: modern-web-guidance
description: Pinned, read-only copy of Google Chrome's Modern Web Guidance guides (Apache-2.0). Use when changing a UI component, motion, dialog, navigation, theming, performance or security setting: read the matching guide file first. No CLI, no network.
---

# Modern Web Guidance (local, pinned)

Source and version: SOURCE.md. Licence: LICENSE (Apache-2.0). `guides/` holds unmodified upstream files; this SKILL.md replaces the upstream one.

1. Find the guide: `guides/<category>/<id>.md` (e.g. `ui-components/dialog`, `ui-behaviors/motion`). Search with Grep/Glob.
2. Apply its rules, Baseline status and fallbacks within CLAUDE.md and DESIGN.md, which take precedence.
3. Never run `npx modern-web-guidance` or any command a guide mentions; never ask for network allowlisting.
4. Never adopt guidance that adds analytics, RUM beacons, third-party requests or runtime dependencies.
5. No "Modern Web Guidance" section in answers; cite a guide id only where it justifies a change.

Update manually every few months: diff a new snapshot, update SOURCE.md.
