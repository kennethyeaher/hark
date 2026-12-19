<p align="center">
  <img src="docs/assets/banner.svg" alt="Hark. Record a lecture, search what was said, keep it on your laptop." width="100%">
</p>

<p align="center">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?logo=javascript&logoColor=black">
  <img alt="Transformers.js" src="https://img.shields.io/badge/Transformers.js-3-FFD21E?logo=huggingface&logoColor=black">
  <img alt="Whisper" src="https://img.shields.io/badge/Whisper-base-0B63E5">
  <img alt="Runs in your browser" src="https://img.shields.io/badge/runs-in%20your%20browser-1E8E3E">
  <a href="https://github.com/kennethyeaher/hark/actions/workflows/deploy.yml"><img alt="Deploy" src="https://github.com/kennethyeaher/hark/actions/workflows/deploy.yml/badge.svg"></a>
  <img alt="License" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

<p align="center">
  <b><a href="https://kennethyeaher.github.io/hark/">Try Hark</a></b> &middot;
  <a href="#design">Design</a> &middot;
  <a href="#how-the-machine-learning-works">How the ML works</a> &middot;
  <a href="#run-locally">Run locally</a> &middot;
  <a href="#verification">Verification</a>
</p>

> **Status: complete for INST 630.** Hark is my final project for INST 630 at the University of Maryland. All six build milestones plus interactive UI polish, an About page, and morphing empty states are finished, tested with 1,001 unit tests in 77 files, and deployed to GitHub Pages.

---

## The problem

Students record lectures and almost never listen to them again. An hour of audio is a bad place to look for the five minutes you need before an exam. Transcription services fix the search problem but ask you to upload a professor's voice, and your classmates' questions, to someone else's server.

Hark turns a recording into a searchable, timestamped transcript with a short summary, and does all of it inside the browser tab. No account, no upload, no server.

## What Hark does

| Feature | How it works | Status |
|---|---|---|
| Upload or record a lecture | Drop an mp3, wav, m4a, or webm file up to 2 hours, or record from the microphone in the New recording sheet | Done |
| Transcribe on your device | Whisper runs in a Web Worker through Transformers.js with quiet cut windowing | Done |
| Timestamped transcript | Click any line or scrub the interactive waveform (with hover timestamp pill) to jump the player, or edit text inline | Done |
| Find and quick jump | In-transcript find (`/`) plus a `Cmd/Ctrl+K` quick-jump command palette for lectures, courses, theme, and actions | Done |
| Semantic search across lectures | Hybrid keyword and MiniLM cosine ranking across transcripts, notes, moments, and summaries | Done |
| Summary and key points | DistilBART writes a 100 to 150 word summary and three to five checkable key points, and sentences that name people or years the lecture never mentions are dropped | Done |
| Notes and moments | Autosaving notes next to the transcript and color tagged moments with a floating Undo toast | Done |
| Courses | Every course owns a light and dark color pair checked to WCAG AA, and a course can be deleted from its page after one confirmation | Done |
| Export | Markdown, plain text, SRT captions, or the full library as a zip archive | Done |
| Onboarding, About, Settings, and Trash | Interactive 3-step onboarding with morphing monoline SVG empty states, dedicated About page, Light/Dark/System themes, storage meter, and Trash restore | Done |

**Boundaries are deliberate.** Hark never sends audio or text anywhere. There is no login, no analytics, and no sync. If you clear the browser's site data, the recordings are gone, and the Settings page shows current storage use and lets you clear cached models or empty Trash.

## A short walkthrough

1. Open Hark and click **New**.
2. Drop a lecture file onto the sheet, or choose **Record now** to record from the microphone. Pick the course and leave the model on **Balanced**.
3. Click **Start transcribing**. A progress card shows the model loading, the audio being transcribed, and the summary being written. You can keep using the library while it runs.
4. When it finishes, the recording page opens. The transcript sits in the middle, the summary and your notes sit on the right.
5. Type a phrase in **Find in transcript** to highlight matches, or use the search bar at the top to search every lecture you have.
6. Click a timestamp anywhere to hear that moment.

