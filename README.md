# Lost In Labels — Interface 1: Annotation Worker View

An interactive p5.js prototype for the project *"the invisible human labour behind AI training datasets"*. The participant steps into the role of a visual data annotation worker: images arrive one by one, objects must be traced by hand and assigned a label, and each task is submitted while a per-image timer runs.

This is **Interface 1 only** — the worker's screen. There is deliberately no second monitor, observer dashboard, database, model or backend. Everything runs locally in the browser.

## Folder contents

| File | What it is |
|---|---|
| `index.html` | Page structure: top metrics bar, sidebar, workspace |
| `style.css` | The clean, neutral visual style |
| `sketch.js` | All p5.js logic, organised into commented sections |
| `libs/p5.min.js` | p5.js stored locally, so no internet connection is needed |
| `assets/` | The 10 dataset images live here |
| `make_placeholders.py` | Optional: regenerates the placeholder scenes (slots 3–10 only) |

## 1. Run it

The most reliable way is a tiny local web server:

```bash
cd annotation-prototype
python3 -m http.server 8000
```

Then open <http://localhost:8000> in Chrome or Firefox.

- VS Code alternative: right-click `index.html` → *Open with Live Server*.
- Double-clicking `index.html` also works in most browsers, because p5 loads images as normal `<img>` elements.

## 2. Add your 11 images

The sketch expects this naming pattern inside `assets/`:

```
image_01.jpg   image_02.jpg   ...   image_10.jpg
```

- `.png` also works, and files may be mixed.
- Every slot (1–11) currently holds **your own photographs** — no placeholders remain. To swap any image, name it `image_NN.jpg` (or `.png`), bump `ASSET_VERSION` in `sketch.js`, and refresh. Per-image prompts live in the `IMAGE_TASKS` array in `sketch.js`, one entry per slot.
- Any image size works: the prototype scales each image to fit the workspace **without distortion** and maps mouse coordinates automatically. Boxes are stored in original image pixels, so they stay correct even if the window is resized.

## 3. The annotation workflow (what a test session looks like)

**Two ways to label a box:**
- **Fixed category** — one preset label (default: "Object"). To rename it, open `sketch.js` and edit `FIXED_CATEGORY` at the top — the sidebar button rebuilds itself, so this is the *only* place to change.
- **Custom label** — the annotator types any name into the sidebar field and presses Enter (or the *Label* button). The typed text becomes the box's category in the exported JSON. Custom-labelled boxes share one colour.

1. After a short three-step introduction (your role → how to annotate → start), the app shows **Image 1 of 10**. The timer in the top bar starts only once you click **Start annotating**.
2. **Trace** around any object with the mouse → a live outline follows your cursor and closes itself when you release. The shape is auto-selected.
3. Label the selected box: click the fixed category button (or press **1**), or type your own label and press Enter (or press **2** to jump to the field). A colour-coded label chip appears above the box.
4. Draw as many boxes as there are objects (or just one).
5. **Correct:** click a shape (on the image) to re-select it, choose a different label to correct it, or press **Delete/Backspace** / use *Delete* to remove it. *Clear* empties the image (asks for confirmation).
6. **Submit Task** unlocks only when at least one box exists **and** every box has a category. Submitting saves the record, freezes the timer and opens a confirmation pop-up with **Next Image →** on it (**Review boxes** returns to the workspace; Enter = next image, Esc = review).
7. **Next Image →** loads the next photo with a fresh timer — from the pop-up or the sidebar.
8. After the 10th image an **offboarding analysis** appears: an **overall worker score** (0.7 × test-scene coverage + 0.3 × pace — the arithmetic is shown on screen), headline stats, a performance profile, a per-image breakdown and the vocabulary you used. **Export annotations (JSON)** downloads `annotation-results.json`; **Restart session** reloads the page.

**Per-image instructions and shape limits:** each slot can carry its own prompt and a maximum number of shapes — edit the `IMAGE_TASKS` array at the top of `sketch.js` (`prompt: ''` = no instruction, `maxShapes: null` = unlimited). The prompt appears in a banner above the image, the toolbar badge shows `shapes / limit`, and tracing is blocked once the limit is reached until shapes are deleted or the task is submitted.

## 4. What the exported JSON looks like

```json
{
  "project": "annotation-worker-prototype",
  "exportedAt": "2026-11-16T…",
  "images": [
    {
      "slot": 1,
      "file": "image_01.png",
      "status": "completed",
      "timeSpentSeconds": 47.3,
      "annotations": [
        { "id": 1, "category": "Object", "points": [ { "x": 210, "y": 380 }, { "x": 330, "y": 375 }, { "x": 352, "y": 462 }, { "x": 228, "y": 470 } ] }
      ]
    }
  ]
}
```

The `category` field holds either the fixed category's name or the annotator's typed text — both are just strings, so no format change is needed. Coordinates are in **original image pixels** (not screen pixels), so they stay valid if the image is later displayed at a different size — useful when you analyse the data or build Interface 2.

## 5. Missing images are handled gracefully

- A slot whose file is missing shows a "file not found" card; *Next Image* is enabled so the session can continue, and the export records it as `"status": "missing file"`.
- If the whole `assets` folder is empty, the workspace explains how to add files.
- Seeing a few red `404` messages in the browser console right after loading is normal: the sketch tries `.jpg` first, then `.png`, for each slot.

## 6. Troubleshooting

- **Canvas stays on "Loading…"** → open the browser console. If requests fail under `file://`, use the `python3 -m http.server` method.
- **Boxes look offset** → they can't: boxes live in image coordinates and are re-mapped to the screen on every frame.
- **Regenerate placeholders** → `python3 make_placeholders.py`

## 7. Ideas for later (not built, by design)

Interface 2 (the observer dashboard) can read the exported JSON directly; a free-form (lasso) drawing mode, drag-to-move boxes, and localStorage crash recovery are other natural extensions.
