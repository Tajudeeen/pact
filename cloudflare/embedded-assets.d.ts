// The asset generator writes the JSON at build time. Wrangler still requires
// that file when bundling the Worker.
declare module "*assets.generated.json" {
  const assets: Record<string, { content: string; type: string }>;
  export default assets;
}