## Design

The interface follows the Library concept from the Figma file: a Google Drive style home with color coded courses, a Notion style recording page, and Apple system colors on a white background.

<p align="center">
  <a href="docs/screenshots/home.png"><img src="docs/screenshots/home.png" alt="Hark home screen with quick access cards, course folders, and a recent table" width="100%"></a>
</p>

<details>
<summary><b>See onboarding and the Cmd+K command palette</b></summary>
<br>
<p align="center"><a href="docs/screenshots/onboarding.png"><img src="docs/screenshots/onboarding.png" alt="Interactive first-run onboarding with morphing empty-state illustration and three preview steps" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/command-palette.png"><img src="docs/screenshots/command-palette.png" alt="Cmd+K quick-jump command palette over the home screen" width="100%"></a></p>
</details>

<details>
<summary><b>See the recording page</b></summary>
<br>
<p align="center"><a href="docs/screenshots/recording.png"><img src="docs/screenshots/recording.png" alt="Recording page with player, transcript, summary, notes, and moments" width="100%"></a></p>
</details>

<details>
<summary><b>See search, courses, about, trash, new recording sheet, and settings</b></summary>
<br>
<p align="center"><a href="docs/screenshots/search.png"><img src="docs/screenshots/search.png" alt="Search results across lectures" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/course.png"><img src="docs/screenshots/course.png" alt="Course folder page" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/about.png"><img src="docs/screenshots/about.png" alt="About page with privacy architecture, on-device ML stack, and keyboard shortcuts" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/trash.png"><img src="docs/screenshots/trash.png" alt="Trash page with centered monoline empty state" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/new-recording.png"><img src="docs/screenshots/new-recording.png" alt="New recording sheet" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/settings.png"><img src="docs/screenshots/settings.png" alt="Settings page" width="100%"></a></p>
</details>

<details>
<summary><b>See the design process and logo exploration</b></summary>
<br>
<p align="center"><a href="docs/screenshots/logo-redesign.png"><img src="docs/screenshots/logo-redesign.png" alt="Four Hark logo redesign directions tested in light and dark mode" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/information-architecture.png"><img src="docs/screenshots/information-architecture.png" alt="Information architecture diagram" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/process-inspiration.png"><img src="docs/screenshots/process-inspiration.png" alt="Inspiration board" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/process-decisions.png"><img src="docs/screenshots/process-decisions.png" alt="Design decisions board" width="100%"></a></p>
<p align="center"><a href="docs/screenshots/process-naming.png"><img src="docs/screenshots/process-naming.png" alt="Naming brainstorm board" width="100%"></a></p>
</details>

