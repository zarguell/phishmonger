# PhishMonger training library

One JSON file per phish. Drop a new file here, and the app bundles it on the
next build or dev reload — the loader is `import.meta.glob('../data/library/*.json')`
in `src/utils/library.ts`.

The phish content in this directory is licensed MIT, same as the rest of the
repository. By contributing a file you agree to release it under the MIT
license (see `LICENSE` at the repository root).

## File schema

```json
{
  "id": "lib-short-slug",
  "metadata": {
    "title": "Display title",
    "author": "PhishMonger Library",
    "createdAt": "2026-12-14T00:00:00.000Z",
    "fontFamily": "sans"
  },
  "htmlSource": "<div>...<span data-lure-id=\"lure-1\" class=\"lure-mark\">text</span>...</div>",
  "annotations": {
    "lure-1": {
      "lureId": "lure-1",
      "techniqueId": "T1566.002",
      "persuasionPrincipleId": "CIAL-02",
      "title": "Short lure name",
      "explanation": "Why this is suspicious and what to do instead.",
      "createdAt": "2026-12-14T00:00:00.000Z",
      "annotationNumber": 1
    }
  },
  "scoring": { "visualCues": 2, "languageCues": 1, "premiseAlignment": 4 },
  "inputMode": "richtext",
  "tags": ["credentials", "urgency"],
  "license": "MIT"
}
```

## Rules

- `id` must be unique and start with `lib-`. It becomes the phish id in campaigns.
- Every `data-lure-id` in `htmlSource` should have a matching key in `annotations`.
- `techniqueId` must exist in `src/data/techniques.json`.
  `persuasionPrincipleId` must exist in `src/data/persuasion.json`.
- `scoring` is the NIST Phish Scale (see `src/utils/scoring.ts`):
  visualCues + languageCues 1–8 low cues, 9–14 medium, 15+ high;
  premiseAlignment 1–5.
- `tags` feed the campaign planner's variety scoring. Use 2–4 lowercase tags.
- Keep emails realistic but harmless: no real domains, no live malware links,
  no real personal data. Use placeholders in links.
- `fontFamily` picks the email font: `serif`, `sans`, `georgia`, `times`,
  `verdana`, or `mono`.
