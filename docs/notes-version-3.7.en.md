<!-- notes-version-3.7.en.md -->
<!-- Release notes of Topogenia 3.7, in English: what the version changes, the new features, what goes to the AI, what to know before updating and the known limits; same outline as notes-version-3.7.fr.md and notes-version-3.7.ja.md -->

# Release notes - Topogenia 3.7

January 2, 2027

## What 3.7 changes for you

In a workshop, people talk about a step while looking at what it handles: a purchase order, a software screen, a label,
the photo of a workstation. 3.7 places those images in a strip below the map, each one right under its step. Click a
thumbnail to read it large beside the map or its sheet, bring it up on demand in Presentation mode, and add an optional
“Documents” section at the end of the project PDF.

When a team sketches the detail of a step on a whiteboard, photograph it to fill the detailed sub-map of that step
directly, without starting a separate project. Before sending, the page warns on your computer if a photo is too small,
too dark or blurry; the reading prompt recognizes arrow markers, legends, return loops and notes more reliably; and the
assistant offers whiteboard capture as soon as you attach an image to a creation request.

A computer still on 3.6 goes on opening a file written by 3.7, as long as no image is linked to a step or marked as a
document and the project does not exceed 20 images. As soon as an image is linked (or above 20 images), 3.7 writes a
`.topogenia` **2.7** package, which 3.6 refuses cleanly without damaging it.

## New features

### The document strip and images linked to steps

An attached image can now be linked to a step, or to a specific document (input or output) in the sheet of that step.
Only images can be attached (PNG, JPEG or WebP; PDF files cannot be attached).

- **Show the strip**: press `D`, or click **Documents** in the **Workshop** group of the ribbon. The strip stays fixed
  at the bottom of the map (and of the BPMN 2.0 view) and scrolls its cells along with the columns: each thumbnail stays
  beneath its step, bearing its step code in the colour of its lane. When space runs short, thumbnails stack into a pile
  showing the count and opening in one click. On the left, under **Documents**, sit map images with no step and images of
  documents waiting to be filed.
- **Link an image**: the facilitator chooses **Link an image…** in the menu of a step, clicks the **+** button in its
  strip cell (shown whenever the cell has room), drops a file onto the step or its cell, or, with a single step
  selected, pastes a screenshot with **Ctrl+V** on the map (outside the BPMN 2.0 view, open right-hand panels and the reading window). Start, end, and
  parallel or inclusive gateways have no sheet and cannot carry an image; a decision can.
- **Link to a sheet document**: via **Link to the document “…”** in a thumbnail menu, for a document the step produces,
  or via **Link an image** under the document in the sheet (the only way for a document received from outside), the
  image is tied to that document. It then appears beneath every step that produces that document or
  ticks it as a used input, as well as inside their sheets.
- **Show under several steps**: **Also under another step…** displays the same image beneath a second step without
  duplicating its bytes in the project. **Ctrl+Z** undoes every action (when several files are attached at once,
  **Ctrl+Z** removes them one by one).
- **Up to 60 images per project**: a project now holds up to 60 active images (up from 20 in 3.6), within the same 60 MB
  project ceiling, milestones and retained deletions included.
- **Lightweight cached thumbnails**: on your computer, the page builds a small thumbnail (520 pixels and 64 KB
  at most, with no location, date or device) cached in the database of the project. The original image stays untouched for reading
  and exports; thumbnails do not travel inside `.topogenia` packages and regenerate automatically when the strip opens.

### The reading window

Clicking a thumbnail (in the strip, inside a step sheet, or in the **Leftovers** panel after ungrouping a sub-process)
opens the document large beside the map, without ever covering a panel open on the right.

- Drag the window by its header, resize it by its edges, move it across (**Switch sides**), zoom (zoom buttons, **Whole
  page**, mouse wheel, double-click for the full width) or switch to **Full screen**.
- While it stays open, clicking another step immediately displays that step's images (or offers **Associate an image…**
  to the facilitator when the step has none yet), without switching away during `Shift+click` or `Ctrl+click`
  multi-selection. `Esc` closes one element at a time.

### The “Documents” section of the PDF and documents in Presentation mode

