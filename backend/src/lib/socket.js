import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import http from "http";
import express from "express";
import { ENV } from "./env.js";
import redis from "./redis.js";
import { socketAuthMiddleware } from "../middleware/socket.auth.middleware.js";

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: [ENV.CLIENT_URL],
    credentials: true,
  },
});

// Redis adapter: every task publishes its socket events to Redis, so a message sent on
// one ECS task reaches users whose socket is connected to another task. Without it each
// task would only know about its own users, and running 2+ tasks would lose messages.
const pubClient = redis.duplicate();
const subClient = redis.duplicate();
pubClient.on("error", (err) => console.error("Socket.io Redis pub error:", err.message));
subClient.on("error", (err) => console.error("Socket.io Redis sub error:", err.message));
io.adapter(createAdapter(pubClient, subClient));

// apply authentication middleware to all socket connections
io.use(socketAuthMiddleware);

// Tell every connected client who is online. fetchSockets() asks all tasks, not just this one.
async function broadcastOnlineUsers() {
  try {
    const sockets = await io.fetchSockets();
    const userIds = [...new Set(sockets.map((s) => s.data.userId))];
    io.emit("getOnlineUsers", userIds);
  } catch (error) {
    console.error("Could not broadcast online users:", error.message);
  }
}

io.on("connection", (socket) => {
  console.log("A user connected", socket.user.fullName);

  const userId = socket.userId;
  socket.data.userId = userId; // visible to every task through fetchSockets()

  // One room per user. To message a user, emit to their room: this works from any task,
  // and every browser tab of that user receives it.
  socket.join(userId);
  broadcastOnlineUsers();

  socket.on("disconnect", () => {
    console.log("A user disconnected", socket.user.fullName);
    broadcastOnlineUsers();
  });
});

export { io, app, server };
