# AWOO: the wolf game

An autonomous wolf pack simulation and survival colony game built with HTML5 Canvas, Web Audio, and vanilla JavaScript.

**Play Online (GitHub Pages):** https://juicepup.github.io/awoo-sim/ *(once GitHub Pages is enabled for `main` / `/ (root)`)*

---

## Features

- **Autonomous Pack AI & 4-Axis Personalities** — Customize or breed wolves across **Bravery**, **Empathy**, **Intellect**, and **Sociability**. Watch them forage, craft, warm by the fire, care for injured packmates, and share live inner thoughts—or take direct control with Quick Orders.
- **Tactical Pack Hunting & Roaming Wildlife** — Organize 1–4 wolf hunting parties with automatic **Tracker**, **Flanker**, and **Striker** roles against Small Game (Rabbits, Grouse), Herd Hunts (Timber Stags), and Big Game / Boss Prey (Wild Boars, Mutated Elk, Dire Bears). Haul carcasses home before rival scavengers arrive.
- **Den & Camp Building Mode** — Place and upgrade structures (Lv 1–3) on the clearing grid:
  - **Communal Firepit & Moss Beds** — Warmth in Winter, faster Energy recovery, and social hub.
  - **Reinforced Medical Nest** — Accelerates limb healing, blocks infections, and stabilizes bleeding.
  - **Tinkering Workshop** — Unlocks Weather Cloaks, Bone Armor, Carved Prosthetics, and Mutagenic Elixirs.
  - **Watchtower / Border Totem** — Early raid alerts and guard duty.
  - **Root Cellar** & **Smokehouse** — Expands food capacity, stops Heatwave spoilage, and cures Raw Meat into non-perishable Smoked Jerky.
- **Organic Courtship, Rival Romances & Family Tree** — Wolves form friendships, crushes, and lifelong mates naturally through compatibility and shared tasks—or pursue forbidden border romances with neighboring packs (**Redfang Raiders**, **Mossglow Collective**, **Frostbound Exiles**) for cross-pack hybrid pups and diplomatic events.
- **Limb-Specific Trauma & Mutations** — Separate HP for Head, Torso, Front Legs, and Back Legs, with Bleeding, Limping, Infection, Concussion, Frostbite, Scars, Carved Prosthetics, and heritable mutations.
- **Seasons, Weather & Seasonal World Events** — Survive Spring growth, Summer Heatwaves, Autumn raids, and Winter Blizzards alongside rare world events like **Great Migrations**, **Rival Hunting Tournaments**, **Moonlight Herb Blooms**, and **Blood-Moon Howls**.
- **Multilingual UI** — Switch live between **English (`EN`)**, **Español (`ES`)**, **Français (`FR`)**, **Deutsch (`DE`)**, **Português (`PT`)**, and **日本語 (`JA`)**.
- **Browser Saves & JSON Export** — Save locally or export/import full colony snapshots including buildings, weather, and multi-generation lineage.

## Controls

- **Click Wolf / Station / Prey:** Inspect needs, relationships, thoughts, health, or upgrade buildings
- **`Space`:** Pause / Resume
- **`1` – `4`:** Simulation speed (`1x`, `2x`, `4x`, `8x`)
- **`Esc`:** Exit Build mode, close modals, or reset camera focus
- **Double-click Canvas:** Reset camera view

## Running Locally

Because `index.html` is self-contained, you can open `index.html` directly in any modern browser, or run the local dev server:

```bash
npm install
npm run dev
```
