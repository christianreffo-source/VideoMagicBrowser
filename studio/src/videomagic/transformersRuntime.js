// VideoMagic — Transformers.js fetches its ONNX engine from a public CDN unless
// told otherwise. Use the copy shipped with this site: same version, no third
// party, and cached by the service worker along with the models.
let paths;
export async function setBundledRuntime(env) {
  paths ??= Promise.all([
    import("../../node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs?url"),
    import("../../node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url"),
  ]);
  const [{ default: mjs }, { default: wasm }] = await paths;
  env.backends.onnx.wasm.wasmPaths = { mjs, wasm };
}
