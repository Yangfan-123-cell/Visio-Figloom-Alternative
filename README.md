# Figloom · An open-source Visio alternative

**English** · [简体中文](./README.zh-CN.md)

Figloom is an offline vector editor for drawing model architectures, research workflows, and other figures for papers. Connect shapes, add LaTeX equations, and export a figure at the exact width of a journal column. Keep an editable `.figloom` project or share a `.vsdx` copy with Visio users.

## Download and install

Choose a Figloom 0.8.0 download below or see the [latest release](https://github.com/Yangfan-123-cell/Visio-Figloom-Alternative/releases/latest). Both editions work offline without Node.js or Visio.

| Edition | Download | Getting started |
| --- | --- | --- |
| Windows 10/11 x64 | [Figloom-Setup-0.8.0-x64.msi](https://github.com/Yangfan-123-cell/Visio-Figloom-Alternative/releases/download/v0.8.0/Figloom-Setup-0.8.0-x64.msi) | Double-click the installer, then launch Figloom from the desktop or Start menu. With Edge or Chrome installed, you can also double-click a `.figloom` file. |
| Portable | [Figloom-Portable-0.8.0.zip](https://github.com/Yangfan-123-cell/Visio-Figloom-Alternative/releases/download/v0.8.0/Figloom-Portable-0.8.0.zip) | Extract the ZIP. On Windows double-click `Figloom.cmd`. For offline editing you can open `index.html` directly. |

The Windows installer is unsigned. If Windows blocks it, use the portable edition. GitHub’s **Source code** archives are for [building from source](#build-from-source).

## Switch languages

Figloom opens in Simplified Chinese if the browser’s preferred language is Chinese. Otherwise it opens in English. Click **English** or **简体中文** in the upper right of the home screen or the lower right of the editor. Figloom remembers your choice in this browser.

You can switch while editing. Your project name, labels, equations, selection, and undo history stay intact. Search the shape library in either language, for example with `rectangle` or `矩形`.

![Figloom editing a multimodal architecture diagram, with shape tools on the left and canvas settings on the right](docs/editor-en.png)

## Draw your first figure

1. Choose **New blank canvas** or open a template such as **Agent Memory**.
2. Drag two shapes onto the page. Double-click each shape to edit its label, then press **Ctrl + Enter** to apply.
3. Drag a green connection point on one shape to the other shape. Move either shape to see the connector follow it.
4. Press **Ctrl + S** to save an editable `.figloom` file. Press **Ctrl + E** to [export a figure](#export-for-publication) for your paper.

Click the Figloom logo in the upper left or choose **File → Home and recent projects** to return to the start screen. The matrices and charts in the templates are illustrations. Replace them with your own experimental results.

![Figloom start screen with a blank canvas option, file picker, recent projects, and templates](docs/start-en.png)

## Reuse a figure or a module

- In **Assets → Clip from paper**, open a PDF, PNG, JPG or WebP, or paste a screenshot. Choose the page, drag around the part you need, then click **Save to assets**. You can remove the white background and save several clips in one session. The library records the filename and PDF page. Clips are PNG images.
- For an editable module, select shapes on the canvas and choose **Assets → Save selection**. Figloom keeps the internal connectors. Click or drag a card into any project to create an independent copy.
- The library lives in the current browser at this installation path. Use **Export library** to back it up as a `.figlib` file before moving the portable edition. Search by name or source to export a subset. **Import library** adds items to the current library.

![Clipping a vision encoder from a PDF and removing its white background](docs/clip-en.png)

## Draw with AI or paste Mermaid

Open **AI drawing** above the canvas. **Try offline example** works without a model. On the **Mermaid** tab, edit the text, check the preview, then click **Insert into canvas**. The result contains native shapes and attached connectors. The original drawing stays intact. Press **Ctrl + Z** to undo the insertion.

```mermaid
flowchart LR
  I["Image"] --> V("Vision encoder")
  T["Text"] --> L("Text encoder")
  V --> F{{"Fusion"}}
  L --> F
  F --> P(["Prediction"])
```

Figloom supports a subset of Mermaid `flowchart` and `graph`, including common node shapes, branches, edge labels, feedback loops and basic colors. Use one connection per line. The limit is 64 nodes and 128 edges. Subgraphs, scripts and click actions are unsupported.

![Two editable encoders made with Codex and Antigravity, stored in the asset library](docs/ai-en.png)

### Use Codex or Antigravity

1. Install Node.js 22 or newer and sign in to [Codex CLI](https://developers.openai.com/codex/noninteractive/) or [Antigravity CLI](https://antigravity.google/docs/cli/headless/). Windows must be able to find `node` and either `codex` or `agy` on PATH.
2. Open **Figloom** from the desktop or Start menu, or double-click a `.figloom` project. For portable Windows use, extract the ZIP to a writable folder and double-click **Figloom.cmd**. The launcher connects automatically without a terminal or a pairing code.
3. Open **AI drawing → Describe**, select an assistant, enter a brief and click **Generate**. **Ready** means the CLI was detected. Generation still needs a valid login and available credits. To include selected labels and links, choose **Attach selection**. To reconstruct an image, click **Redraw with Codex** on an asset or attach one selected image.
4. Review the labels and arrows, then click **Insert into canvas**. For other models, choose **Other AI**, copy the prompt and paste the reply in **Mermaid**.

Switching providers is local. Only **Generate** sends your prompt and explicit attachments through the selected CLI. This may use credits and the provider may retain request history. Figloom never attaches the original PDF or the entire project automatically. Each window has its own [local connection](desktop/figloom-ai.mjs) on the loopback interface. It stops about 12 seconds after you close the window.

You can open `index.html` directly for offline editing. Standalone HTML cannot start a local process. Manual pairing via `node figloom-ai.mjs` from the same folder remains available in that mode.

## Open and save projects

### Save to a local folder

- **Save** or **Ctrl + S** opens the system file picker the first time you save a new project. Choose a folder and filename. Subsequent saves update that file.
- **File → Save As** or **Ctrl + Shift + S** saves a copy and makes it the active file.
- **Ctrl + O** opens `.figloom` projects and legacy `.figloom.json` files. After importing a Visio drawing, opening a legacy JSON file, or dropping a file into the editor, choose a destination on the first save.
- A `.figloom` file stores shapes, groups, connector attachments, embedded images, equation source, and the canvas view. The browser may ask for write access when you reopen it. If another application has changed the file or the file has moved, use **Save As**.
- Browsers without a system save picker download a copy. You can also choose **File → Download a project copy**.

### Resume a local draft

**Continue editing** restores the most recent draft, including zoom, pan, and grid settings. **Draft saved** means Figloom has saved your changes in the browser’s local workspace. Press **Ctrl + S** to update the file on disk.

**Recent projects** lists drafts in order of last use. Search by project name or filename. Opening a recent entry restores the local copy. To load changes made in another application, choose **Open file**. Deleting a draft leaves the original file on disk.

Use **File → Restore previous draft** to return to the previous project. Figloom automatically migrates the two drafts from version 0.3 when you use the same browser and application path.

Drafts depend on the browser profile and the location of the editor. Before clearing browser data, leaving a private session, moving the portable edition, or switching computers, save important projects to disk. To switch from portable to installed Figloom, save with **Ctrl + S** in the old window and open the file with **Ctrl + O** in the new one.

### Windows integration

The installer uses `%LOCALAPPDATA%\Programs\Figloom` for the current user. Shortcuts prefer Edge and then Chrome. If neither is available, the launcher tries to open the offline home screen in your default browser. To uninstall, open **Settings → Apps → Installed apps** in Windows.

The Windows installer registers `.figloom` files for the current user. Double-clicking a file in File Explorer opens the version on disk. The first time you press **Ctrl + S** in that window, confirm the save location. Figloom suggests the original filename. If Windows already associates the extension with another application, open the file from Figloom with **Ctrl + O**.

### Import Visio drawings

Choose **Open file**, press **Ctrl + O**, or drop a `.vsdx` file onto the start screen or canvas. For a drawing with multiple pages, select one page to edit as a separate project. Keep the original drawing. Use **Ctrl + S** to save your Figloom project and **Ctrl + E → VSDX** to export a Visio copy of the current page.

Figloom imports common text elements, vector outlines, embedded PNG and JPEG images, some master shapes and groups, and straight, elbow, and curved connectors. Each attachment maps to the nearest of four anchor points on a shape.

Complex themes, mixed text formatting, rotations, custom curves, and nested groups may be simplified. Equations stored as images remain images. Figloom does not evaluate Visio formulas. Legacy `.vsd` files, encrypted drawings, and drawings larger than 64 MB are unsupported.

## Edit the canvas

### Shapes and connectors

The shape library contains 52 shapes including basic shapes, polygons, arrows, flowchart symbols, and callouts. Drag a shape onto the canvas or click it to place it in the center of the current view. Use **Insert** to draw a shape at a specific size or add text, equations, and images. You can also paste or drop PNG, JPG, and WebP images up to 15 MB each. Scientific symbols from older projects remain editable.

For a filled arrow, choose one of 16 block arrows in the library. For a line that stays attached as you move shapes, choose a straight, elbow, or curved line under **Connectors**. Drag an endpoint to reconnect it or drag the midpoint of a curve to change its bend. **Reset path** in the right panel restores automatic routing. Elbow routing accounts for the two connected shapes but may cross other objects.

### Text, equations, and colors

Double-click a shape, text box, or connector to edit its label. Use line breaks to wrap text manually. The **Home** tab controls font, size, bold, italic, underline, strikethrough, line spacing, and horizontal and vertical alignment. Each label uses one font. The system substitutes a font if the selected one is missing.

The **Equation** tool supports common LaTeX and AMS commands. MathJax renders equations locally. Use a separate text box for Chinese annotations.

Under **Home**, select **Fill**, **Stroke**, or **Text color**. Choose from 70 theme swatches, use the hue slider and color field, or enter a HEX or RGB value and click **Apply**. With no selection, these settings apply to newly created objects.

![Theme colors and the custom color picker in Figloom](docs/colors-en.png)

### Layout and page size

Use **Arrange** to align, distribute, group, and reorder shapes. A single object or group aligns to the page. Multiple objects align to the bounds of the selection. Select at least three independent objects to distribute them evenly. The **Layers** panel lets you select, lock, or unlock individual shapes. Connectors appear above group frames and below ordinary shapes.

**Auto-expand page** is on by default. Drag beyond any page edge to extend it. Hold near the workspace edge to pan automatically. Press **Ctrl + 0** to fit the page in view. Each dimension can grow to 100,000 px. Moving objects back inside leaves the page size unchanged.

Click an empty area to toggle expansion under **Canvas settings**. Entering a width or height manually switches to a fixed page size. Enable **Crop whitespace** during export to include objects outside the page.

### Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Select, pan, connect | V, H, L |
| Draw a rectangle, ellipse, or diamond | R, O, D |
| Add text, insert an equation, apply an edit | T, F, Ctrl + Enter |
| Toggle selection, select within a group | Shift + click, Alt + click |
| Group, ungroup | Ctrl + G, Ctrl + Shift + G |
| Copy, cut, paste, duplicate | Ctrl + C, Ctrl + X, Ctrl + V, Ctrl + D |
| Move by 1 or 10 canvas units | Arrow keys, Shift + arrow keys |
| Zoom, pan, fit page | Mouse wheel, Space + drag, Ctrl + 0 |
| Undo, redo, exit the current tool | Ctrl + Z, Ctrl + Y, Esc |
| Open, save, save as | Ctrl + O, Ctrl + S, Ctrl + Shift + S |
| Export | Ctrl + E |

## Export for publication

Press **Ctrl + E** and set the export width to match your paper template. The 85 mm and 178 mm presets are editable. Enable **Crop whitespace** to fit the content with a small margin. Leave it off to export just the page. Grids, handles, and selection outlines stay out of the export.

| Format | What you get |
| --- | --- |
| PDF → Vector print | Choose **Save as PDF** in the print dialog. Use actual size, set margins to none, and disable headers and footers. Shapes and equations retain vector paths. Embedded raster images remain bitmaps. Use the PDF with `\includegraphics` in LaTeX. |
| PDF → High-resolution bitmap | Download a single-page PDF containing a JPEG at the selected DPI. Text cannot be selected separately. |
| VSDX | Edit the 52 standard shapes, plain text, and connectors as native Visio objects. Endpoints stay attached, but routing may cross other shapes. Groups are split apart. Equations, illustrations, and legacy scientific symbols become individual images. Fonts and some line styles may vary. See the [multimodal framework](examples/Multimodal.vsdx) and [encoder](examples/Encoder.vsdx) examples. |
| SVG | Export a standalone vector file with optional transparency. Text stays editable and equations become paths. Fonts are not embedded. |
| JPG or PNG | Choose 150, 300, 600, or 1200 DPI. The default 178 mm width at 600 DPI produces a 4,205 px image. PNG supports transparency. |

## Build from source

Figloom is built with React, TypeScript, and SVG and distributed under the [MIT License](LICENSE).

Use Node.js 24 and npm in PowerShell on Windows. The browser tests use a local installation of Edge. Builds replace the contents of `dist`, so keep your own projects elsewhere.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the URL printed by the development server. To check the code, build the offline editor, and run the browser tests, open a second PowerShell window in the project directory.

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run e2e
```

Run `npm.cmd run portable` to create the ZIP with the Windows launcher. On Windows x64, run `npm.cmd run installer` to build the editor and package the MSI. The first run downloads the WiX SDK from NuGet and verifies its SHA-256 checksum. Build tools are cached in `.local/installer-tools`. The installer appears in the project root.

The [Windows launcher](desktop/OpenProject.ps1) transfers a one-time ticket and an optional read-only project snapshot through a temporary local page. It removes the page after about 45 seconds. If PowerShell scripts are restricted, use a shortcut or open the installed `web/index.html` and choose **Open file**. Double-click import and automatic connection require the launcher.

The build bundles JavaScript, CSS, and math glyphs into a single HTML file. Include `dist/LICENSE` and `dist/THIRD_PARTY_NOTICES.txt` when redistributing the editor.

## Project file format

Drag the [minimal example](examples/encoder.figloom.json) into the editor to try it. You can generate the same UTF-8 JSON structure from a script. Native `.figloom` files include a `format` marker and optional `workspace` settings.

- Set `version` to `1`. The `width` and `height` fields define the canvas dimensions. The origin is the upper-left corner.
- Each node has a unique `id`, a `kind`, and upper-left coordinates `x` and `y`. Dimensions and styling are optional.
- A connector’s `start` and `end` can be fixed coordinates or references to a node ID and one of its four anchors (`left`, `right`, `top`, or `bottom`).

See [model.ts](src/model.ts) for shapes and styles, [parse.ts](src/parse.ts) for import validation, and [templates.ts](src/templates.ts) for complete examples.