- **In the project PDF**: **Whole project as PDF…** (File menu) opens the **Export the project as PDF** dialog, which
  offers **With the documents** (unticked each time the dialog
  opens so the file stays light unless requested). Before **Create the PDF**, ticking it appends a **Documents** section
  at the end of the report: one page per distinct step image and map image, scaled down to 2,400 pixels on its long side
  if larger, listing its associated steps and documents (or **Image of the map** / **Image of a document to file**).
  Other exports (PNG, SVG, poster, PowerPoint, Excel, Markdown, video, BPMN 2.0) do not change.
- **In Presentation mode**: whenever the step on screen carries one or more images, **Step document** (or the `I`
  key) shows the image over the map and pauses automatic playback. When the step has several, `←` and `→` step through
  them (Home and End go to the first and the last). Pressing `I` or `Esc`, resuming playback, or opening comments or voice settings closes the
  document.

### Detailing a step from the photo of a whiteboard

During a workshop, teams often sketch the breakdown of an existing step on a whiteboard. The facilitator selects that
step and clicks **Detail from a photo** in the ribbon, to the left of **Present** (or clicks it from inside the
detailed sub-map already open, with nothing selected), using 1 to 4 photos of the same board (JPEG, PNG or WebP).

- **Permissions and modes**: available to the facilitator in both Desktop mode and Server mode. Direct sending to a
  configured AI that reads images is open only when the AI settings allow the classification of the project (photos
  resized locally to 2,048 pixels at most, stripped of file name, location, date and device; nothing leaves before
  **Send**). Otherwise, or with no AI configured, **Copy the whiteboard capture prompt** works by copy and paste with zero network
  call from Topogenia.
- **Lane matching and preview**: before writing (**Fill the detail** or **Replace the detail**), the dialog shows how
  many items were read, which lanes take up a lane of the map of the step, and which new lanes will be created, always
  marked “to check”. If the step already had a non-empty detail, the preview states
  what will be replaced.
- **Keeping the photos and undoing**: with direct sending, the **Keep the photo with the detail** box (or **Keep the
  photos with the detail**), ticked from the start, attaches the shots to the new sub-map; untick it to keep nothing. By
  copy and paste, no photo is kept. Upon confirmation, Topogenia opens the filled detail right away for review; to
  undo everything in one step (and restore the previous detail if there was one), go back up to the step's map
  (`Alt+Up`) and press **Ctrl+Z**.

### Photo quality warning and strengthened reading prompt

- **Immediate local check**: as soon as you pick a photo for direct sending (to create a project or to detail a step),
  the page measures its size (long side below 1,200 pixels), brightness and sharpness on your computer. Nothing is sent
  for this measure: if a shot risks being misread, a notice tells you which photo to retake while leaving **Send**
  available if you choose to proceed.
- **Version 7 capture prompt**: the prompt sent to the model (and copied by **Copy the whiteboard capture prompt**) reads
  arrow markers (circled numbers `①②`, single letters), legends explaining those circled numbers, return loops drawn
  along board edges, and notes placed outside boxes more accurately.

### The assistant offers whiteboard capture and distinguishes account refusals

- **From the Assistant panel**: when someone allowed to create a project attaches an image to a creation request (from
  **Describe with AI** on the home screen, on a map with no steps yet, or with **Create** selected on an existing map),
  a line immediately offers **Open whiteboard capture**, with no AI call; the capture takes the chosen images across
  when the configured AI reads images. If you send
  the request in the assistant instead, a dedicated prompt reads every visible text on the photo as one step per box and
  copies doubtful or unplaced writings into the points to check of the proposal.
- **Provider account refusals**: when an AI provider recognizes the key and the model but blocks the account itself
  (unverified or suspended account, model access not enabled with the provider, declined payment method), Topogenia now
  displays a dedicated message distinct from key, unknown-model and quota errors, showing the provider's reply
  underneath.

### Also in 3.7

- **“Workshop” group in the ribbon**: the **Notes** button (hiding the notes on your screen) moves from **Display** to
  the new **Workshop** group, beside **Documents** (`D`); it is always shown, greyed out on a map with no note, and gets
  the `N` key.
- **“To check” badge on steps**: the badge now sits at the top-right corner of a step so it never covers the `!`
  layout warning (an isolated step, for example) at the top-left corner.
- **Japanese line breaking**: the interface wraps Japanese lines at word-group boundaries rather than in the middle of
  a word, in Edge and Chromium-based browsers.
- **RACI / ACI matrix**: on a map switched to **ACI** mode, an inherited **S** (Support) letter can be cleared directly
  from the RACI panel.

