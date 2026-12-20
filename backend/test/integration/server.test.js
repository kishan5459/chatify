import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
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
});
