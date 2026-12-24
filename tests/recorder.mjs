import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

let browser;
const baseURL = "http://127.0.0.1:3000";
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
});
after(async () => browser?.close());

async function open(t, width = 390) {
  const page = await browser.newPage({
    baseURL,
    hasTouch: width < 768,
    viewport: { width, height: 844 },
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  // Fail closed. Never request a real upload or contact Mux during a test.
  await page.route("**/api/upload", (route) => route.fulfill({ status: 503 }));
  await page.goto("/");
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  assert.equal(await page.locator('a[href="/record"]').count(), 1);
  await page.getByRole("link", { name: "Get started", exact: true }).click();
  assert.equal(await page.getByRole("link", { name: "Record", exact: true }).count(), 0);
  await page.getByText("Your camera is off.").waitFor();
  return { page, click };
}

test("mobile layout, tips, prompts and blocked permissions", async (t) => {
  const { page, click } = await open(t, 320);
  assert.equal(await page.getByRole("link", { name: "Admin" }).count(), 0);
  assert.equal((await page.request.get("/admin")).status(), 404);
  await click("Recording tips");
  await click("Got it");
  await page.getByText("Need an idea?").click();
  await click("Sports");
  await page.getByText(/Teach the captain/).waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await click("Turn on camera");
  await page.getByText(/access was blocked/).waitFor();
});

test("late permission grant after cancellation releases both tracks", async (t) => {
  const { page, click } = await open(t);
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const get = media.getUserMedia.bind(media);
    media.getUserMedia = (opts) =>
      new Promise((resolve) => {
        window.grant = async () => {
          window.stream = await get(opts);
          resolve(window.stream);
        };
      });
  });
  await click("Turn on camera");
  await click("Cancel");
  await page.evaluate(() => window.grant());
  await page.waitForFunction(() =>
    window.stream.getTracks().every((track) => track.readyState === "ended"),
  );
  await page.getByText("Your camera is off.").waitFor();
});

test("record, preserve a take, cancel setup, retry a failed PUT and confirm success", async (t) => {
  const { page, click } = await open(t);
  await click("Turn on camera");
  await click("Start recording");
  await click("Cancel countdown");
  await click("Start recording");
  await page.getByText("Stop recording").waitFor();
  // Give the headless encoder two full seconds to produce a playable clip.
  await page.getByText(/0:02 \/ 2:00/).waitFor();
  await click("Stop recording");
  const replay = page.getByLabel("Recorded video");
  await replay.waitFor();
  await checkReplay(page, 720, 960);
  const original = await replay.getAttribute("src");
  assert.match(original, /^blob:/);
  await click("Record again");
  await click("Keep video");
  assert.equal(await replay.getAttribute("src"), original);
  await page.context().setOffline(true);
  await page.getByText(/Reconnect to submit/).waitFor();
  assert(await page.getByRole("button", { name: "Submit video" }).isDisabled());
  const save = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download recording" }).click();
  const file = await save;
  assert.match(file.suggestedFilename(), /^kid-captain\.webm$/);
  const bytes = await readFile(await file.path());
  assert.equal(
    bytes.length,
    await page.evaluate(async (url) => (await (await fetch(url)).blob()).size, original),
  );
  await page.context().setOffline(false);
  await page.getByText(/Reconnect to submit/).waitFor({ state: "hidden" });
  await click("Record again");
  await click("Start retake");
  await click("Keep previous take");
  assert.equal(await replay.getAttribute("src"), original);
  await click("Submit video");
  await page.getByText(/couldn’t confirm/).waitFor();

  let release;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/upload",
    async (route) => {
      await hold;
      await route.abort();
    },
    { times: 1 },
  );
  const setup = page.waitForRequest("**/api/upload");
  await click("Submit video");
  await setup;
  await click("Cancel upload");
  await page.getByText(/Upload canceled/).waitFor();
  release();

  const uploadUrl = "https://upload.invalid/test";
  await page.route("**/api/upload", (route) => route.fulfill({ json: { uploadUrl } }));
  const ranges = [];
  const offset = Math.floor(bytes.length / 2);
  let suffix;
  await page.route(uploadUrl, (route) => {
    const req = route.request();
    const range = req.headers()["content-range"];
    ranges.push(range);
    if (ranges.length === 3) suffix = req.postDataBuffer();
    return route.fulfill({
      status: ranges.length === 1 ? 500 : ranges.length === 2 ? 308 : 200,
      headers: {
        "access-control-allow-origin": baseURL,
        "access-control-expose-headers": "Range",
        ...(ranges.length === 2 ? { Range: "bytes=0-" + (offset - 1) } : {}),
      },
    });
  });
  await click("Submit video");
  await page.waitForURL("**/thanks");
  const total = bytes.length;
  assert.deepEqual(ranges, [
    `bytes 0-${total - 1}/${total}`,
    `bytes */${total}`,
    `bytes ${offset}-${total - 1}/${total}`,
  ]);
  assert(suffix?.equals(bytes.subarray(offset)), "Resumed bytes must match the saved clip");
});

