// ============================================================
// LOST IN LABELS — Interface 1: the annotation worker's screen
// ============================================================
// An interactive prototype about the invisible human labour
// behind AI training datasets. You play a visual data
// annotation worker: bounding boxes are drawn by hand, each
// box is classified by hand, and every image is submitted
// against a running timer.
//
// Built with p5.js only. No backend, no AI model, no external
// services — everything runs locally in the browser.
//
// The code is organised in numbered sections:
//   1. configuration          7. classification & editing
//   2. global state           8. submission & navigation
//   3. setup                  9. metrics & header text
//   4. loading the dataset   10. keeping the sidebar in sync
//   5. main draw loop        11. keyboard & export
//   6. workspace rendering   12. onboarding flow
//      & coordinate mapping  13. offboarding analysis
//                            14. confetti celebration
// ============================================================

// ------------------------------------------------------------
// 1. CONFIGURATION — the handful of values you might want to edit
// ------------------------------------------------------------

// How many images are in the dataset.
const IMAGE_COUNT = 11;

// The sketch looks for image_01, image_02, ... in the assets folder.
// For each slot it tries these endings in order, so a mix of
// .jpg and .png files is fine. (If only .png files exist you will
// see a harmless 404 in the console for the .jpg attempt.)
const IMAGE_EXTENSIONS = ['.jpg', '.png'];

// Classification has TWO ways to label a box:
//   1. ONE fixed category — rename it right here, in this one place
//      (the sidebar button is built from this automatically).
//   2. The annotator's OWN label — typed into the sidebar field;
//      the typed text becomes the box's category.
const FIXED_CATEGORY = { name: 'Object', hex: '#e35336' };
const CUSTOM_HEX = '#98a869';      // colour for annotator-typed labels
const MAX_LABEL_LENGTH = 30;       // keeps label chips readable

// Offboarding analysis benchmarks: the reference pace (seconds per
// image) used to classify the annotator's speed, and the expected
// object counts per slot. Fill a number for any image where you know
// how many objects it "should" contain and coverage scoring will use
// it; null = unknown. With every slot null, the overall score falls
// back to pace only (the formula text says so honestly).
const REFERENCE_SECONDS_PER_IMAGE = 45;
const EXPECTED_OBJECTS = [null, null, null, null, null, null, null, null, null, null, null];

// ------------------------------------------------------------
// PER-IMAGE TASK SETTINGS — one entry per dataset slot (1-10).
//   prompt    : instruction shown above the image while it is on
//               screen ('' = show nothing special).
//   maxShapes : the most outlines the participant may trace on this
//               image (null = unlimited). Deleting, relabelling
//               and clearing still work at the limit.
// Examples:
//   { prompt: 'Trace every vehicle you can see.', maxShapes: 5 }
//   { prompt: '', maxShapes: 8 }   // limit only, no instruction
const IMAGE_TASKS = [
  { prompt: 'Label the emotion of experience on this person\'s face.', maxShapes: null },
  { prompt: 'Label the 2 people in this photograph. Label why they make you smile happily.', maxShapes: null },
  { prompt: 'Label the paint marks on this person\'s hand.', maxShapes: null },
  { prompt: 'Label a 2019 protest in Hong Kong condemning police brutality occurring in this picture.', maxShapes: null },
  { prompt: 'Label the crowd in this image.', maxShapes: null },
  { prompt: 'Label the animal you conclude in this picture.', maxShapes: null },
  { prompt: 'Label what emotion you see in this image.', maxShapes: null },
  { prompt: 'Label her gaze in this image. Label the atmosphere.', maxShapes: null },
  { prompt: 'Label the person, train station, debris, snow, etc in this image.', maxShapes: null },
  { prompt: 'Label the vase or either two faces in this image.', maxShapes: null },
  { prompt: 'Label what you see in this photograph.', maxShapes: null },
];

const UNCLASSIFIED_HEX = '#b3a58a'; // shapes waiting for a label (muted sand)

// An outline smaller than this (bounding box in image pixels) is
// treated as a click, not a traced shape. Stops accidental scribbles.
const MIN_SHAPE_SIZE = 8;

// Breathing room between the photo and the edge of the canvas.
const CANVAS_PADDING = 16;

// Bump this number (v2, v3, ...) whenever you replace images in the
// assets folder — it forces the browser to fetch the new files
// instead of showing old cached ones.
const ASSET_VERSION = 'v7';

// ------------------------------------------------------------
// 2. GLOBAL STATE
// ------------------------------------------------------------

let images = [];        // images[i] = the loaded p5.Image, or null if missing
let imageFiles = [];    // imageFiles[i] = the file name that actually loaded
let loadedCount = 0;    // how many slots have finished loading (success OR failure)

let appState = 'loading';
//   'loading'   -> files are being read from the assets folder
//   'working'   -> the current image can be annotated
//   'submitted' -> current image is done, waiting for "Next Image"
//   'done'      -> every image has been processed

let currentIndex = 0;   // which dataset slot is on screen (0-9)
let annotations = [];   // bounding boxes for the current image
let selectedId = null;  // id of the currently selected box (or null)
let nextBoxId = 1;      // ids handed out to new boxes: 1, 2, 3, ...
let results = [];       // results[i] = the submitted record for slot i
let draftShape = null;  // the outline being traced right now (image coords)

let imageStartTime = 0; // millis() reading when the current image appeared
let frozenTime = null;  // the stopped timer value after submitting (ms)

let statusMessage = ''; // temporary guidance shown in the workspace header
let statusUntil = 0;    // millis() reading after which the message fades

// Where the image sits on the canvas. Recomputed every frame in
// updateView(), so resizing the window always looks right.
let view = { x: 0, y: 0, w: 0, h: 0, scale: 1 };

// Cached p5 colour objects, so hex strings are parsed only once.
let fixedBoxColor;
let customBoxColor;
let unclassifiedColor;

// Handles for the HTML elements we update from the sketch.
let ui = {};

// DOM-write cache: only touch the page when a text value changes.
const lastTexts = {};

