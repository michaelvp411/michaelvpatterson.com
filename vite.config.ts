import { defineConfig } from "vite";
import { content } from "./src/content.ts";
import { renderBody, renderHead } from "./src/render.ts";

// Static HTML from the data file: the page must work with JavaScript off.
export default defineConfig({
  plugins: [
    {
      name: "render-content",
      transformIndexHtml: (html) =>
        html.replace("<!--head-->", renderHead(content)).replace("<!--body-->", renderBody(content)),
    },
  ],
});
