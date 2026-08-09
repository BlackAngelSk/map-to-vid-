# 🗺️ Map-to-Video — Animated Frontline Map Timelapse Generator

Convert time-series geospatial data (GeoJSON) into high-quality animated map timelapse videos (MP4), similar to War Mapper style.

## Features

- **🖥️ Web UI** — Full browser-based interface for configuring and rendering projects
- **OSM Base Map Tiles** — Automatically fetches and composites OpenStreetMap tiles for the viewport
- **GeoJSON Polygon Rendering** — Styled semi-transparent polygon overlays with configurable fill/stroke
- **Smooth Interpolation** — Polygon shapes morph smoothly between timeline frames using vertex resampling and easing
- **Viewport Culling** — Off-screen features are skipped for faster rendering
- **Date/Time HUD Overlay** — Bold white text with dark backdrop panel, auto-scaling to resolution
- **FFmpeg H.264 Encoding** — Outputs web-optimized MP4 (faststart, no audio)
- **Tile Caching** — Fetched tiles are cached locally to avoid re-downloading on subsequent runs
- **Project Save/Load** — Save and load project configurations
- **File Management** — Upload, manage, and delete GeoJSON files and rendered videos

## Quick Start

```bash
# Install dependencies
npm install

# Launch the web UI (recommended)
npm run ui
# Then open http://localhost:3000

# Or use the CLI directly
npx tsx src/index.ts sample/config.json output/demo.mp4
```

## Usage

```bash
npx tsx src/index.ts <config.json> [output.mp4]
```

If no output path is specified, the video is saved to `output/<project_title>.mp4`.

## Web UI

Launch the browser-based interface:

```bash
npm run ui
# → Open http://localhost:3000
```

The UI provides:

| Panel | What it does |
|---|---|
| **Project Settings** | Title, resolution, frame rate, map center/zoom, seconds-per-day |
| **Layers** | Add/remove layers with color pickers, opacity sliders, stroke width |
| **Timeline** | Add/remove days, upload GeoJSON files, assign files to each day |
| **Render** | Click ▶ Render to start, live progress bar with frame count/FPS/ETA |
| **Video Result** | Inline video preview + download button when render completes |
| **Previous Renders** | List of all rendered videos with size, preview, download, delete |

## Configuration Schema

```json
{
  "project_title": "Frontline Update - Regional Focus",
  "resolution": "1920x1080",
  "frame_rate": 30,
  "seconds_per_day": 1.5,
  "map_center": [50.29, 36.93],
  "zoom_level": 11,
  "layers": [
    {
      "layer_id": "controlled_area",
      "fill_color": "#9B2C2C",
      "opacity": 0.6,
      "stroke_color": "#E53E3E",
      "stroke_width": 2
    }
  ],
  "timeline": [
    {
      "date": "2026-05-01",
      "date_display": "1 MAY",
      "time_display": "24:00:00",
      "geojson_url": "path/to/day1.geojson"
    }
  ]
}
```

### Config Fields

| Field | Type | Description |
|---|---|---|
| `project_title` | string | Title shown on the overlay |
| `resolution` | string | `WIDTHxHEIGHT` (e.g. `1920x1080`, `1080x1920` for vertical) |
| `frame_rate` | number | Output video FPS (30 or 60 recommended) |
| `seconds_per_day` | number | Duration of each day-to-day transition in seconds |
| `map_center` | `[lat, lng]` | Center coordinates of the map viewport |
| `zoom_level` | number | OSM zoom level (1–20) |
| `layers` | array | Layer rendering styles (see below) |
| `timeline` | array | Ordered list of timeline entries with GeoJSON sources |

### Layer Config

| Field | Type | Description |
|---|---|---|
| `layer_id` | string | Must match GeoJSON `properties.status` or feature group |
| `fill_color` | string | Hex color for polygon fill |
| `opacity` | number | Fill opacity (0–1) |
| `stroke_color` | string | Hex color for polygon border |
| `stroke_width` | number | Border width in pixels |

### Timeline Entry

| Field | Type | Description |
|---|---|---|
| `date` | string | ISO date string |
| `date_display` | string | Display text (e.g. `1 MAY`) |
| `time_display` | string | 24h time string (e.g. `24:00:00`) |
| `geojson_url` | string | Path to GeoJSON file (relative to working directory) |

## GeoJSON Format

Standard GeoJSON `FeatureCollection` with Polygon or MultiPolygon features:

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": { "name": "Control Zone", "status": "controlled_area" },
      "geometry": {
        "type": "Polygon",
        "coordinates": [[[lng, lat], [lng, lat], ...]]
      }
    }
  ]
}
```

## Architecture

```
src/
├── index.ts              # CLI entry point
├── config.ts             # Input schema types & validation
├── projection.ts         # Web Mercator ProjectionContext
├── tile-fetcher.ts       # OSM tile fetching with retry + caching
├── geojson-renderer.ts   # Polygon drawing with viewport culling
├── interpolator.ts       # Vertex interpolation & feature matching
├── overlay.ts            # Date/time HUD overlay
├── renderer.ts           # Master frame renderer (composes all layers)
├── encoder.ts            # FFmpeg pipe: raw pixels → H.264 MP4
└── utils.ts              # Shared helpers
```

### Rendering Pipeline

1. **Tile Fetch** — Calculate viewport tile range, fetch OSM tiles (with retry + disk cache), composite onto base canvas
2. **GeoJSON Load** — Parse all timeline GeoJSON files, extract polygon features per layer
3. **Feature Matching** — Match Day(T) features to Day(T+1) by centroid proximity (Haversine distance)
4. **Frame Loop** — For each frame:
   - Restore base map from cached pixels (`putImageData`)
   - Interpolate matched polygon vertices with easing
   - Render styled polygon overlays (with viewport culling)
   - Draw date/time HUD overlay
   - Pipe raw BGRA pixels to FFmpeg
5. **FFmpeg Encode** — H.264 MP4 output with faststart flag

## Requirements

| Dependency | Version | Notes |
|-----------|---------|-------|
| **Node.js** | ≥ 18.12 | LTS recommended |
| **FFmpeg** | ≥ 5.0 | Must be in PATH |
| **Cairo + Pango** | — | Required by `canvas` npm package |

### Installing System Dependencies

**Ubuntu / Debian:**
```bash
sudo apt update
sudo apt install -y ffmpeg libcairo2-dev libjpeg-dev libpango1.0-dev \
  libgif-dev librsvg2-dev build-essential
```

**macOS (Homebrew):**
```bash
brew install ffmpeg cairo pango libjpeg giflib librsvg
```

**Arch Linux:**
```bash
sudo pacman -S ffmpeg cairo pango libjpeg-turbo giflib librsvg
```

## Performance

- **Raw pixel pipe** — No PNG encode/decode overhead between canvas and FFmpeg
- **ProjectionContext** — Pre-computes center tile math once per frame, eliminating redundant transcendental functions across thousands of vertices
- **Viewport culling** — Off-screen polygon features are skipped entirely (bounding-box check)
- **Binary search resampling** — O(log n) segment lookup in vertex interpolation
- **Tile caching** — Subsequent renders skip network fetches
- **Pre-computed feature matching** — Centroid matching computed once per transition, reused across all frames

## License

MIT