// ------------------------------------------------------------
// 3. SETUP — runs once when the page loads
// ------------------------------------------------------------
function setup() {
  // Fit the canvas into the workspace area of the page.
  const container = document.getElementById('canvas-container');
  const cnv = createCanvas(container.clientWidth, container.clientHeight);
  cnv.parent('canvas-container');
  textFont('Baloo 2'); // matches the rounded UI font (bundled locally)

  // Cache the box colours once.
  fixedBoxColor = color(FIXED_CATEGORY.hex);
  customBoxColor = color(CUSTOM_HEX);
  unclassifiedColor = color(UNCLASSIFIED_HEX);

  // Grab all the HTML elements once instead of searching every frame.
  ui = {
    time: select('#stat-time'),
    total: select('#stat-total'),
    completed: select('#stat-completed'),
    categoryHint: select('#category-hint'),
    customInput: select('#custom-label-input'),
    customBtn: select('#custom-label-btn'),
    annCount: select('#ann-count'),
    deleteBtn: select('#delete-btn'),
    clearBtn: select('#clear-btn'),
    submitBtn: select('#submit-btn'),
    nextBtn: select('#next-btn'),
    exportBtn: select('#export-btn'),
    counter: select('#image-counter'),
    status: select('#image-status'),
    progressFill: select('#stat-progress-fill'),
    promptBanner: select('#image-prompt'),
    promptText: select('#image-prompt-text'),
    promptLimit: select('#image-prompt-limit'),
    vocabTracker: select('#vocab-tracker'),
    vocabChips: select('#vocab-chips'),
  };

  // --- wire up the buttons ---
  // The fixed-category button is BUILT here from FIXED_CATEGORY, so
  // renaming the category never requires touching the HTML.
  const catWrap = document.getElementById('category-buttons');
  const fixedBtn = document.createElement('button');
  fixedBtn.className = 'category-btn';
  fixedBtn.innerHTML =
    '<span class="dot" style="background:' + FIXED_CATEGORY.hex + '"></span>' +
    FIXED_CATEGORY.name;
  fixedBtn.addEventListener('click', () => assignCategory(FIXED_CATEGORY.name));
  catWrap.appendChild(fixedBtn);

  // The custom-label field: click the button, or press Enter, to
  // label the selected box with whatever the annotator typed.
  ui.customBtn.mousePressed(applyCustomLabel);
  ui.customInput.elt.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') applyCustomLabel();
    if (event.key === 'Escape') ui.customInput.elt.blur();
  });
  ui.deleteBtn.mousePressed(deleteSelectedBox);
  ui.clearBtn.mousePressed(clearAnnotations);
  ui.submitBtn.mousePressed(submitTask);
  ui.nextBtn.mousePressed(goToNextImage);
  ui.exportBtn.mousePressed(exportJSON);

  // --- offboarding (results analyzer) controls ---
  select('#offb-export').mousePressed(exportJSON);
  select('#offb-restart').mousePressed(() => location.reload());
  select('#offb-close').mousePressed(() =>
    document.getElementById('offboarding').classList.add('hidden'));

  // --- submit confirmation pop-up controls ---
  select('#modal-next').mousePressed(() => { hideSubmitModal(); goToNextImage(); });
  select('#modal-review').mousePressed(hideSubmitModal);

  // Start loading the whole dataset. Each slot reports back via
  // loadFinished(), whether its file existed or not.
  for (let i = 0; i < IMAGE_COUNT; i++) loadSlot(i, 0);

  // --- onboarding controls (see section 12) ---
  select('#onb-next').mousePressed(onboardingNext);
  select('#onb-back').mousePressed(() => showOnboardingStep(onboardingStep - 1));
}

// ------------------------------------------------------------
// 4. LOADING THE DATASET
// ------------------------------------------------------------

// The ONE place the file naming rule lives.
// Change this function if you want to use different file names.
function slotFileName(slotIndex, extension) {
  return 'image_' + nf(slotIndex + 1, 2) + extension;
}

// Try to load one dataset slot; on failure, try the next file ending.
function loadSlot(slotIndex, extIndex) {
  const fileName = slotFileName(slotIndex, IMAGE_EXTENSIONS[extIndex]);
  loadImage(
    'assets/' + fileName + '?v=' + ASSET_VERSION,
    (img) => {
      // success
      images[slotIndex] = img;
      imageFiles[slotIndex] = fileName;
      loadFinished();
    },
    () => {
      // failure: try the next ending, then give up gracefully
      const next = extIndex + 1;
      if (next < IMAGE_EXTENSIONS.length) {
        loadSlot(slotIndex, next);
      } else {
        images[slotIndex] = null;
        imageFiles[slotIndex] = null;
        loadFinished();
      }
    }
  );
}

// Called every time a slot finishes loading. When the last slot is
// done, the workspace starts — but only once onboarding is finished,
// so the timer never runs while the user is still reading the intro.
function loadFinished() {
  loadedCount++;
  if (loadedCount === IMAGE_COUNT && onboardingDone) {
    beginWork();
  }
}

// ------------------------------------------------------------
// 5. MAIN DRAW LOOP
// ------------------------------------------------------------
function draw() {
  if (appState === 'loading') {
    drawLoadingScreen();
  } else {
    drawWorkspace();
    updateConfetti(); // celebration pieces drawn above everything
  }
  updateTopBar();
  updateWorkspaceHeader();
  updateImagePrompt();
}

// The outline limit for the current image, or null if unlimited.
// (Per-image settings live in IMAGE_TASKS, section 1.)
function shapeLimitFor() {
  const task = IMAGE_TASKS[currentIndex];
  return task && task.maxShapes ? task.maxShapes : null;
}

// Show/hide the per-image prompt banner above the canvas.
function updateImagePrompt() {
  const task = IMAGE_TASKS[currentIndex] || {};
  const prompt = task.prompt || '';
  const limit = task.maxShapes || null;

  const bannerHidden = !prompt && !limit;
  ui.promptBanner.elt.classList.toggle('hidden', bannerHidden);
  if (bannerHidden) return;

  // only touch the DOM when the content actually changes
  if (lastTexts.promptText !== prompt || lastTexts.promptLimit !== String(limit)) {
    lastTexts.promptText = prompt;
    lastTexts.promptLimit = String(limit);
    ui.promptText.html(prompt);
    ui.promptLimit.html(limit ? 'Up to ' + limit + ' outlines' : '');
    ui.promptLimit.elt.style.display = limit ? '' : 'none';
  }
}

