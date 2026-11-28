# Source

- Upstream: https://github.com/GoogleChrome/modern-web-guidance (Apache-2.0, see `LICENSE`; upstream ships no NOTICE file).
- Commit: `2b4aa13a72dd47cd135b06ce5abfccd92e19b24f` (2026-11-23). Read from the snapshot tarball's pax header and confirmed with the GitHub API as the upstream HEAD on the copy date.
- Snapshot version string (upstream SKILL.md): `2026_11_16-268fb9ea`.
- Copied on: 2026-11-27.
- Categories copied from `skills/modern-web-guidance/guides/` (167 files): accessibility, css, performance, privacy, security, ui-atoms, ui-behaviors, ui-components, user-experience, visual-design.
- Not copied: built-in-ai, forms, html, js, pwa, wasm, webmcp; the upstream SKILL.md, plugin manifests and `package.json`.
- Guides are unmodified. `SKILL.md` is ours and replaces the upstream one (no CLI, no network).
- Not managed by the `skills` CLI on purpose: reinstalling from upstream would put the upstream SKILL.md over ours.

## Updating

1. Download a new snapshot of the upstream repository.
2. Diff `skills/modern-web-guidance/guides/<category>/` against `guides/<category>/` for the categories above and copy the changed files unmodified.
3. Update the commit, date and version string in this file.
