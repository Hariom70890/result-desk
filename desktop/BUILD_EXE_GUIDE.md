# Build Windows `.exe` Installer (`Result Sheet 2026-27`)

This folder packages **Result Sheet 2026-27** as a **real Windows desktop application** (`.exe` installer with Start Menu entry, Desktop icon, and proper Uninstall entry in Windows Settings → Apps — **not** a Chrome shortcut).

Your database credentials (`MONGODB_URI`, `ADMIN_PASSCODE`) remain safely on the hosted server and are **never** placed inside the `.exe`.

## 1. Set your live app URL (if needed)

Open `desktop/app-config.json` and confirm `appUrl` points to your live published URL:

```json
{
  "appName": "Result Sheet 2026-27",
  "appUrl": "https://the-result-desk.vercel.app/",
  "supportName": "Hariom Verma",
  "supportPhone": "7089008571"
}
```

## 2. Build the `.exe`

### Option A — Automatically on GitHub (no Windows PC needed)
1. Push this project to GitHub.
2. Open the **Actions** tab → **Build Windows Installer (.exe)** → **Run workflow**.
3. Download the generated files from the workflow artifacts:
   - `ResultSheet-Setup-2026-27.exe` (Full Windows Installer — installs a real desktop app)
   - `ResultSheet-Portable-2026-27.exe` (Single-file portable `.exe` — runs directly without installing)

### Option B — Build locally on a Windows PC
Requires Node.js 20+:

```bash
cd desktop
npm install
npm run dist:win
```

Output files appear in `desktop/release/`:
- `ResultSheet-Setup-2026-27.exe`
- `ResultSheet-Portable-2026-27.exe`

## 3. Connect the "Install App" button in the web app

Host `ResultSheet-Setup-2026-27.exe` in one of two ways:
- Put it inside `public/downloads/ResultSheet-Setup-2026-27.exe` and set:
  ```
  VITE_WINDOWS_INSTALLER_URL="/downloads/ResultSheet-Setup-2026-27.exe"
  ```
- **OR** upload it to a GitHub Release / Google Drive direct download / CDN and set:
  ```
  VITE_WINDOWS_INSTALLER_URL="https://github.com/<user>/<repo>/releases/latest/download/ResultSheet-Setup-2026-27.exe"
  ```

Once set, clicking **Install App** on any Windows PC downloads and installs the real `.exe` desktop app directly (no Chrome shortcut). Inside the installed desktop app, the install button hides automatically.
