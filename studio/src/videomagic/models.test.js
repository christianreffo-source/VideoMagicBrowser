import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { directUrl, downloadFile, modelCatalog, modelSize, MUSIC_CACHE, removableFiles, REPAIR_CACHE, SHARED_CACHE } from "./models.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const catalog = modelCatalog({ gpu: true, language: "it" });
const model = (id) => catalog.find((item) => item.id === id);

test("pinned revisions and cache names match the AI workers", () => {
  const sources = ["miganRepair", "nanodet", "slimsam", "ai-music", "vocal-separation"].map((name) => read(`../workers/${name}.worker.js`)).join()
    + ["../config/faceSwap.js", "../config/voiceModels.js", "./italianVoices.js", "../config/joyVasa.js", "../config/livePortrait.js", "../lib/personOutlineAnalysis.js", "../config/models.js", "../config/audioProcessingModels.js", "../config/sileroVad.js", "../lib/rifeModelSources.js"].map(read).join()
    + read("../../public/model-cache-sw.js");
  for (const { files } of catalog) for (const { id, voiceFile } of files) {
    if (voiceFile) continue;
    const [owner, repository, revision] = id.split("/");
    assert.ok(sources.includes(revision), id);
    assert.ok(sources.includes(repository), `${owner}/${repository}`);
  }
  assert.ok(read("../workers/ai-music.worker.js").includes(`MODEL_CACHE_NAME = "${MUSIC_CACHE}"`));
  assert.ok(read("../workers/miganRepair.worker.js").includes(`CACHE_NAME = "${REPAIR_CACHE}"`));
});

test("updating the service worker keeps every model cache", () => {
  const worker = read("../../public/model-cache-sw.js");
  assert.ok(worker.includes(`MODEL_CACHE_NAME = "${SHARED_CACHE}"`));
  for (const name of [MUSIC_CACHE, REPAIR_CACHE, "timeline-studio-caption-fonts-v1"]) assert.ok(worker.includes(`"${name}"`), name);
});

test("the catalog follows GPU and language, with unique files", () => {
  assert.ok(modelSize(model("person")) > modelSize(modelCatalog({ gpu: false, language: "it" }).find(({ id }) => id === "person")));
  assert.equal(model("voice").files[0].voiceFile, "it_IT-riccardo-x_low.onnx");
  assert.equal(modelCatalog({ gpu: true, language: "en" }).some(({ id }) => id === "voice"), false);
  for (const { files } of catalog) assert.equal(new Set(files.map(({ id }) => id)).size, files.length);
});

test("removing a model keeps files another one needs", () => {
  const kept = removableFiles(model("depth"), catalog, { avatar: { status: "ready" } });
  assert.equal(kept.length, model("depth").files.length - 1);
  assert.equal(removableFiles(model("depth"), catalog, {}).length, model("depth").files.length);
});

test("downloads retry truncated files and report the full size", async () => {
  const entry = { id: "x", size: 4, urls: () => ["https://a.example/x", "https://b.example/x"] };
  const bodies = [new Uint8Array(2), new Uint8Array(4)];
  const asked = [];
  let saved = 0;
  let last = 0;
  await downloadFile(entry, {
    fetchModel: async (urls) => { asked.push(urls[0]); return { response: new Response(bodies.shift()) }; },
    save: async (_, stream) => { saved = (await new Response(stream).arrayBuffer()).byteLength; },
    onBytes: (bytes) => { last = bytes; },
  });
  assert.deepEqual(asked, [directUrl("https://a.example/x"), directUrl("https://b.example/x")]);
  assert.equal(saved, 4);
  assert.equal(last, 4);
});

test("a cancelled download stops without retrying", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(downloadFile({ id: "x", size: 1, urls: () => [] }, { signal: controller.signal, fetchModel: () => assert.fail("fetched") }), { name: "AbortError" });
});
