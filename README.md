# DO Droplet Manager

A small desktop GUI for managing DigitalOcean Droplets. It uses Flask for the
local API, PyWebView for the desktop window, and `pydo` for DigitalOcean API
calls.

## Features

- Connect with a DigitalOcean Personal Access Token
- Create Droplets with region, size, image, SSH key, backups, monitoring, IPv6,
  and user-data options
- Load previous create configurations
- List existing Droplets
- Copy Droplet IP addresses
- Restart a specific Droplet
- Delete a specific Droplet

## Requirements

- Python 3.11+
- A DigitalOcean Personal Access Token with Droplet permissions
- Windows for the packaged `.exe` build

## Run From Source

Install dependencies:

```powershell
uv sync
```

Run the app:

```powershell
uv run python -m dodropletmanager
```

The desktop window opens and connects to the local Flask server on
`http://127.0.0.1:5050`.

## Token Setup

You can paste your token in the app when it starts.

Optional local `.env` file:

```env
DO_TOKEN=dop_v1_your_token_here
```

`.env` files are ignored by git. Do not commit or share tokens.

## Build Windows EXE

```powershell
uv run pyinstaller "DO Droplet Manager.spec" --noconfirm
```

Built app:

```text
dist/DO Droplet Manager.exe
```

If you want token auto-load for a local build, place a `.env` beside the exe.
Do not distribute that `.env` file.