test("elapsed time limit automatically ends a desktop recording", async (t) => {
  const { page, click } = await open(t, 1366);
  await click("Turn on camera");
  await click("Start recording");
  await page.getByText(/0:02 \/ 2:00/).waitFor();
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 120000;
  });
  await page.getByText("Submit video", { exact: true }).waitFor();
  await checkReplay(page, 1280, 720);
});

test("a failed camera restart preserves the replay and leaving warns the user", async (t) => {
  const { page, click } = await open(t);
  await click("Turn on camera");
  await click("Start recording");
  await page.getByText(/0:02 \/ 2:00/).waitFor();
  await click("Stop recording");
  const replay = page.getByLabel("Recorded video");
  await replay.waitFor();
  const original = await replay.getAttribute("src");
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Busy", "NotReadableError");
    };
  });
  await click("Record again");
  await click("Start retake");
  await page.getByText(/another app/).waitFor();
  assert.equal(await replay.getAttribute("src"), original);
  const warning = page.waitForEvent("dialog");
  const back = page.goBack().catch(() => null);
  const dialog = await warning;
  await dialog.dismiss();
  await back;
  assert.equal(dialog.type(), "beforeunload");
  assert.equal(page.url(), baseURL + "/record");
});

test("mic activity and mute warning, front/rear switching and fallback", async (t) => {
  const { page, click } = await open(t);
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const get = media.getUserMedia.bind(media);
    media.enumerateDevices = async () => [{ kind: "videoinput" }, { kind: "videoinput" }];
    window.tracks = [];
    window.requested = [];
    media.getUserMedia = async (opts) => {
      const mode = opts.video.facingMode;
      window.requested.push(mode);
      if (window.failSwitch && mode.exact) throw new DOMException("Unavailable", "NotFoundError");
      const stream = await get({ ...opts, video: true });
      const video = stream.getVideoTracks()[0];
      video.getSettings = () => ({ facingMode: mode.exact || mode.ideal });
      window.tracks.push(stream.getTracks());
      window.mic = stream.getAudioTracks()[0];
      return stream;
    };
  });
  await click("Turn on camera");
  await page.getByText("Sound detected").waitFor();
  await page.evaluate(() => {
    window.mic.enabled = false;
  });
  await page.getByText(/Microphone muted/).waitFor();
  await click("Switch camera");
  await page.getByRole("button", { name: "Start recording" }).waitFor();
  assert(await page.evaluate(() => window.tracks[0].every((track) => track.readyState === "ended")));
  assert.equal(await page.evaluate(() => window.requested[1].exact), "environment");
  assert(!(await page.getByLabel("Camera preview").getAttribute("class")).includes("-scale-x-100"));
  await click("Switch camera");
  await page.getByRole("button", { name: "Start recording" }).waitFor();
  assert.equal(await page.evaluate(() => window.requested[2].exact), "user");
  await page.evaluate(() => {
    window.failSwitch = true;
  });
  await click("Switch camera");
  await page.getByText(/previous camera is back/).waitFor();
  await click("Turn off camera");
  assert(await page.evaluate(() => window.tracks.flat().every((track) => track.readyState === "ended")));
  assert.equal(await page.getByRole("meter").count(), 0);
});

test("offline mid-transfer resumes on the same URL after a confirmed chunk", async (t) => {
  const { page, click } = await open(t);
  // Add trailing test bytes so even a short clip spans several requests.
  await page.evaluate(() => {
    const NativeBlob = Blob;
    window.Blob = class extends NativeBlob {
      constructor(parts, opts) {
        super(opts?.type?.startsWith("video/") ? [...parts, new Uint8Array(4500000)] : parts, opts);
      }
    };
  });
  await click("Turn on camera");
  await click("Start recording");
  await page.getByText(/0:02 \/ 2:00/).waitFor();
  await click("Stop recording");
  const url = "https://upload.invalid/chunks";
  let sessions = 0;
  await page.route("**/api/upload", (route) => {
    sessions++;
    return route.fulfill({ json: { uploadUrl: url } });
  });
  const ranges = [];
  const chunk = 2 * 1024 * 1024;
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    const range = route.request().headers()["content-range"];
    ranges.push(range);
    if (ranges.length === 2) {
      await pending;
      return route.abort();
    }
    const final = ranges.length === 5;
    const accepted = ranges.length === 4 ? 2 * chunk : chunk;
    return route.fulfill({
      status: final ? 200 : 308,
      headers: {
        "access-control-allow-origin": baseURL,
        "access-control-expose-headers": "Range",
        Range: "bytes=0-" + (accepted - 1),
      },
    });
  });
  const second = page.waitForRequest(
    (r) => r.url() === url && r.headers()["content-range"]?.startsWith("bytes " + chunk + "-"),
  );
  await click("Submit video");
  await second;
  await page.context().setOffline(true);
  await page.getByText(/Upload will resume/).waitFor();
  release();
  await page.context().setOffline(false);
  await page.waitForURL("**/thanks");
  const total = Number(ranges[0].split("/")[1]);
  assert.equal(sessions, 1);
  assert.deepEqual(ranges, [
    `bytes 0-${chunk - 1}/${total}`,
    `bytes ${chunk}-${2 * chunk - 1}/${total}`,
    `bytes */${total}`,
    `bytes ${chunk}-${2 * chunk - 1}/${total}`,
    `bytes ${2 * chunk}-${total - 1}/${total}`,
  ]);
});