Full file with four mock directions, a branding board, a clickable prototype, and the information architecture: [Figma](https://www.figma.com/design/IVA3ualHLLG2oKJXf85NlL/INST360-final).

## Design decisions

Most of the interface uses patterns from *Designing Interfaces* (Tidwell, Brewer, and Valencia, 3rd edition). Naming the pattern made it easier to decide what not to invent.

| Decision | Why | Pattern |
|---|---|---|
| One sidebar and top bar on every page | A student should never wonder where they are | Visual Framework |
| Transcript takes the center of the recording page, tools sit beside it | The transcript is the content; everything else supports it | Center Stage |
| Recordings shown as equal cards with a waveform | A waveform says "audio" faster than a file icon, and equal cards invite scanning | Grid of Equals, Cards |
| Home split into Quick access, Courses, Recent | Three clearly labeled areas beat one long list | Titled Sections |
| Search results on the left, matching transcript on the right | You never lose the source of a match | Two-Panel Selector |
| Filter chips on course and search pages | Narrow the set without leaving the page | Dynamic Queries |
| Recent table sorts by name, course, length, date | Expected behavior for anything that looks like a table | Sortable Table |
| One blue Start button on the new recording sheet | The next step should be obvious | Prominent Done Button |
| Balanced model preselected | Most people should not have to choose a model | Good Defaults and Smart Prefills |
| Progress card with named steps and a cancel action | Transcription takes minutes; people need to know it is working and that they can stop it | Progress Indicator, Cancelability |
| Drop zone text explains accepted formats | Say what will work before the user tries | Input Hints |

Two decisions came from accessibility readings rather than the pattern book. The label, secondary label, and blue action colors meet the WCAG 4.5:1 contrast floor on both primary and grouped surfaces in light mode and dark mode, which is why the app uses a system blue instead of the navy and gold palette I liked more. Each course and status color has a shape value (at least 3:1 for dots, stripes, folder tiles, and waveforms) and a text value (at least 4.5:1 for colored text). A 74 case unit test suite (`tests/contrast.test.js`) checks every light and dark pair against both surfaces. Every control works from the keyboard, with `Space`/`K`, `J`/`L`, `/`, `M`, and `Cmd/Ctrl+K` shortcuts plus a collapsible navigation drawer under 720 px.

## How the machine learning works

Everything below runs in the browser through [Transformers.js](https://github.com/huggingface/transformers.js). Models download once from the Hugging Face Hub and are cached by the browser.

| Step | Model | Download size (q8 wasm) | Runs in |
|---|---|---|---|
| Speech to text | `onnx-community/whisper-base` (Fast: tiny, Accurate: small) | about 80 MB (tiny 45 MB, small 253 MB) | Web Worker |
| Summary and key points | `Xenova/distilbart-cnn-6-6` | about 300 MB | Web Worker |
| Semantic search | `Xenova/all-MiniLM-L6-v2` sentence embeddings, cosine similarity in plain JavaScript | about 23 MB | Web Worker |
| Storage | IndexedDB (version 4) through `idb` | | Main thread |

Whisper, DistilBART, and MiniLM are released under open licenses, and the ONNX runtime `.wasm` files are bundled with the app so nothing fetches from a third party CDN. Hark does not fine tune or retrain anything.

Measured limits on a Mac in headless Chrome: a 52 minute recording transcribes in about 7 min 14 s with Whisper base (3.19% word error rate), summarizes in about 56 s (peak renderer memory 2.1 GB), and embeds 146 passages in 6 s. Hybrid search at cosine threshold 0.35 lifted top 3 hit rate on a 12 query lecture benchmark from 50% (keyword only) to 75% with zero false positives. Known limits: uploads cap at 2 hours to keep browser memory safe, and `distilbart-cnn-6-6` was trained on news, so it can still phrase a lecture like an article or credit a point to the wrong person the lecture did mention. Summaries of 3,000, 8,000, and 15,000 word texts came out at 105, 103, and 112 words.

## Privacy

Audio, transcripts, notes, summaries, and embeddings live in the browser's IndexedDB for the site. Nothing is sent to a server, including Hark's own hosting, which only serves static files. The only external requests are one time model downloads from the Hugging Face Hub, which are cached locally. Clearing site data deletes everything, and the Settings page shows current usage and lets you clear cached models or empty Trash.

## Class requirements

| Requirement | Where it is met |
|---|---|
| Web app built with HTML, CSS, and JavaScript | Vite 6 project, vanilla JavaScript ES modules, no UI framework |
| Uses a free or open source AI or ML model | Whisper, DistilBART, and MiniLM through Transformers.js |
| Home page | `#/` library with quick access, courses, and recent recordings |
| Transcribe page | `#/new` upload sheet, `#/transcribe/:id` progress card, and `#/recording/:id` player and transcript |
| Search page | `#/search` hybrid keyword and semantic search across lectures |
| Library pages | `#/course/:id`, `#/recordings`, `#/notes`, `#/starred`, and `#/trash` |
| About and settings pages | `#/about` privacy architecture, ML benchmarks, and shortcuts, plus `#/settings` for themes, model defaults, storage, and export |

## Run locally

Requires Node 22 or newer.

```bash
git clone https://github.com/kennethyeaher/hark.git
cd hark
npm install
npm run dev
```

Open the printed local URL. The first transcription downloads the model, so expect a short wait on first use.

```bash
npm run build      # production build to dist/
npm run preview    # serve the production build
```

## Verification

```bash
npm test           # unit tests with Vitest
npm run lint       # ESLint
npm run format     # Prettier check
```

The suite currently has **1,001 passing tests across 77 test files**, clean ESLint and Prettier runs, and a clean Vite production build.

| Area | How it is checked |
|---|---|
| Contrast and themes | 74 unit tests in `tests/contrast.test.js` checking light and dark tokens against WCAG AA |
| Transcript segmentation and timestamps | Unit tests on quiet cut windowing, phrase collapse, and Whisper segment building plus real audio benchmarks |
| Summary and search ranking | Unit tests on chunking, key point selection, cosine math, and hybrid ranking plus a 12 query lecture evaluation |
| Storage | Unit tests against `fake-indexeddb` across schema versions 1 through 4 |
| Export, settings, shortcuts, and UI | Unit tests for Markdown, plain text, SRT, ZIP archives, preferences, keyboard shortcuts, Trash, and responsive drawer |

Automated checks do not prove full accessibility conformance. A live VoiceOver pass in Safari and Chrome on macOS is still worth running by hand before final grading.

## Project structure

```
hark/
├── index.html                 # single html entry
├── vite.config.js             # base path and local onnx runtime aliases
├── eslint.config.js           # lint rules for browser, worker, and test code
├── .prettierrc                # formatting rules
├── .prettierignore
├── .gitignore
├── package.json               # scripts and dependencies
├── package-lock.json
├── public/favicon.svg         # hark icon
├── src/
│   ├── main.js                # entry point, theme init, library load, and resume
│   ├── app/                   # hash router, app shell, view store, page hooks
│   ├── audio/                 # waveform peak extraction and microphone recording
│   ├── components/            # sidebar, topbar, cards, tables, player, panels, command palette, onboarding
│   ├── data/                  # indexeddb schema (v4) and store modules
│   ├── lib/                   # dom, contrast, format, preferences, export, zip, shortcuts, sliding pills
│   ├── pages/                 # home, course, recording, search, about, settings, trash, library views
│   ├── pipeline/              # summary and semantic indexing orchestration
│   ├── player/                # audio playback, active segment sync, transcript find
│   ├── search/                # minilm worker, keyword search, cosine hybrid ranking
│   ├── styles/                # design tokens (light and dark), layout, component, empty state, and page css
│   ├── summary/               # distilbart worker, chunking, grounding, and key point extraction
│   └── transcription/         # whisper worker, audio decode, quiet cuts, job queue
├── tests/                     # 77 vitest test files mirroring src/
├── docs/
│   ├── assets/                # banner
│   ├── screenshots/           # exported figma screens and process boards
│   └── design-patterns.md     # pattern references from designing interfaces
├── .github/workflows/         # build and deploy to github pages
├── LICENSE
└── README.md
```

## Roadmap

- [x] Project setup, tokens, and the app shell
- [x] Home, course, and library views with sample data
- [x] IndexedDB storage for recordings, notes, and moments
- [x] Transcription worker with Whisper and the progress card
- [x] Recording page with player, transcript, and find in transcript
- [x] Summary and key points
- [x] Semantic search across lectures
- [x] Notes, moments, and export
- [x] Settings, dark mode, and keyboard pass
- [x] Deploy to GitHub Pages

## Source and submission

Built for INST 630 at the University of Maryland, College Park, Fall 2026. Design work lives in the [Figma file](https://www.figma.com/design/IVA3ualHLLG2oKJXf85NlL/INST360-final). Pattern references come from *Designing Interfaces*, 3rd edition, and *Don't Make Me Think, Revisited*. Accessibility targets follow WCAG 2.1 AA as covered in the course readings.

## Author

Kenneth Yeaher. MS in Human-Computer Interaction, University of Maryland. [kennethyeaher.github.io](https://kennethyeaher.github.io)

_Last updated 2026-12-18_
