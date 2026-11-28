# Resolver evaluation

This checks one thing: given the words the pen director names, does the resolver put the mark on those words?
It needs no model, no network and no key.

## What is here

- `decks.mjs`: three invented documents written as HTML. A slide deck (6 slides), a report with wrapped
  paragraphs (3 pages) and a dense weekly table (2 pages). `tools/make-eval-decks.mjs` prints them to PDF with Chrome,
  plus an image-only copy of the slides with no text layer.
- `answer-boxes.json`: where each marked span landed, in PDF points, read from Chrome's layout when the PDF was
  printed. The answer key comes from the browser, not from our resolver.
- `targets.json`: 120 targets: 110 on the three documents with a text layer (97 with an answer, 13 without) and 10
  on the image-only copy. Each has the words as the director would send them, the page on screen at the time,
  the answer (one or more spans, or `null` when the words are not in the document) and a kind.

The targets and these rules were committed before the resolver was run on any of these documents.
One person (the author) wrote both the documents and the targets, which is a limit: the set reflects what we
expected the director to say, not a log of what it said.

## How a result is scored

For a target that has an answer, the resolver's result is one of:

| Result | Rule |
| --- | --- |
| On the words | Right page, and the box overlaps the answer with IoU of 0.5 or more |
| Too big | Right page, covers at least 80% of the answer, but IoU below 0.5 (the words are inside the mark, with extra) |
| Wrong place | A box anywhere else: wrong page, or it misses the answer |
| Refused | An error instead of a box |

For a target with no answer, refusing is correct and any box is a false mark.

"Wrong place" is the costly error: the student sees ink on the wrong thing. "Refused" is cheaper: the director
gets an error naming the phrase and draws nothing.

## What we expected before running

Written down before the first run, so the results can be read against it:

- Words that run onto the next line will fail. The text map keeps each printed line as its own block.
- A short number that appears more than once on a page ("5", "14.5") will often land on the first one.
- Straight quotes where the page has curly ones will match only loosely, so the whole line gets marked.
- The image-only PDF will refuse everything, because it has no text to match.

## Methods compared

- `resolver`: `resolveTarget` exactly as in this commit.
- `resolver as in v0.1.0`: the first release, before the review of 27 November 2026 (no word or number boundaries;
  the first match on a page wins).
- `plain match`: the boring baseline. Search pages in order from page 1, take the first block whose text contains
  the words exactly (case-sensitive), mark the whole block. No current-page preference, no row matching, no loose
  matching, no cut-out.
- Ablations: the resolver with one step taken out at a time (cut-out, row matching, loose matching, current page
  first, text normalisation, word and number boundaries, the ambiguity check). The ablation copy is checked against
  the real resolver on every target with all steps on, so the two cannot drift apart unnoticed.

The boundary and ambiguity steps were added after v0.1.0's errors on this same set were known (t103, t106, t107 in
`results.json`), so the current resolver's score here is not a held-out result. The regression tests for those
defects are in `test/review-fixes.test.ts` and use small hand-built documents, not this set.

Run `node tools/eval-resolver.mjs`. It writes `results.json` and prints the tables.