test("existing video validates before replacement, needs no camera and submits the original bytes", async (t) => {
  const { page, click } = await open(t);
  // Make a saved WebM using Chromium's fake devices, then deny all camera requests.
  const saved = await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
    const result = new Promise((resolve) => {
      recorder.ondataavailable = (e) => resolve(e.data);
    });
    recorder.start();
    setTimeout(() => recorder.stop(), 2000);
    const blob = await result;
    stream.getTracks().forEach((track) => track.stop());
    window.cameraCalls = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      window.cameraCalls++;
      throw Error("blocked");
    };
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  const clip = { name: "saved.webm", mimeType: "video/webm", buffer: Buffer.from(saved) };
  let requests = 0;
  const uploadUrl = "https://upload.invalid/import";
  await page.route("**/api/upload", (route) => {
    requests++;
    return route.fulfill({ json: { uploadUrl } });
  });
  const select = async (label, file) => {
    const opening = page.waitForEvent("filechooser");
    await click(label);
    await (await opening).setFiles(file);
    await page.getByText(/Checking video length/).waitFor({ state: "hidden" });
  };
  await select("Upload existing video", { ...clip, buffer: Buffer.from("invalid") });
  await page.getByText(/couldn’t read/).waitFor();
  await select("Upload existing video", clip);
  const replay = page.getByLabel("Recorded video");
  await replay.waitFor();
  assert.equal(await page.getByText("Download recording").count(), 0);
  const setLength = (duration) =>
    page.evaluate((n) => {
      Object.defineProperty(HTMLMediaElement.prototype, "duration", {
        configurable: true,
        get: () => n,
      });
    }, duration);
  await setLength(120);
  const original = await replay.getAttribute("src");
  await select("Choose another video", clip);
  const accepted = await replay.getAttribute("src");
  assert.notEqual(original, accepted);
  await setLength(120.001);
  await select("Choose another video", clip);
  await page.getByText(/longer than 2 minutes/).waitFor();
  assert.equal(await replay.getAttribute("src"), accepted);
  assert.equal(await page.evaluate(() => window.cameraCalls), 0);
  assert.equal(requests, 0);
  let sent;
  await page.route(uploadUrl, (route) => {
    sent = route.request().postDataBuffer();
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": baseURL } });
  });
  await click("Submit video");
  await page.waitForURL("**/thanks");
  assert.equal(requests, 1);
  assert(sent?.equals(clip.buffer));
});

async function checkReplay(page, width, height) {
  await page.waitForFunction(() => document.querySelector("video[controls]").videoWidth > 0);
  const saved = await page.getByLabel("Recorded video").evaluate((v) => [v.videoWidth, v.videoHeight]);
  assert.deepEqual(saved, [width, height]);
  await checkFrame(page, "Recorded video", width / height);
}

async function checkFrame(page, label, ratio) {
  const box = await page.getByLabel(label).boundingBox();
  assert(Math.abs(box.width / box.height - ratio) < 0.01, JSON.stringify(box));
}

for (const portrait of [true, false]) {
  test(
    "touch camera locks " + (portrait ? "portrait" : "landscape") + " through rotation and replay",
    async (t) => {
      const { page, click } = await open(t);
      const tall = { width: 390, height: 844 };
      const wide = { width: 844, height: 390 };
      await click("Turn on camera");
      await page.getByText("Start recording", { exact: true }).waitFor();
      await checkFrame(page, "Camera preview", 3 / 4);
      await page.setViewportSize(wide);
      await checkFrame(page, "Camera preview", 16 / 9);
      await click("Start recording");
      if (portrait) await page.setViewportSize(tall);
      await page.getByText("Stop recording", { exact: true }).waitFor();
      await page.setViewportSize(portrait ? wide : tall);
      await checkFrame(page, "Camera preview", portrait ? 3 / 4 : 16 / 9);
      await page.getByText(/0:02 \/ 2:00/).waitFor();
      await click("Stop recording");
      await checkReplay(page, portrait ? 720 : 1280, portrait ? 960 : 720);
    },
  );
}
