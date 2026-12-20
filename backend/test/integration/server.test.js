import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MONGO, REDIS, skip } from "./guard.js";

const waitFor = (child, text, ms = 20000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for "${text}"`)), ms);
    child.stdout.on("data", (chunk) => {
      if (String(chunk).includes(text)) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on("exit", (code) => reject(new Error(`server exited early with code ${code}`)));
  });

describe("server process", { skip }, () => {
  test("serves the health check, does not serve the frontend, and shuts down on SIGTERM", async () => {
    const port = 3055;
    const child = spawn(process.execPath, ["src/server.js"], {
      env: {
        ...process.env,
        PORT: String(port),
        MONGO_URI: MONGO,
        REDIS_URL: REDIS,
        JWT_SECRET: "test-secret",
        NODE_ENV: "development",
        STORAGE_DRIVER: "local",
        ARCJET_KEY: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    try {
      await waitFor(child, "Server running");

      const health = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { status: "ok" });

      const root = await fetch(`http://127.0.0.1:${port}/`);
      assert.equal(root.status, 404); // the React build is served by S3 + CloudFront, not Node

      const exited = new Promise((resolve) => child.on("exit", (code) => resolve(code)));
      child.kill("SIGTERM");
      assert.equal(await exited, 0);
    } finally {
      child.kill("SIGKILL");
    }
  });

  test("serves the React build with the right cache headers when SERVE_FRONTEND=true", async () => {
    const port = 3058;
    const dist = await fs.mkdtemp(path.join(os.tmpdir(), "chatify-dist-"));
    await fs.mkdir(path.join(dist, "assets"));
    await fs.writeFile(path.join(dist, "index.html"), "<html>chatify</html>");
    await fs.writeFile(path.join(dist, "assets", "app-abc123.js"), "console.log(1)");
    await fs.writeFile(path.join(dist, "avatar.png"), "png");

    const child = spawn(process.execPath, ["src/server.js"], {
      env: {
        ...process.env,
        PORT: String(port),
        MONGO_URI: MONGO,
        REDIS_URL: REDIS,
        JWT_SECRET: "test-secret",
        NODE_ENV: "development",
        STORAGE_DRIVER: "s3", // S3 mode: invalid upload names must be refused without calling AWS
        UPLOADS_BUCKET: "test-bucket",
        SERVE_FRONTEND: "true",
        FRONTEND_DIST: dist,
        ARCJET_KEY: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    try {
      await waitFor(child, "Server running");
      const base = `http://127.0.0.1:${port}`;

      const home = await fetch(`${base}/`);
      assert.equal(home.status, 200);
      assert.match(await home.text(), /chatify/);
      assert.equal(home.headers.get("cache-control"), "no-cache");

      const deepLink = await fetch(`${base}/chat/some/route`); // React Router path
      assert.equal(deepLink.status, 200);
      assert.match(await deepLink.text(), /chatify/);

      const asset = await fetch(`${base}/assets/app-abc123.js`);
      assert.match(asset.headers.get("cache-control"), /immutable/);

      const plain = await fetch(`${base}/avatar.png`);
      assert.doesNotMatch(plain.headers.get("cache-control") ?? "", /immutable/); // not content-hashed

      assert.equal((await fetch(`${base}/api/health`)).status, 200);
      assert.equal((await fetch(`${base}/uploads/..%2Fsecret.png`)).status, 404); // path trick refused
      assert.equal((await fetch(`${base}/uploads/photo.png`)).status, 404); // not one of our file names
      assert.equal((await fetch(`${base}/uploads/a/b.png`)).status, 404); // never falls through to the React app
      const exited = new Promise((resolve) => child.on("exit", resolve));
      child.kill("SIGTERM"); // a clean exit lets Node write the coverage data
      await exited;
    } finally {
      child.kill("SIGKILL");
      await fs.rm(dist, { recursive: true, force: true });
    }
  });
});
