import path from "node:path";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * The app imports SVGs as React components (@svgr/webpack in next.config.ts). Vite would
 * turn them into URL strings instead, and rendering one throws InvalidCharacterError.
 * In tests every .svg import becomes a plain <svg> component.
 */
const svgComponentStub: Plugin = {
  name: "svg-component-stub",
  enforce: "pre",
  load(id) {
    if (!id.split("?")[0].endsWith(".svg")) return null;
    return [
      'import { createElement, forwardRef } from "react";',
      'const Svg = forwardRef((props, ref) => createElement("svg", { ...props, ref }));',
      "export const ReactComponent = Svg;",
      "export default Svg;",
    ].join("\n");
  },
};

export default defineConfig({
  plugins: [svgComponentStub],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
