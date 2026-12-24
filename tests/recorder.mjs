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
  const page = await browser.newPage({ baseURL, viewport: { width, height: 844 } });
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
  assert.equal(await page.getByRole("link", {name: "Admin"}).count(), 0);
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
  await page.getByText(/0:01 \/ 2:00/).waitFor();
  await click("Stop recording");
  const replay = page.getByLabel("Recorded video");
  await replay.waitFor();
  await page.waitForFunction(() => document.querySelector("video[controls]").videoWidth === 1280);
  const original = await replay.getAttribute("src");
  assert.match(original, /^blob:/);
  await click("Record again");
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
  const sizes = [];
  await page.route(uploadUrl, (route) => {
    const req = route.request();
    if (req.method() === "PUT") sizes.push(req.postDataBuffer().length);
    return route.fulfill({
      status: req.method() === "PUT" && sizes.length === 1 ? 500 : 200,
      headers: {
        "access-control-allow-origin": baseURL,
        "access-control-allow-methods": "PUT",
        "access-control-allow-headers": "*",
      },
    });
  });
  await click("Submit video");
  await page.getByText(/couldn’t confirm/).waitFor();
  assert.equal(await replay.getAttribute("src"), original);
  await click("Submit video");
  await page.waitForURL("**/thanks");
  assert(sizes[0] > 0);
  assert.deepEqual(sizes, [sizes[0], sizes[0]]);
});

test("elapsed time limit automatically ends a desktop recording", async (t) => {
  const { page, click } = await open(t, 1366);
  await click("Turn on camera");
  await click("Start recording");
  await page.getByText(/0:01 \/ 2:00/).waitFor();
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 120000;
  });
  await page.getByText("Submit video", { exact: true }).waitFor();
});

test("a failed camera restart preserves the replay and leaving warns the user", async (t) => {
  const { page, click } = await open(t);
  await click("Turn on camera");
  await click("Start recording");
  await page.getByText(/0:01 \/ 2:00/).waitFor();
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
