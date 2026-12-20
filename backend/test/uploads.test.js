import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable, Writable } from "node:stream";

process.env.STORAGE_DRIVER = "s3";
process.env.UPLOADS_BUCKET = "test-bucket";

const { _setS3ClientForTests } = await import("../src/lib/storage.js");
const { serveUpload } = await import("../src/lib/uploads.js");

const NAME = "0b9f6a4e-1c2d-4e5f-8a7b-9c0d1e2f3a4b.png";

function fakeRes() {
  const seen = { headers: {}, status: 200, destroyed: false, body: "" };
  const res = new Writable({
    write(chunk, _enc, done) {
      seen.body += chunk;
      done();
    },
  });
  res.set = (headers) => Object.assign(seen.headers, headers);
  res.status = (code) => ((seen.status = code), res);
  res.destroy = () => ((seen.destroyed = true), res);
  return { res, seen, finished: new Promise((resolve) => res.on("finish", resolve)) };
}

test("serveUpload streams the image with long cache headers", async () => {
  _setS3ClientForTests({ send: async () => ({ Body: Readable.from(["png-bytes"]) }) });
  const { res, seen, finished } = fakeRes();
  await serveUpload({ params: { name: NAME } }, res);
  await finished;
  assert.equal(seen.body, "png-bytes");
  assert.equal(seen.headers["Content-Type"], "image/png");
  assert.match(seen.headers["Cache-Control"], /immutable/);
  assert.equal(seen.headers["X-Content-Type-Options"], "nosniff");
});

test("serveUpload answers 404 for a missing or invalid name", async () => {
  _setS3ClientForTests({ send: async () => { throw Object.assign(new Error("gone"), { name: "NoSuchKey" }); } });
  for (const name of [NAME, "../secret.png"]) {
    const { res, seen } = fakeRes();
    res.end = () => (seen.ended = true);
    await serveUpload({ params: { name } }, res);
    assert.equal(seen.status, 404, name);
  }
});

test("serveUpload answers 500 when S3 fails", async () => {
  _setS3ClientForTests({ send: async () => { throw Object.assign(new Error("denied"), { name: "AccessDenied" }); } });
  const { res, seen } = fakeRes();
  res.end = () => (seen.ended = true);
  const log = console.error;
  console.error = () => {}; // keep the test output clean
  try {
    await serveUpload({ params: { name: NAME } }, res);
  } finally {
    console.error = log;
  }
  assert.equal(seen.status, 500);
});

test("serveUpload drops the connection when the S3 stream breaks", async () => {
  const body = new Readable({ read() { this.destroy(new Error("reset")); } });
  _setS3ClientForTests({ send: async () => ({ Body: body }) });
  const { res, seen } = fakeRes();
  await serveUpload({ params: { name: NAME } }, res);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(seen.destroyed, true);
});
