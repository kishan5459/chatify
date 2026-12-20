import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import jwt from "jsonwebtoken";
import { io as connect } from "socket.io-client";
import { MONGO, quietLogs, skip, useTestEnv } from "./guard.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await wait(50);
  }
  return false;
}

// Two server processes share one Redis, like two ECS tasks behind a load balancer.
describe("socket.io across two server processes", { skip }, () => {
  let mongoose, redis, User, server, sendMessage, child, alice, bob;
  const clients = [];

  before(async () => {
    quietLogs();
    useTestEnv();
    mongoose = (await import("mongoose")).default;
    await mongoose.connect(MONGO);
    await mongoose.connection.dropDatabase();
    User = (await import("../../src/models/User.js")).default;
    redis = (await import("../../src/lib/redis.js")).default;
    await redis.flushdb();

    alice = await User.create({ fullName: "Alice", email: "alice@test.dev", password: "secret123" });
    bob = await User.create({ fullName: "Bob", email: "bob@test.dev", password: "secret123" });

    child = spawn(process.execPath, ["test-support/socket-child.js", "3057"], { env: process.env, stdio: ["ignore", "pipe", "inherit"] });
    await new Promise((resolve, reject) => {
      child.on("exit", (code) => reject(new Error(`child exited with ${code}`)));
      child.stdout.on("data", (d) => String(d).includes("CHILD_READY") && resolve());
    });

    ({ server } = await import("../../src/lib/socket.js"));
    await new Promise((resolve) => server.listen(3056, resolve));
    ({ sendMessage } = await import("../../src/controllers/message.controller.js"));
  });

  after(async () => {
    clients.forEach((c) => c.disconnect());
    child?.kill("SIGTERM");
    server?.close();
    await mongoose.connection.dropDatabase();
    await redis.flushdb();
    await mongoose.disconnect();
  });

  const login = (user, port) => {
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET);
    const socket = connect(`http://127.0.0.1:${port}`, { transports: ["websocket"], extraHeaders: { cookie: `jwt=${token}` } });
    clients.push(socket);
    return socket;
  };

  test("presence and messages reach users on a different server", async () => {
    let onlineSeenByAlice = [];
    let onlineSeenByBob = [];
    let received = null;

    const aliceSocket = login(alice, 3056); // "task 1"
    const bobSocket = login(bob, 3057); // "task 2"
    aliceSocket.on("getOnlineUsers", (ids) => (onlineSeenByAlice = ids));
    bobSocket.on("getOnlineUsers", (ids) => (onlineSeenByBob = ids));
    bobSocket.on("newMessage", (m) => (received = m));

    const both = (ids) => ids.includes(String(alice._id)) && ids.includes(String(bob._id));
    assert.ok(await until(() => both(onlineSeenByAlice)), "alice sees both users online");
    assert.ok(await until(() => both(onlineSeenByBob)), "bob sees both users online");

    const res = { status: () => res, json: () => res };
    await sendMessage({ body: { text: "across tasks" }, params: { id: String(bob._id) }, user: alice }, res);
    assert.ok(await until(() => received), "message arrives on the other task");
    assert.equal(received.text, "across tasks");

    bobSocket.disconnect();
    assert.ok(await until(() => !onlineSeenByAlice.includes(String(bob._id))), "alice sees bob go offline");
  });

  test("a socket without a valid cookie is rejected", async () => {
    const stranger = connect("http://127.0.0.1:3056", { transports: ["websocket"], reconnection: false });
    clients.push(stranger);
    const error = await new Promise((resolve) => stranger.on("connect_error", resolve));
    assert.match(error.message, /Unauthorized/);
  });
});
