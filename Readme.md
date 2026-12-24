# Minimal Expense Tracker

A clean, minimal expense tracking web app with real-time **Model Context Protocol (MCP)** integration, interactive spending charts, and a smooth single-layer dark/light theme transition.

**Live Demo:** [minimalexpensetracker.vercel.app](https://minimalexpensetracker.vercel.app/)

---

## Preview

| Dark Mode (`#1F1F1F`) | Light Mode |
| :---: | :---: |
| ![Dark Theme](screenshots/dark.png) | ![Light Theme](screenshots/light.png) |

---

## Features

- **Minimal Bento UI:** Clean dark (`#1F1F1F`) and light (`#f6f6f7`) themes with a smooth, single-layer distorted-circle View Transition originating from the theme toggle button.
- **MCP Live Sync:** Connects with Claude via a remote Model Context Protocol endpoint (`/api/mcp`) and automatically polls `/api/expenses` every 10 seconds to reflect AI-logged expenses in real time.
- **Offline / Local Mode Fallback:** Seamlessly falls back to `localStorage` if the backend API is unreachable, so manual adding and deleting always works.
- **Visual Breakdown:**
  - Total spent summary & transaction count
  - Top spending category card with share percentage meter
  - Interactive SVG donut chart by category
  - Last 7 days bar chart with hover tooltips
- **Polished Micro-interactions:** Custom animated category dropdown, category filter chips, bottom pill toast validation, and staggered list animations.

---

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3 (View Transitions API, CSS Grid/Flexbox), JavaScript (ES6+)
- **Backend & Hosting:** Vercel Serverless Functions (`/api/expenses`, `/api/mcp`)
- **AI Integration:** Model Context Protocol (MCP)

---

## Getting Started

### 1. Clone the repository
```bash
git clone [https://github.com/PRATHAMTALUKDAR/Minimal-Expense-Tracker.git](https://github.com/PRATHAMTALUKDAR/Minimal-Expense-Tracker.git)
cd Minimal-Expense-Tracker