// ------------------------------------------------------------
// 6. WORKSPACE RENDERING & COORDINATE MAPPING
// ------------------------------------------------------------

// Compute where the image sits on the canvas this frame.
// scale = the largest size that fits while keeping the aspect ratio,
// so images are NEVER distorted.
function updateView(img) {
  if (!img) {
    view = { x: 0, y: 0, w: width, h: height, scale: 1 };
    return;
  }
  const availW = width - CANVAS_PADDING * 2;
  const availH = height - CANVAS_PADDING * 2;
  const scale = min(availW / img.width, availH / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  view = { x: (width - w) / 2, y: (height - h) / 2, w, h, scale };
}

// image coordinate -> screen pixel
function sx(x) { return view.x + x * view.scale; }
function sy(y) { return view.y + y * view.scale; }

// screen pixel -> image coordinate
function screenToImage(mx, my) {
  return { x: (mx - view.x) / view.scale, y: (my - view.y) / view.scale };
}

function pointInImage(x, y) {
  const img = images[currentIndex];
  return img && x >= 0 && y >= 0 && x <= img.width && y <= img.height;
}

// Keep a point (and therefore every dragged box edge) inside the photo.
function clampToImage(p) {
  const img = images[currentIndex];
  return { x: constrain(p.x, 0, img.width), y: constrain(p.y, 0, img.height) };
}

// Everything that appears on the canvas, drawn in order.
function drawWorkspace() {
  background(32, 32, 74); // deep indigo behind the photo

  const img = images[currentIndex];
  updateView(img);

  if (!img) {
    drawMissingImagePanel();
    drawStateOverlays(); // the session can end on a missing image too
    return;
  }

  // The photo, centred, with a soft shadow so it reads as a "document".
  drawingContext.save();
  drawingContext.shadowColor = 'rgba(0, 0, 0, 0.55)';
  drawingContext.shadowBlur = 24;
  drawingContext.shadowOffsetY = 6;
  image(img, view.x, view.y, view.w, view.h);
  drawingContext.restore();

  drawAllShapes();
  drawShapeBeingDrawn();
  drawFirstTimeHint();
  drawStateOverlays();
  updateCursor();
}

function drawLoadingScreen() {
  background(24, 24, 56);
  noStroke();
  textAlign(CENTER, CENTER);
  fill(236, 225, 200);
  textSize(16);
  textStyle(BOLD);
  text('Loading dataset…', width / 2, height / 2 - 12);
  fill(179, 165, 138);
  textSize(12);
  textStyle(NORMAL);
  text(loadedCount + ' of ' + IMAGE_COUNT + ' image slots checked', width / 2, height / 2 + 12);
}

// Shown when a slot has no file behind it.
function drawMissingImagePanel() {
  const cardW = 460, cardH = 150;
  const x = (width - cardW) / 2;
  const y = (height - cardH) / 2;

  drawingContext.save();
  drawingContext.shadowColor = 'rgba(0, 0, 0, 0.45)';
  drawingContext.shadowBlur = 20;
  drawingContext.shadowOffsetY = 4;
  noStroke();
  fill(47, 47, 99);
  rect(x, y, cardW, cardH, 12);
  drawingContext.restore();

  textAlign(CENTER, CENTER);
  fill(227, 83, 54);
  textSize(15);
  textStyle(BOLD);
  text('Image file not found', width / 2, y + 36);
  fill(179, 165, 138);
  textSize(12);
  textStyle(NORMAL);
  text('Expected: assets/' + currentFileBase() + '.jpg  (or .png)', width / 2, y + 66);
  text('Add the file to the assets folder and reload, or click "Next Image" to skip.', width / 2, y + 88);
}

// All saved outlines for the current image. Each annotation is a
// freehand polygon: its points were traced in image coordinates and
// are mapped to the screen here.
function drawAllShapes() {
  for (const a of annotations) {
    const isSelected = a.id === selectedId;
    const boxColor = a.category ? boxColorFor(a.category) : unclassifiedColor;

    // the outline itself
    stroke(boxColor);
    strokeWeight(isSelected ? 3 : 2);
    if (isSelected) {
      // a faint fill makes the selected shape easier to spot
      fill(red(boxColor), green(boxColor), blue(boxColor), 30);
    } else {
      noFill();
    }
    beginShape();
    for (const pt of a.points) vertex(sx(pt.x), sy(pt.y));
    endShape(CLOSE);
    noFill();

    // small dots on the traced points of the selected shape
    if (isSelected) {
      noStroke();
      fill(boxColor);
      for (const pt of a.points) {
        rect(sx(pt.x) - 3, sy(pt.y) - 3, 6, 6, 1.5);
      }
    }
    drawLabelChip(a, boxColor);
  }
}

// The category name sits on a small coloured chip near each shape.
function drawLabelChip(a, boxColor) {
  const label = a.category ? a.category : 'Unclassified';
  textSize(12);
  const chipW = textWidth(label) + 12;
  const chipH = 18;

  // anchored on the shape's centroid; flip below it if we would go
  // off the top of the canvas
  const c = shapeCentroid(a.points);
  let x = sx(c.x) - chipW / 2;
  let y = sy(c.y) - chipH - 6;
  if (y < 4) y = sy(c.y) + 6;
  x = constrain(x, 4, width - chipW - 4);

  noStroke();
  fill(boxColor);
  rect(x, y, chipW, chipH, 4);
  // dark text on light chips (teal, gold), light text on dark ones
  const lum = 0.299 * red(boxColor) + 0.587 * green(boxColor) + 0.114 * blue(boxColor);
  fill(lum > 150 ? 40 : 255);
  textAlign(LEFT, CENTER);
  text(label, x + 6, y + chipH / 2 + 0.5);
}

// Live preview of the freehand outline currently being traced:
// a bright sand line plus a faint region preview, so the stroke
// stands out on any photo (and reads as "active" vs. the saved
// shapes' label colours).
function drawShapeBeingDrawn() {
  if (!draftShape || draftShape.length === 0) return;

  // faint preview of the region the shape will enclose
  if (draftShape.length >= 3) {
    noStroke();
    fill(236, 225, 200, 30);
    beginShape();
    for (const pt of draftShape) vertex(sx(pt.x), sy(pt.y));
    endShape(CLOSE);
  }

  // the traced line so far
  noFill();
  stroke(236, 225, 200);
  strokeWeight(2.5);
  beginShape();
  for (const pt of draftShape) vertex(sx(pt.x), sy(pt.y));
  endShape();
}

// A one-time hint pill until the first shape exists.
function drawFirstTimeHint() {
  if (appState !== 'working' || annotations.length > 0) return;
  const msg = 'Trace around an object with your mouse, then label it';
  textSize(12.5);
  const w = textWidth(msg) + 28;
  const x = (width - w) / 2;
  const y = height - 46;
  noStroke();
  fill(227, 83, 54, 245);
  rect(x, y, w, 30, 15);
  fill(255, 238, 224);
  textAlign(CENTER, CENTER);
  text(msg, width / 2, y + 15.5);
}

// Summary card at the very end (visible if the offboarding panel is
// closed). The per-submit confirmation is now a DOM pop-up — see
// showSubmitModal() in section 8.
function drawStateOverlays() {
  if (appState === 'done') {
    const seconds = results.filter(Boolean).reduce((sum, r) => sum + r.timeSpentSeconds, 0);
    overlayCard([
      { text: '✓ Dataset complete', size: 18, bold: true },
      { text: completedCount() + ' of ' + IMAGE_COUNT + ' images annotated', size: 12.5 },
      { text: totalSubmittedAnnotations() + ' shapes drawn in ' + formatTime(seconds * 1000), size: 12.5 },
      { text: 'Use "Export annotations (JSON)" to save the data.', size: 12.5 },
      { text: 'Reload the page to run the session again.', size: 12.5 },
    ], 420, 200);
  }
}

// A dimmed background + centred white card with stacked text lines.
function overlayCard(lines, cardW, cardH) {
  noStroke();
  fill(10, 10, 24, 210);
  rect(0, 0, width, height);

  const x = (width - cardW) / 2;
  const y = (height - cardH) / 2;
  drawingContext.save();
  drawingContext.shadowColor = 'rgba(0, 0, 0, 0.5)';
  drawingContext.shadowBlur = 22;
  drawingContext.shadowOffsetY = 5;
  fill(47, 47, 99);
  rect(x, y, cardW, cardH, 12);
  drawingContext.restore();

  textAlign(CENTER, CENTER);
  let ty = y + 40;
  for (const line of lines) {
    fill(line.bold ? color(236, 225, 200) : color(179, 165, 138));
    textSize(line.size);
    textStyle(line.bold ? BOLD : NORMAL);
    text(line.text, width / 2, ty);
    ty += line.bold ? 34 : 24;
  }
  textStyle(NORMAL);
}

// Crosshair over the image, normal arrow everywhere else.
function updateCursor() {
  const overImage = mouseX >= view.x && mouseX <= view.x + view.w &&
                    mouseY >= view.y && mouseY <= view.y + view.h;
  cursor(appState === 'working' && images[currentIndex] && overImage ? CROSS : ARROW);
}

// ------------------------------------------------------------
// 7. MOUSE INPUT — TRACING AND SELECTING SHAPES
// ------------------------------------------------------------

function mousePressed() {
  // Ignore presses that start outside the canvas area (toolbar, top bar).
  if (mouseX < 0 || mouseY < 0 || mouseX > width || mouseY > height) return;
  if (appState !== 'working' || !images[currentIndex]) return;

  const p = screenToImage(mouseX, mouseY);

  // Clicking inside an existing shape selects it (so it can be
  // relabelled or deleted). Shapes traced last are checked first.
  const hit = shapeAt(p.x, p.y);
  if (hit) {
    selectedId = hit.id;
  } else if (pointInImage(p.x, p.y)) {
    // Empty image area: start tracing a new outline — unless this
    // image has a per-image limit and that limit is already reached.
    const limit = shapeLimitFor();
    if (limit !== null && annotations.length >= limit) {
      flashStatus('Outline limit reached (' + limit + ' for this image) — submit when ready.');
      selectedId = null;
    } else {
      draftShape = [p]; // the first point of a new freehand outline
      selectedId = null;
    }
  } else {
    // Grey area around the photo: just deselect.
    selectedId = null;
  }
  refreshAnnotationUI();
}

function mouseDragged() {
  if (!draftShape) return;
  const p = clampToImage(screenToImage(mouseX, mouseY));
  // Only record a point when it is far enough from the previous one,
  // so fast strokes don't create thousands of tiny segments.
  const last = draftShape[draftShape.length - 1];
  const minStep = max(2, 3 / view.scale);
  if (dist(p.x, p.y, last.x, last.y) >= minStep) {
    draftShape.push(p);
  }
}

function mouseReleased() {
  if (!draftShape) return;

  // Only keep real shapes: at least 3 traced points AND a minimum
  // size (a tiny scribble was probably just a click).
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const pt of draftShape) {
    minX = min(minX, pt.x);
    minY = min(minY, pt.y);
    maxX = max(maxX, pt.x);
    maxY = max(maxY, pt.y);
  }
  const bigEnough = maxX - minX >= MIN_SHAPE_SIZE && maxY - minY >= MIN_SHAPE_SIZE;
  if (draftShape.length >= 3 && bigEnough) {
    const shape = { id: nextBoxId++, points: draftShape, category: null };
    annotations.push(shape);
    selectedId = shape.id; // the new shape is selected, waiting for a label
  }
  draftShape = null;
  refreshAnnotationUI();
}

