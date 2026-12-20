import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Env must be set before the module under test loads.
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "chatify-uploads-"));
process.env.LOCAL_UPLOAD_DIR = tmp;
process.env.UPLOADS_BUCKET = "test-bucket";
process.env.STORAGE_DRIVER = "local";

const { parseImage, uploadImage, readImage, ImageError, MAX_IMAGE_BYTES, _setS3ClientForTests } = await import("../src/lib/storage.js");
const { ENV } = await import("../src/lib/env.js");

// Only the signature bytes matter to the check.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
const uri = (type, buf) => `data:${type};base64,${buf.toString("base64")}`;

beforeEach(() => { ENV.STORAGE_DRIVER = "local"; });
afterEach(() => _setS3ClientForTests(undefined));

test("accepts a PNG data URI", () => {
  const r = parseImage(uri("image/png", PNG));
  assert.equal(r.ext, "png");
  assert.equal(r.contentType, "image/png");
});

test("rejects things that are not a data URI", () => {
  assert.throws(() => parseImage("https://example.com/a.png"), ImageError);
  assert.throws(() => parseImage(undefined), ImageError);
});

test("rejects types that are not allowed (SVG can carry scripts)", () => {
  assert.throws(() => parseImage(uri("image/svg+xml", Buffer.from("<svg/>"))), /Only PNG/);
});

test("rejects a file whose bytes do not match its declared type", () => {
  assert.throws(() => parseImage(uri("image/png", Buffer.from("<html>not an image</html>"))), /does not match/);
});

test("rejects images over 5 MB", () => {
  const big = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES)]);
  assert.throws(() => parseImage(uri("image/png", big)), /larger than 5 MB/);
});

test("local driver writes the file and returns an /uploads path", async () => {
  const url = await uploadImage(uri("image/png", PNG));
  assert.match(url, /^\/uploads\/[0-9a-f-]{36}\.png$/);
  const saved = await fs.readFile(path.join(tmp, path.basename(url)));
  assert.ok(saved.equals(PNG));
});

test("s3 driver sends a PutObject with the right bucket, key and type", async () => {
  ENV.STORAGE_DRIVER = "s3";
  const sent = [];
  _setS3ClientForTests({ send: async (cmd) => sent.push(cmd) });

  const url = await uploadImage(uri("image/png", PNG));

  assert.equal(sent.length, 1);
  const input = sent[0].input;
  assert.equal(input.Bucket, "test-bucket");
  assert.equal(input.Key, `uploads/${path.basename(url)}`); // matches the CloudFront /uploads/* path
  assert.equal(input.ContentType, "image/png");
  assert.match(input.CacheControl, /immutable/);
  assert.match(url, /^\/uploads\//);
});

test("readImage returns the stored bytes with a type taken from the file extension", async () => {
  ENV.STORAGE_DRIVER = "s3";
  const sent = [];
  _setS3ClientForTests({ send: async (cmd) => (sent.push(cmd), { Body: "stream", ContentType: "text/html" }) });

  const name = "0b7a6c1e-2c1d-4d0e-9f77-3f3f2d6a1b11.png";
  const image = await readImage(name);

  assert.deepEqual(image, { body: "stream", contentType: "image/png" }); // not the stored, untrusted type
  assert.equal(sent[0].input.Key, `uploads/${name}`);
  assert.equal(sent[0].input.Bucket, "test-bucket");
});

test("readImage refuses names that are not our generated file names", async () => {
  const sent = [];
  _setS3ClientForTests({ send: async (cmd) => sent.push(cmd) });

  for (const bad of ["../secret.png", "uploads/x.png", "0b7a6c1e-2c1d-4d0e-9f77-3f3f2d6a1b11.svg", "photo.png", ""]) {
    assert.equal(await readImage(bad), null, bad);
  }
  assert.equal(sent.length, 0, "S3 was never called");
});

test("readImage returns null for a missing object and rethrows other errors", async () => {
  const name = "0b7a6c1e-2c1d-4d0e-9f77-3f3f2d6a1b11.jpg";

  _setS3ClientForTests({ send: async () => { throw Object.assign(new Error("gone"), { name: "NoSuchKey" }); } });
  assert.equal(await readImage(name), null);

  _setS3ClientForTests({ send: async () => { throw Object.assign(new Error("denied"), { name: "AccessDenied" }); } });
  await assert.rejects(() => readImage(name), /denied/);
});
