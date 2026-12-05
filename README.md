# Poké Atlas — Interactive 3D Pokémon Field Guide

An interactive 3D natural-history field guide for Pokémon, styled like a warm sandstone museum specimen plate. Drag, flick, spin, and zoom real textured 3D Pokémon models (`.glb` with Draco & WebP compression) powered by Three.js r170, switch between Day and Dusk lighting, toggle Shiny variants, and look up any Pokémon from the National Pokédex live.

## Project Structure

No build step or bundler is required—just native HTML, CSS, and ES modules:

```
.
├── index.html      # Markup, Google Fonts, Three.js CDN import map, inline SVG icon sprite
├── styles.css      # Design tokens (Day & Dusk), museum-plate layout, transitions & responsive CSS
├── js/
│   ├── data.js     # Curated Pokémon entries, sidebar sections, generation years & asset URLs
│   ├── viewer.js   # Three.js r170 3D scene, shifted principal-point camera, GLB loader & physics
│   ├── search.js   # Local specimen filter + live PokéAPI & 3D Archive lookup
│   └── app.js      # UI state, tabs, catalogue card rendering, toolbar & keyboard shortcuts
└── README.md
```

## Editing & Customizing

- **Add or edit curated Pokémon:** Edit `SPECIMENS` and `SECTIONS` in `js/data.js`.
- **Change colors or typography:** Edit the CSS custom properties in `:root` and `.hero[data-light="dusk"]` inside `styles.css`.
- **Tune 3D lighting or camera feel:** Adjust `LIGHTS`, `measure()`, or the physics easing rates in `js/viewer.js`.

## Running Locally

Serve the repository folder with any static HTTP server (required for ES modules):

```bash
python3 -m http.server 4173
```

Or deploy directly with **GitHub Pages** from the `main` branch root.

## Controls

| Action | Control |
|---|---|
| Rotate specimen | Drag or `← → ↑ ↓` |
| Zoom in / out | Scroll, pinch, toolbar, or `+ / -` |
| Reset camera | Double-click or `0` |
| Focus / expanded plate | Expand button or `F` / `Esc` |
| Day / Dusk lighting | Sun button or `D` |
| Shiny 3D variant | Star button or `S` |
| Load any Pokémon | Type a name or `#number` in search and press `Enter` |
