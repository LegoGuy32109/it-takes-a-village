// Builds the page into dist/, which Vercel serves as static files.
import { rm } from "node:fs/promises";
import tailwind from "bun-plugin-tailwind";

await rm("dist", { recursive: true, force: true });
const result = await Bun.build({
  entrypoints: ["src/client/index.html"],
  outdir: "dist",
  minify: true,
  splitting: true,
  sourcemap: "linked",
  publicPath: "/",
  plugins: [tailwind],
});
for (const output of result.outputs) {
  console.log(`${(output.size / 1024).toFixed(1).padStart(8)} KB  ${output.path}`);
}
