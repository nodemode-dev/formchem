# Printing and pages

From 0.14.0 a drawing can have several pages, each with its own size, margins, header and footer, and File > Print... opens a dialog before anything prints.

## Pages

- **The page strip** under the canvas shows one tab per page while a drawing is open. Click a tab to go to its page, drag tabs to reorder them, right-click a tab for the page menu, and use the Left and Right keys on the strip, or `Mod+PageDown` and `Mod+PageUp` anywhere, to step through pages. The strip keeps its height, so adding pages never moves the canvas.
- **View > Pages** has New Page, Duplicate Page, Delete Page, Move Page Earlier and Later, Next Page and Previous Page, Page Setup... and Fit Page to Drawing. Each is one undo step. Duplicating gives every copied object new ids; deleting removes the page's objects with it; a drawing keeps at least one page.
- **File > Page Setup...** sets, for this page or all pages, the paper size (Letter, A4 and the other sizes, or your own width and height from 36 to 5000 pt) and orientation, the margins, a poster of 1 to 20 tiles, or an auto-grow canvas that fits the drawing. Switching a page to auto-grow never moves an object: the canvas grows left and up as well as right and down.
- **Header and footer**: one line each, drawn on the paper in 9 pt Arimo, centred, half the margin from the edge. Fields: `{page}` (this page's number), `{pages}` (the page count), `{file}` (the file name, or the title of an unsaved drawing) and `{date}` (today, in your locale). Example: "Scheme page {page} of {pages}" draws "Scheme page 2 of 3".
- **Fit Page to Drawing** shrinks the page to its drawing plus the margin and moves the drawing to the top left margin, for a single-figure journal file.

Agents have `list_pages`, `add_page`, `delete_page`, `set_page`, `fit_page_to_drawing` and `list_objects` ([Agents](Agents)).

## Printing

File > Print... (`Mod+P`) opens the Print dialog:

| Choice | What it does |
| --- | --- |
| Paper | the drawing's own page size, Letter or A4 (with an 18 pt margin) |
| Scale | fit to the paper, 100 percent, or your own percentage; the dialog says when a drawing does not fit |
| Tiling | spreads a large drawing over several sheets with 10 pt of overlap, up to 64 sheets |
| Crop marks | marks at the corners of each sheet for trimming and joining tiles |
| Preview | the sheets as they will print, updated as you change a choice |

The page's header and footer print with it. Print works on the current page, or only on the selection when there is one; there is no single print of every page, so print each page in turn. The dark page, the grid and the selection never print. In the desktop app printing goes through the shell's print command ([Desktop](Desktop)).

## Pictures

Export Picture... ([Formats and Export](Formats-and-Export)) draws the page's header and footer only on a full-page picture; a picture cropped to the drawing carries none. Export also works one page at a time.

## Grid

The grid starts hidden from 0.14.0 (a window that already chose keeps its choice). View > Grid > Snap Atoms to Grid decides whether atoms snap as well as shapes, arrows and text ([Grid and Page](Grid-and-Page)).

## Not tried for 0.14.0

Printing on paper (the Print dialog's sheets were checked in headless Chromium, 64 sheets and their crop marks counted), dragging tabs on the page strip, and the desktop app's print path with several pages.
