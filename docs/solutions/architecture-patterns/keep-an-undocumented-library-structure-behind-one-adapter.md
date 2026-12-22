---
title: Keep an undocumented library structure behind one adapter and a contract test
date: 2026-12-22
category: architecture-patterns
module: apps/web
problem_type: architecture_pattern
component: tooling
severity: medium
applies_when:
  - "A feature needs data a library computes but does not expose through its public types"
  - "Updating @react-pdf/renderer, or any package it resolves by range"
  - "Placing or measuring text in a PDF made with @react-pdf/renderer"
tags:
  - react-pdf
  - pdf
  - internal-api
  - adapter
  - contract-test
  - version-pinning
  - text-layout
related_components:
  - testing_framework
---

# Keep an undocumented library structure behind one adapter and a contract test

## Context

The venue print editor shows a generated PDF on a canvas, and clicking a text on it opens that
text's field. That needs the position of every text on the page. `@react-pdf/renderer` computes
them, and its `onRender` callback receives them in `_INTERNAL__LAYOUT__DATA_`, but no public
type or document describes that value.

## Guidance

**Read it in one place.** `apps/web/src/lib/print/layout-positions.ts` takes `unknown` and
returns `{ field, x, y, width, height }` in points. Nodes are found by the `id` prop, and since
each box is relative to its parent, offsets add up on the way down. Nothing else knows the shape.

**Fail to less, not to nothing.** An unfamiliar shape yields an empty list. Click-to-edit
disappears; the preview and the download still work.

**Pin the version, and test what the pin does not cover.** The renderer is pinned exactly, but it
depends on its own layout package by range, so only the lockfile holds that one.
`apps/web/src/lib/print/pdf-engine.contract.test.ts` renders each template with the real library
and checks the page count, the page size, a position for every text, and that the text can be read
back out of the file. It is the one test in the web app that renders anything.

To update the renderer:

1. Change the exact version, install, and run the web tests.
2. Build, open the editor and click a few texts at both preview sizes. The tests use the Node
   build of the library, and the app uses the browser build.

If the contract test fails on positions, the adapter is the only file to change.

## Behaviour of the renderer worth knowing

Found by experiment with 4.9.2:

- **A line in a box sized to it can vanish.** If the box is a rounding error too narrow, the
  renderer breaks the line, and the text is missing from the page without a warning. Print each
  line in a box far wider than it, aligned to where it belongs.
- **Font fallback works per character**, taking the first family in the `fontFamily` list that has
  the glyph, so each subset file can be its own family. The whole list is loaded for any text.
- **Font sources must be absolute URLs in a browser.** Anything else is opened as a local file.
- **A line's ascent sits at its top edge**, without the half-leading CSS puts above it. Matching a
  browser layout means shifting each line.
- **A page with `wrap={false}` is as tall as its content**, whatever its `size` says. A root view
  of the page's height is what makes it A4.
- **A failed image is only logged**, and the page prints without it. Images here are inlined into
  the module that needs them, so they cannot fail on their own.
- **SVG blend modes are ignored.** Work out the blended colours and write them as gradient stops.

## When to apply

When the data is worth having but the feature survives without it. If the feature cannot work
without the undocumented value, pinning only postpones the problem: compute the value yourself.