## What goes to the AI

The assistant is off until the administrator configures it, and nothing leaves without a click. The administrator also
chooses the project classifications allowed: for a project of another classification, the assistant refuses every
request, copy and paste included; only the reading of a whiteboard photo remains possible by copy and paste, with
nothing sent by Topogenia.

| You ask for | What leaves |
|---|---|
| A reply from the assistant | Your request, the files you attach to it, the content of the project and the open map |
| A translation in batches | The texts to translate, workshop notes included, and the glossary of the project |
| The reading of a photo of a whiteboard (new project or step detail) | The prompt and the photos reduced to 2,048 px at most (without file name, location, date or device); for a step detail, the photos are attached to the sub-map unless you untick **Keep the photo with the detail** |

Images attached to a map or linked to steps, their thumbnails, milestones and member accounts never leave on their own.
Names written in the project do leave with an assistant request or batch translation: the panel says so before sending.

## Before you update

- **Your projects stay.** On the first launch, 3.7 automatically backs up your data before updating the database. Nothing
  is removed, the **Ctrl+Z** history included. In Server mode, the administrator runs the update with `--migrate`.
- **3.6 (like 3.5) no longer opens a database updated to 3.7.** It reports this right away without touching your
  projects.

### Exchanging with a computer still on 3.6 (or 3.5)

The `.pmap` format stays at **1.7**: since it carries no images, a computer on 3.6 opens it unchanged.

The new `.topogenia` package format is **2.7**. 3.7 uses it only when the exported package actually carries something new
to 3.7:

- at least one exported image is linked to a step (or to a document) or has the “document” kind;
- the exported project holds more than 20 images;
- or an exported milestone was frozen with one of those items (a 2.7 milestone).

As long as none of those cases applies, 3.7 writes a **2.6** package identical to 3.6 (or **2.5** and earlier when the
project uses nothing from 3.6 or 3.7): a computer on 3.6 opens it directly.

Faced with a **2.7** package, 3.6 refuses to open it and asks you to update the application, **without damaging the
package**. For a project to open in 3.6 again, it must hold at most 20 images, no linked image, no image of the
“document” kind, and no milestone frozen in 2.7. For a computer still on 3.5, **Compatible with 3.5** remains available on export (without notes or images).

## Known limits

- **Documents linked to steps**: only images (PNG, JPEG, WebP) can be attached; PDF and office files cannot be attached.
  Showing the same image under two steps counts as two towards the 60-image project limit (but only once towards the
  60 MB ceiling). Strip thumbnails do not travel in `.topogenia` packages: when opening a received package on another
  computer, thumbnails regenerate the first time a facilitator opens the strip (until then, a viewer sees the full
  images scaled down by the browser, which is only slower to load on large photos).
- **PDF “Documents” section and Presentation mode**: in the project PDF, each document page names at most 12 steps and 4
  associated documents (followed by “…” beyond that) and scales larger images down to 2,400 pixels on their long side.
  In Presentation mode, **Step document** is not offered in “Before and after” view, stays greyed out on a scene with no
  step (overview, closing summary), and step images are not added to MP4 video or PowerPoint slide exports.
- **Photo joined to “Create” in the assistant**: unlike whiteboard capture, which places notes on the map, an assistant
  “Create” proposal creates no map notes, and its points to check disappear as soon as the panel conversation is reset
  (copy them over by hand before closing). On a map that already has steps, **Open whiteboard capture** appears only when
  the **Create** intent is explicitly selected.
- **Photo quality warning**: the local check measures size, brightness and overall sharpness; local glare or cramped
  handwriting can still cause misreads without triggering a warning.
  Always review the preview before confirming.
- **Comparison**: images linked to steps (like notes, map images and **To check** marks) take part neither in **Compare**
  nor in “Before and after”.
- **Japanese line breaking**: word-group wrapping is active in Chromium-based browsers only.
- **Local voices, PDF, translations and Japanese texts**: the limits documented in 3.6 still apply (local voices in
  Desktop mode only on `AVX2`-capable processors, characters absent from shipped fonts drawn as images in PDFs, tool
  names translated outside batches on a sheet in the project language or via Excel, help search not splitting Japanese words, and Japanese texts written and checked by
  AIs without review by a native speaker; report awkward phrasing at https://github.com/PeterBarcauti/topogenia/issues).
