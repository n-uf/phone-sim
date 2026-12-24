import { resolve } from "node:path";
import tailwind from "tailwindcss";
import { defineConfig } from "vite";

// The playground's pages. Tailwind v3 runs only for tailwind.css (its Preflight is the unlayered reset the library's
// CSS must survive); every other page has no reset at all.
export default defineConfig({
  root: import.meta.dirname,
  css: {
    postcss: {
      plugins: [tailwind({ content: [resolve(import.meta.dirname, "tailwind.html")], corePlugins: { preflight: true } })],
    },
  },
  build: {
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, "index.html"),
        plain: resolve(import.meta.dirname, "plain.html"),
        tailwind: resolve(import.meta.dirname, "tailwind.html"),
        layered: resolve(import.meta.dirname, "layered.html"),
        edges: resolve(import.meta.dirname, "edges.html"),
        frame: resolve(import.meta.dirname, "frame.html"),
        compare: resolve(import.meta.dirname, "compare.html"),
        touch: resolve(import.meta.dirname, "touch.html"),
        "3d": resolve(import.meta.dirname, "3d.html"),
        controls: resolve(import.meta.dirname, "controls.html"),
        keyboard: resolve(import.meta.dirname, "keyboard.html"),
        framed: resolve(import.meta.dirname, "framed.html"),
      },
    },
  },
});
