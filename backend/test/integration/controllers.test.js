import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import jwt from "jsonwebtoken";
import { MONGO, quietLogs, skip, useTestEnv } from "./guard.js";

const PNG =
  "data:image/png;base64," +
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]).toString("base64");

// Minimal stand-ins for Express request/response objects
const makeRes = () => {
  const r = { code: 200, cookies: {} };
  r.status = (c) => ((r.code = c), r);
  r.json = (b) => ((r.body = b), r);
  r.cookie = (name, value) => ((r.cookies[name] = value), r);
  return r;
};

describe("controllers and middleware", { skip }, () => {
  let mongoose, User, redis, auth, messages, protectRoute, uploadDir, alice, bob;

  before(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "chatify-it-"));
    quietLogs();
    useTestEnv({ LOCAL_UPLOAD_DIR: uploadDir });

    mongoose = (await import("mongoose")).default;
    await mongoose.connect(MONGO);
    await mongoose.connection.dropDatabase();

    User = (await import("../../src/models/User.js")).default;
    redis = (await import("../../src/lib/redis.js")).default;
    await redis.flushdb();
    auth = await import("../../src/controllers/auth.controller.js");
    messages = await import("../../src/controllers/message.controller.js");
    ({ protectRoute } = await import("../../src/middleware/auth.middleware.js"));
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await redis.flushdb();
    await mongoose.disconnect();
    await fs.rm(uploadDir, { recursive: true, force: true });
  });

  test("signup rejects bad input", async () => {
    const cases = [
      [{}, /required/],
      [{ fullName: "A", email: "a@test.dev", password: "123" }, /at least 6/],
      [{ fullName: "A", email: "not-an-email", password: "secret123" }, /Invalid email/],
    ];
    for (const [body, message] of cases) {
      const r = makeRes();
      await auth.signup({ body }, r);
      assert.equal(r.code, 400);
      assert.match(r.body.message, message);
    }
  });

  test("signup creates users, hashes the password and sets the login cookie", async () => {
    const a = makeRes();
    await auth.signup({ body: { fullName: "Alice", email: "alice@test.dev", password: "secret123" } }, a);
    assert.equal(a.code, 201);
    assert.ok(a.cookies.jwt, "login cookie is set");

    const b = makeRes();
    await auth.signup({ body: { fullName: "Bob", email: "bob@test.dev", password: "secret123" } }, b);
    assert.equal(b.code, 201);

    alice = await User.findOne({ email: "alice@test.dev" });
    bob = await User.findOne({ email: "bob@test.dev" });
    assert.notEqual(alice.password, "secret123");

    const dup = makeRes();
    await auth.signup({ body: { fullName: "Alice 2", email: "alice@test.dev", password: "secret123" } }, dup);
    assert.equal(dup.code, 400);
    assert.match(dup.body.message, /already exists/);
  });

  test("login checks credentials and logout clears the cookie", async () => {
    const ok = makeRes();
    await auth.login({ body: { email: "alice@test.dev", password: "secret123" } }, ok);
    assert.equal(ok.code, 200);
    assert.ok(ok.cookies.jwt);

    for (const body of [{ email: "alice@test.dev", password: "wrong-pass" }, { email: "nobody@test.dev", password: "secret123" }]) {
      const r = makeRes();
      await auth.login({ body }, r);
      assert.equal(r.code, 400);
      assert.equal(r.body.message, "Invalid credentials");
    }

    const missing = makeRes();
    await auth.login({ body: {} }, missing);
    assert.equal(missing.code, 400);

    const out = makeRes();
    auth.logout({}, out);
    assert.equal(out.cookies.jwt, "");
  });

  test("protectRoute accepts a valid token and rejects the rest", async () => {
    const token = (userId, secret = "test-secret") => jwt.sign({ userId }, secret);
    const run = async (jwtCookie) => {
      const req = { cookies: { jwt: jwtCookie } };
      const r = makeRes();
      let called = false;
      await protectRoute(req, r, () => (called = true));
      return { req, r, called };
    };

    assert.equal((await run(undefined)).r.code, 401);
    assert.equal((await run("garbage")).r.code, 500);
    assert.equal((await run(token(new mongoose.Types.ObjectId()))).r.code, 404);

    const good = await run(token(alice._id));
    assert.ok(good.called);
    assert.equal(good.req.user.email, "alice@test.dev");
  });

  test("contacts list is refreshed when someone signs up", async () => {
    const first = makeRes();
    await messages.getAllContacts({ user: alice }, first);
    assert.deepEqual(first.body.map((u) => u.fullName).sort(), ["Bob"]);

    await auth.signup({ body: { fullName: "Carol", email: "carol@test.dev", password: "secret123" } }, makeRes());

    const second = makeRes();
    await messages.getAllContacts({ user: alice }, second);
    assert.deepEqual(second.body.map((u) => u.fullName).sort(), ["Bob", "Carol"]);
  });

  test("profile picture is stored, bad files are refused", async () => {
    const ok = makeRes();
    await auth.updateProfile({ body: { profilePic: PNG }, user: alice }, ok);
    assert.equal(ok.code, 200);
    assert.match(ok.body.profilePic, /^\/uploads\/[0-9a-f-]{36}\.png$/);
    assert.equal((await fs.readdir(uploadDir)).length, 1);

    const html = makeRes();
    await auth.updateProfile({ body: { profilePic: "data:image/png;base64,PGh0bWw+" }, user: alice }, html);
    assert.equal(html.code, 400);

    const svg = makeRes();
    await auth.updateProfile({ body: { profilePic: "data:image/svg+xml;base64,PHN2Zy8+" }, user: alice }, svg);
    assert.equal(svg.code, 400);

    const none = makeRes();
    await auth.updateProfile({ body: {}, user: alice }, none);
    assert.equal(none.code, 400);
  });

  test("sendMessage validates its input", async () => {
    const send = async (body, receiver, user = alice) => {
      const r = makeRes();
      await messages.sendMessage({ body, params: { id: String(receiver) }, user }, r);
      return r;
    };

    assert.equal((await send({}, bob._id)).code, 400);
    assert.equal((await send({ text: "hi" }, alice._id)).code, 400);
    assert.equal((await send({ text: "hi" }, new mongoose.Types.ObjectId())).code, 404);
    assert.equal((await send({ text: "hi" }, "not-an-id")).code, 500);
    assert.equal((await send({ image: "data:text/plain;base64,aGk=" }, bob._id)).code, 400);
  });

  test("a new message updates the chat list, even if an empty list was cached", async () => {
    const before = makeRes();
    await messages.getChatPartners({ user: bob }, before);
    assert.equal(before.body.length, 0);

    const sent = makeRes();
    await messages.sendMessage({ body: { text: "hello", image: PNG }, params: { id: String(bob._id) }, user: alice }, sent);
    assert.equal(sent.code, 201);
    assert.match(sent.body.image, /^\/uploads\//);

    const after = makeRes();
    await messages.getChatPartners({ user: bob }, after);
    assert.deepEqual(after.body.map((u) => u.fullName), ["Alice"]);
  });

  test("conversation is returned and served from cache the second time", async () => {
    const first = makeRes();
    await messages.getMessagesByUserId({ params: { id: String(alice._id) }, user: bob }, first);
    assert.equal(first.body.length, 1);
    assert.equal(first.body[0].text, "hello");

    const second = makeRes();
    await messages.getMessagesByUserId({ params: { id: String(alice._id) }, user: bob }, second);
    // compare as the client sees it: JSON (the first call returns raw ObjectIds, the cached one plain strings)
    assert.deepEqual(JSON.parse(JSON.stringify(second.body)), JSON.parse(JSON.stringify(first.body)));

    const bad = makeRes();
    await messages.getMessagesByUserId({ params: { id: "not-an-id" }, user: bob }, bad);
    assert.equal(bad.code, 500);
  });
});