// Return the topmost shape containing this image-space point, if any.
function shapeAt(x, y) {
  for (let i = annotations.length - 1; i >= 0; i--) {
    const a = annotations[i];
    if (pointInPolygon(x, y, a.points)) return a;
  }
  return null;
}

// Classic ray-casting test: is a point inside a polygon?
function pointInPolygon(px, py, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x, yi = points[i].y;
    const xj = points[j].x, yj = points[j].y;
    if ((yi > py) !== (yj > py) &&
        px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// Average of the outline's points — a good anchor spot for the label chip.
function shapeCentroid(points) {
  let x = 0, y = 0;
  for (const pt of points) {
    x += pt.x;
    y += pt.y;
  }
  return { x: x / points.length, y: y / points.length };
}

// ------------------------------------------------------------
// 8. CLASSIFICATION, EDITING, SUBMISSION & NAVIGATION
// ------------------------------------------------------------

// Colour of a labelled box: the fixed category gets its own colour,
// every annotator-typed label shares the custom colour.
function boxColorFor(categoryName) {
  return categoryName === FIXED_CATEGORY.name ? fixedBoxColor : customBoxColor;
}

function hexFor(categoryName) {
  return categoryName === FIXED_CATEGORY.name ? FIXED_CATEGORY.hex : CUSTOM_HEX;
}

// Sidebar category buttons (and key 1) end up here.
function assignCategory(name) {
  if (appState !== 'working') return;
  const box = annotations.find((a) => a.id === selectedId);
  if (!box) {
    flashStatus('Trace an object first, then click a category to label it.');
    return;
  }
  box.category = name; // labelling a new shape or CORRECTING an existing one
  refreshAnnotationUI();
}

// Label the selected shape with the annotator's own typed text.
// Whatever is in the field at that moment becomes the category.
function applyCustomLabel() {
  if (appState !== 'working') return;
  const box = annotations.find((a) => a.id === selectedId);
  if (!box) {
    flashStatus('Trace an object first, then label it.');
    return;
  }
  const name = ui.customInput.elt.value.trim().slice(0, MAX_LABEL_LENGTH);
  if (!name) {
    flashStatus('Type a label in the field first.');
    return;
  }
  box.category = name; // the typed text IS the category
  refreshAnnotationUI();
}

function deleteSelectedBox() {
  if (appState !== 'working' || selectedId === null) return;
  annotations = annotations.filter((a) => a.id !== selectedId);
  selectedId = null;
  refreshAnnotationUI();
}

function clearAnnotations() {
  if (appState !== 'working' || annotations.length === 0) return;
  const count = annotations.length;
  if (!confirm('Delete all ' + count + ' shapes on this image?')) return;
  annotations = [];
  selectedId = null;
  refreshAnnotationUI();
  flashStatus(count + ' shapes cleared.');
}

// Submission is only valid when at least one box exists AND every
// box carries a category. (The Submit button is disabled otherwise.)
function submitTask() {
  if (appState !== 'working' || !images[currentIndex]) return;
  const unlabelled = annotations.filter((a) => !a.category).length;
  if (annotations.length === 0 || unlabelled > 0) return;

  // Save the record for this image, including the timer reading.
  const seconds = (millis() - imageStartTime) / 1000;
  results[currentIndex] = {
    slot: currentIndex + 1,
    file: imageFiles[currentIndex],
    status: 'completed',
    timeSpentSeconds: round(seconds * 10) / 10,
    annotations: annotations.map((a) => ({
      id: a.id,
      category: a.category,
      points: a.points.map((pt) => ({ x: round(pt.x), y: round(pt.y) })),
    })),
  };

  frozenTime = millis() - imageStartTime; // freeze the timer display
  appState = currentIndex === IMAGE_COUNT - 1 ? 'done' : 'submitted';
  refreshAnnotationUI();
  if (appState === 'done') showOffboarding(); // last image → results analyzer
  else { showSubmitModal(); spawnConfetti(); } // otherwise → celebrate + pop-up
}

function goToNextImage() {
  // Allowed right after submitting, or when skipping a missing file.
  const canLeave = appState === 'submitted' ||
                   (appState === 'working' && images[currentIndex] === null);
  if (!canLeave) return;

  if (currentIndex >= IMAGE_COUNT - 1) {
    appState = 'done'; // finished the last slot
    showOffboarding();
    return;
  }

  currentIndex++;
  annotations = [];
  selectedId = null;
  draftShape = null;
  appState = 'working';
  startImageTimer();
  refreshAnnotationUI();

  if (images[currentIndex] === null) {
    flashStatus(currentFileBase() + ' is missing — skip it with Next Image.');
  }
}

// The confirmation pop-up after a successful submission. It shows
// what was just saved and carries the annotator straight to the
// next image (or back to review their boxes).
function showSubmitModal() {
  const r = results[currentIndex];
  // a little encouragement, scaled to how much was traced
  const n = r.annotations.length;
  const cheer = n >= 6 ? 'Sharp eye!' : n >= 2 ? 'Nice work!' : 'Good start!';
  document.getElementById('submit-modal-info').textContent =
    cheer + ' ' + n + (n === 1 ? ' outline' : ' outlines') +
    ' saved for image ' + (currentIndex + 1) + ' in ' +
    formatTime(currentImageMillis()) + '.';
  document.getElementById('submit-modal').classList.remove('hidden');
}

function hideSubmitModal() {
  document.getElementById('submit-modal').classList.add('hidden');
}

function startImageTimer() {
  imageStartTime = millis();
  frozenTime = null;
}

// ------------------------------------------------------------
// 9. METRICS & HEADER TEXT (HTML, updated only when changed)
// ------------------------------------------------------------

// Write to the DOM only when the value actually changed.
function setText(el, key, value) {
  if (lastTexts[key] !== value) {
    lastTexts[key] = value;
    el.html(value);
  }
}

function updateTopBar() {
  setText(ui.time, 'time', formatTime(currentImageMillis()));
  setText(ui.total, 'total', String(totalSubmittedAnnotations() + annotations.length));
  setText(ui.completed, 'completed', completedCount() + ' / ' + IMAGE_COUNT);

  // the little quest-style progress bar under "Completed"
  const pct = String((completedCount() / IMAGE_COUNT) * 100);
  if (lastTexts.progressPct !== pct) {
    lastTexts.progressPct = pct;
    ui.progressFill.style('width', pct + '%');
  }
}

function updateWorkspaceHeader() {
  if (appState === 'loading') {
    setText(ui.counter, 'counter', 'Loading dataset…');
  } else {
    setText(ui.counter, 'counter', 'Image ' + (currentIndex + 1) + ' of ' + IMAGE_COUNT);
  }

  // Transient messages win for a few seconds; otherwise show guidance.
  let statusText = '';
  let warn = false;
  if (millis() < statusUntil) {
    statusText = statusMessage;
    warn = true;
  } else if (appState === 'working') {
    if (!images[currentIndex]) {
      statusText = 'File missing — you can skip this image.';
    } else if (shapeLimitFor() !== null && annotations.length >= shapeLimitFor()) {
      statusText = 'Outline limit reached — submit when ready.';
    } else {
      statusText = 'Label every shape, then submit the task.';
    }
  } else if (appState === 'submitted') {
    statusText = 'Submitted ✓ — click Next Image.';
  } else if (appState === 'done') {
    statusText = 'All images processed.';
  }
  if (lastTexts.status !== statusText) {
    lastTexts.status = statusText;
    ui.status.html(statusText);
  }
  ui.status.elt.classList.toggle('warn', warn);
}

function taskProgressText() {
  if (appState === 'loading') return 'Loading…';
  if (appState === 'done') return 'Session complete';
  return 'Image ' + (currentIndex + 1) + ' of ' + IMAGE_COUNT;
}

function flashStatus(message) {
  statusMessage = message;
  statusUntil = millis() + 4000; // show for 4 seconds
}

function currentImageMillis() {
  if (frozenTime !== null) return frozenTime;
  if (appState === 'loading') return 0;
  return millis() - imageStartTime;
}

// mm:ss (or h:mm:ss for very long sessions)
function formatTime(ms) {
  const totalSeconds = floor(ms / 1000);
  const h = floor(totalSeconds / 3600);
  const m = floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return h + ':' + nf(m, 2) + ':' + nf(s, 2);
  return nf(m, 2) + ':' + nf(s, 2);
}

// Total annotations across all SUBMITTED images so far.
function totalSubmittedAnnotations() {
  return results.filter(Boolean).reduce((sum, r) => sum + r.annotations.length, 0);
}

function completedCount() {
  return results.filter(Boolean).length;
}

// ------------------------------------------------------------
// 10. KEEPING THE SIDEBAR IN SYNC
// ------------------------------------------------------------
// One function re-renders every part of the sidebar that depends
// on the current annotations. Called after every change.
function refreshAnnotationUI() {
  // -- Submit Task: needs at least 1 box, and every box labelled --
  const unlabelled = annotations.filter((a) => !a.category).length;
  const canSubmit = appState === 'working' && annotations.length > 0 && unlabelled === 0;
  ui.submitBtn.elt.disabled = !canSubmit;

  // -- Next Image: after submitting, or to skip a missing file --
  const canLeave = appState === 'submitted' ||
                   (appState === 'working' && images[currentIndex] === null);
  ui.nextBtn.elt.disabled = !canLeave;

  // -- Delete / Clear buttons --
  ui.deleteBtn.elt.disabled = !(appState === 'working' && selectedId !== null);
  ui.clearBtn.elt.disabled = !(appState === 'working' && annotations.length > 0);

  // -- counter badge (shows "shapes / limit" when this image has a limit) --
  const limit = shapeLimitFor();
  ui.annCount.html(limit ? annotations.length + ' / ' + limit : String(annotations.length));

  // -- the hint line at the end of the toolbar --
  const sel = annotations.find((a) => a.id === selectedId);
  let hint;
  if (appState === 'done') {
    hint = 'Session complete. You can export the results.';
  } else if (appState === 'submitted') {
    hint = 'Submitted. Click "Next Image" to continue.';
  } else if (!sel) {
    hint = 'Trace an object, then label it with the button or your own text.';
  } else if (!sel.category) {
    hint = 'Shape #' + sel.id + ' selected — click the category button or type your own label.';
  } else {
    hint = 'Shape #' + sel.id + ' is "' + sel.category + '". Choose a different label to correct it.';
  }
  ui.categoryHint.html(hint);

  updateVocabTracker();
}

// Count of each CUSTOM label on the CURRENT image only. The preset
// button doesn't count — those labels weren't created by the annotator.
function currentVocabCounts() {
  const counts = {};
  for (const a of annotations) {
    if (a.category && a.category !== FIXED_CATEGORY.name) {
      counts[a.category] = (counts[a.category] || 0) + 1;
    }
  }
  return counts;
}

// Keep the "Your labels" strip in sync for the image on screen: a chip
// appears when the annotator types a new label, its count updates as
// they reuse it, and the strip empties on submit — every image starts
// with a fresh label sheet.
function updateVocabTracker() {
  const counts = currentVocabCounts();
  const keys = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  const show = keys.length > 0 && appState === 'working';
  ui.vocabTracker.elt.classList.toggle('hidden', !show);
  if (!show) {
    lastTexts.vocab = ''; // force a rebuild next time it is shown
    return;
  }

  // only rebuild the HTML when the vocabulary actually changed
  const signature = keys.map((k) => k + ':' + counts[k]).join('|');
  if (lastTexts.vocab === signature) return;
  lastTexts.vocab = signature;

  // Build the chips with DOM methods — text nodes escape any typed
  // characters automatically, so label text is always safe to show.
  ui.vocabChips.elt.replaceChildren();
  for (const k of keys) {
    const chip = document.createElement('span');
    chip.className = 'vocab-chip';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = CUSTOM_HEX;
    chip.appendChild(dot);
    chip.appendChild(document.createTextNode(k + ' × ' + counts[k]));
    ui.vocabChips.elt.appendChild(chip);
  }
}

// ------------------------------------------------------------
// 11. KEYBOARD SHORTCUTS & DATA EXPORT
// ------------------------------------------------------------

function keyPressed() {
  // While the submit-confirmation pop-up is open: Enter = next
  // image, Escape = back to reviewing the boxes.
  if (!document.getElementById('submit-modal').classList.contains('hidden')) {
    if (key === ENTER) { hideSubmitModal(); goToNextImage(); return false; }
    if (key === ESCAPE) { hideSubmitModal(); return false; }
    return; // ignore all other shortcuts while the pop-up is up
  }

  // Never hijack keys while the annotator is typing a custom label.
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;

  // 1 = label with the fixed category, 2 = jump to your own label.
  if (key === '1') {
    assignCategory(FIXED_CATEGORY.name);
    return false;
  }
  if (key === '2') {
    ui.customInput.elt.focus();
    return false;
  }
  // Delete / Backspace removes the selected box.
  if (key === DELETE || key === BACKSPACE) {
    deleteSelectedBox();
    return false; // stop the browser treating Backspace as "go back"
  }
}

// Download everything collected so far as a JSON file.
// (No server needed — this later becomes the dataset for Interface 2.)
function exportJSON() {
  const payload = {
    project: 'annotation-worker-prototype',
    exportedAt: new Date().toISOString(),
    images: [],
  };
  for (let i = 0; i < IMAGE_COUNT; i++) {
    if (results[i]) {
      payload.images.push(results[i]);
    } else {
      payload.images.push({
        slot: i + 1,
        file: imageFiles[i] || (currentFileBase(i) + '.jpg'),
        status: images[i] ? 'not submitted' : 'missing file',
        annotations: [],
      });
    }
  }
  saveJSON(payload, 'annotation-results.json');
  flashStatus('Saved annotation-results.json to your downloads.');
}

// Keep the canvas inside the workspace when the window is resized.
function windowResized() {
  const container = document.getElementById('canvas-container');
  resizeCanvas(container.clientWidth, container.clientHeight);
}

// ------------------------------------------------------------
// 12. ONBOARDING — the intro "experience" before the work starts
// ------------------------------------------------------------
// Three screens: the role, how to annotate, and the start card.
// The per-image timer deliberately does NOT run until the last
// screen is dismissed — beginWork() is the single place where
// the actual work session starts, and it requires BOTH that the
// images are loaded AND that onboarding is finished.

const ONBOARDING_STEPS = 3;
let onboardingStep = 1;
let onboardingDone = false;

function showOnboardingStep(n) {
  onboardingStep = n;

  // show only the current screen
  const steps = document.querySelectorAll('.onb-step');
  for (const el of steps) el.hidden = Number(el.dataset.step) !== n;

  // step indicator dots
  const dots = document.querySelectorAll('#onb-dots span');
  dots.forEach((dot, idx) => dot.classList.toggle('active', idx === n - 1));

  // heading label, Back button, and the Next button's wording
  document.getElementById('onb-eyebrow').textContent =
    ['Welcome', 'How it works', 'Ready'][n - 1];
  document.getElementById('onb-back').disabled = n === 1;
  document.getElementById('onb-next').textContent =
    n === ONBOARDING_STEPS ? 'Start annotating' : 'Continue';
}

function onboardingNext() {
  if (onboardingStep < ONBOARDING_STEPS) {
    showOnboardingStep(onboardingStep + 1);
  } else {
    finishOnboarding();
  }
}

function finishOnboarding() {
  document.getElementById('onboarding').classList.add('hidden');
  onboardingDone = true;
  // If the images finished loading while the user was reading,
  // start the session now; otherwise loadFinished() starts it later.
  if (loadedCount === IMAGE_COUNT) beginWork();
}

// The single "the work begins here" moment.
function beginWork() {
  appState = 'working';
  startImageTimer();
  if (images[currentIndex] === null) {
    flashStatus(currentFileBase() + ' is missing — click Next Image to skip it.');
  }
  refreshAnnotationUI();
}

// ------------------------------------------------------------
// 13. OFFBOARDING — the results analyzer
// ------------------------------------------------------------
// Shown once, when the last slot is processed. It measures what
// annotation platforms actually measure — speed and throughput —
// plus the annotator's own label vocabulary. "Accuracy" is
// deliberately NOT computed: there is no ground truth to compare
// against (and whose truth would it be? That question is the point
// of this project).

// One line summarising how the session went: pace · coverage ·
// vocabulary style.
function buildProfileLine(done, avgTime, totalBoxes) {
  if (done.length === 0 || totalBoxes === 0) {
    return 'No annotations were submitted, so there is nothing to analyse.';
  }

  const ref = REFERENCE_SECONDS_PER_IMAGE;
  const pace = avgTime <= ref * 0.65 ? 'Fast pace'
             : avgTime <= ref * 1.25 ? 'Steady production pace'
             : 'Deliberate pace';

  // Coverage is only measurable on slots with a known object count
  // (the generated test scenes).
  let expectedTotal = 0;
  let boxedOnMeasured = 0;
  for (const r of done) {
    const expected = EXPECTED_OBJECTS[r.slot - 1];
    if (expected) {
      expectedTotal += expected;
      boxedOnMeasured += r.annotations.length;
    }
  }
  const coverage = expectedTotal ? Math.round((boxedOnMeasured / expectedTotal) * 100) : null;

  // Label style: how much of the vocabulary was typed by the
  // annotator rather than the preset category button.
  const customCount = done.reduce(
    (sum, r) => sum + r.annotations.filter((a) => a.category !== FIXED_CATEGORY.name).length, 0);
  const share = customCount / totalBoxes;
  const style = share === 0 ? 'preset vocabulary only'
              : share <= 0.4 ? 'mostly preset vocabulary'
              : share <= 0.7 ? 'mixed vocabulary'
              : 'largely your own vocabulary';

  let line = pace + ' · ' + style;
  if (coverage !== null) line += ' · about ' + coverage + '% coverage of the test scenes';
  return line;
}

// The platform's single number: overall = 0.7 × coverage + 0.3 × pace.
// - coverage is averaged over the slots with a known object count
//   (the generated test scenes); each slot is capped at 100% so
//   over-labelling one image cannot hide misses on another.
// - pace is full marks at or under the reference time, and loses
//   points proportionally as you go slower (being faster is never
//   punished — exactly like the real platforms).
// If no measurable test scene was in the session, the score falls
// back to pace only, and the formula text says so honestly.
function computeOverallScore(done) {
  const totalBoxes = done.reduce((sum, r) => sum + r.annotations.length, 0);
  if (done.length === 0 || totalBoxes === 0) return null;

  const avgTime = done.reduce((sum, r) => sum + r.timeSpentSeconds, 0) / done.length;
  const paceScore = avgTime <= REFERENCE_SECONDS_PER_IMAGE
    ? 100
    : round((REFERENCE_SECONDS_PER_IMAGE / avgTime) * 100);

  let covSum = 0;
  let covSlots = 0;
  for (const r of done) {
    const expected = EXPECTED_OBJECTS[r.slot - 1];
    if (expected) {
      covSum += min(1, r.annotations.length / expected);
      covSlots++;
    }
  }

  if (covSlots === 0) {
    return {
      score: paceScore,
      formula: 'pace only — this session had no test scene with a known object count',
    };
  }

  const coverageScore = round((covSum / covSlots) * 100);
  const overall = round(coverageScore * 0.7 + paceScore * 0.3);
  return {
    score: overall,
    formula: '0.7 × coverage (' + coverageScore + ')  +  0.3 × pace (' + paceScore + ')  =  ' + overall,
  };
}

// Fill in and reveal the offboarding panel.
function showOffboarding() {
  const done = results.filter(Boolean);
  const totalBoxes = done.reduce((sum, r) => sum + r.annotations.length, 0);
  const totalTime = done.reduce((sum, r) => sum + r.timeSpentSeconds, 0);
  const avgTime = done.length ? totalTime / done.length : 0;
  const avgBoxes = done.length ? totalBoxes / done.length : 0;

  // --- headline numbers ---
  document.getElementById('offb-time').textContent = formatTime(totalTime * 1000);
  document.getElementById('offb-boxes').textContent = String(totalBoxes);
  document.getElementById('offb-avgtime').textContent =
    done.length ? formatTime(avgTime * 1000) : '—';
  document.getElementById('offb-avgboxes').textContent =
    done.length ? avgBoxes.toFixed(1) : '—';

  // --- the profile line ---
  document.getElementById('offb-profile').textContent =
    buildProfileLine(done, avgTime, totalBoxes);

  // --- the overall worker score (the platform's single number) ---
  const score = computeOverallScore(done);
  if (score) {
    document.getElementById('offb-score').textContent = score.score + '%';
    document.getElementById('offb-formula').textContent = score.formula;
  } else {
    document.getElementById('offb-score').textContent = '0%';
    document.getElementById('offb-formula').textContent =
      'no annotations were submitted — the platform sees no work';
  }

  // --- per-image time bars ---
  const maxTime = Math.max(...done.map((r) => r.timeSpentSeconds), 1);
  let bars = '';
  for (let i = 0; i < IMAGE_COUNT; i++) {
    const r = results[i];
    const width = r ? (r.timeSpentSeconds / maxTime) * 100 : 0;
    const val = r
      ? Math.round(r.timeSpentSeconds) + 's · ' + r.annotations.length + ' boxes'
      : 'skipped';
    bars += '<div class="offb-bar-row">';
    bars += '<span class="offb-bar-label">Image ' + (i + 1) + '</span>';
    bars += '<span class="offb-bar-track"><span class="offb-bar-fill" style="width:' + width + '%"></span></span>';
    bars += '<span class="offb-bar-val">' + val + '</span>';
    bars += '</div>';
  }
  document.getElementById('offb-bars').innerHTML = bars;

  // --- label vocabulary chips (most-used first) ---
  const counts = {};
  for (const r of done) {
    for (const a of r.annotations) {
      counts[a.category] = (counts[a.category] || 0) + 1;
    }
  }
  const sorted = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  let chips = '';
  for (const label of sorted) {
    chips += '<span class="vocab-chip"><span class="dot" style="background:' +
             hexFor(label) + '"></span>' + label + ' × ' + counts[label] + '</span>';
  }
  document.getElementById('offb-vocab').innerHTML =
    chips || '<span class="offb-note">No labels were submitted.</span>';

  if (totalBoxes > 0) {
    const customCount = done.reduce(
      (sum, r) => sum + r.annotations.filter((a) => a.category !== FIXED_CATEGORY.name).length, 0);
    const customPct = Math.round((customCount / totalBoxes) * 100);
    document.getElementById('offb-vocab-note').textContent =
      sorted.length + ' distinct label' + (sorted.length === 1 ? '' : 's') +
      ' used — ' + customPct + '% of your shapes were labelled with your own words.';
  } else {
    document.getElementById('offb-vocab-note').textContent = '';
  }

  document.getElementById('offboarding').classList.remove('hidden');
}

// ------------------------------------------------------------
// 14. CONFETTI — a small celebration when a task is submitted
// ------------------------------------------------------------
// A lightweight particle burst: pieces spawn above the canvas,
// fall with gentle gravity and rotation, then fade out. Purely
// decorative — nothing here touches the data.

let confetti = [];
const CONFETTI_COLORS = ['#e35336', '#c2b280', '#98a869', '#ece1c8', '#6c6cb5'];

function spawnConfetti() {
  for (let i = 0; i < 60; i++) {
    confetti.push({
      x: random(width),
      y: random(-40, -10),          // start just above the screen
      vx: random(-1.2, 1.2),
      vy: random(2, 5),
      size: random(5, 10),
      rot: random(TWO_PI),
      vr: random(-0.15, 0.15),
      color: random(CONFETTI_COLORS),
      life: 255,
    });
  }
}

function updateConfetti() {
  if (confetti.length === 0) return;
  noStroke();
  for (let i = confetti.length - 1; i >= 0; i--) {
    const c = confetti[i];
    c.x += c.vx;
    c.y += c.vy;
    c.vy += 0.05;                   // gentle gravity
    c.rot += c.vr;
    c.life -= 2;
    if (c.life <= 0 || c.y > height + 20) {
      confetti.splice(i, 1);
      continue;
    }
    push();
    translate(c.x, c.y);
    rotate(c.rot);
    fill(c.color);
    rect(-c.size / 2, -c.size / 2, c.size, c.size * 0.6, 1);
    pop();
  }
}
