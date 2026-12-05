# @shipvo/desktop

A simulated desktop for Shipvo. It runs a desktop app's web build inside Windows, macOS and Linux window frames in a browser tab, draws the system UI the app asks for (file dialogs, menus, tray, notifications) as real, operable dialogs, and stands in for the Electron and Tauri APIs, so an AI agent can run and test the app with no desktop runtime.

```bash
shipvo run windows   # or: mac, linux
```

This package is being built on the `desktop-sim` branch. The design and the API are in [`docs/design/desktop-sim.md`](../../docs/design/desktop-sim.md); this README is replaced with install steps, a runnable example and the API reference when the build streams land.
