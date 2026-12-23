# Hard cast shadows: range_mask, polygon_mask, match_area

Built 22 December 2026 for IMG_8888 (a sunlit selfie with sharp shadows on faces, shirts and a hat). ChatGPT asked for polygon and brush masks, luminosity and color ranges, and RGB curves. Ted approved this smaller set. 41 tools in all. Nothing is sent to Adobe.

| Tool | What it does |
|---|---|
| `range_mask` | A mask of the pixels in a brightness or color range, within another mask. `auto` finds the split between shade and sun and reports it. Texture is smoothed before measuring; specks are dropped and small holes filled. |
| `polygon_mask` | A mask from traced points; later polygons add or cut out. |
| `match_area` | One curve each for red, green and blue that brings a shaded area towards a sunlit area of the same material. Light is multiplied, so texture is kept. `brightness` and `color` (0–100) say how far to go. |

**Steps for a shadow:** `select_objects` (the person) → `polygon_mask` within the person (the garment or face) → `range_mask` within that (the shade; set a lower limit to leave out dark straps) → `match_area` with the sunlit part as reference and the garment as `within`. Around 65 suited clothes and 45 a face.

**How it works**
- Everything is measured without adjustment layers, so a mask made after the lift is the same as before it.
- The edge of a shadow is a band of half-light. Lifting it like the full shade left a red line across a face and a pale line on a shirt. In that band (`edge_px`) the strength is now worked out per pixel, so the tone runs evenly from the lifted shade to the sunlit side.
- The match is an adjustment layer "<name> (match)" directly above the pixels, below other adjustments. The same name replaces it; both amounts 0 remove it.
- The calculations are in `tone.ts`; masks are imported as channels, as for gradients.

**Limits**
- Soften, don't erase: a full match rarely looks natural, least of all on faces.
- The outer edge of the mask must follow a real edge (chin, collar); one that stops inside the shade shows as a line.
- Shade that differs across an area gets one correction for all of it. Treat very different parts separately.
- About 15 to 30 s per call on a 12-megapixel photo on Ted's Mac, which is short of memory.
- Tested on one photo only. No brush.

**Tests (22 December 2026, on copies):** `tone-test.ts` 14/14 (calculations against known answers), `shadow-test.ts` 27/27 (through the tools, on IMG_8888), `mask-test.ts` 58/58, sitting-test 53/53. One earlier shadow-test run stopped when a simple copy took over 2 minutes in Photoshop: the Mac had 24 GB of swap in use and 14 GB of disk free.

**Found by the tests and fixed:** dropped specks left a faint rim in the mask, and a small separate piece of the area with no shade in it was filled as if it were a hole.
