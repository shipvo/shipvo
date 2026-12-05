// Built the way a user builds: `SHIPVO_DESKTOP=1 vite build`. The plugin is imported by a relative path because this
// fixture lives inside the @shipvo/desktop package; an app would write `import shipvoDesktop from "@shipvo/desktop/vite"`.
import { defineConfig } from "vite";
import shipvoDesktop from "../../vite.mjs";

export default defineConfig({ plugins: [shipvoDesktop()], build: { minify: false } });
