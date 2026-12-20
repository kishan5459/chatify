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

// Redis adapter: lets events reach sockets connected to other ECS tasks.
const pubClient = redis.duplicate();
const subClient = redis.duplicate();
pubClient.on("error", (err) => console.error("Socket.io Redis pub error:", err.message));
subClient.on("error", (err) => console.error("Socket.io Redis sub error:", err.message));
io.adapter(createAdapter(pubClient, subClient));

// apply authentication middleware to all socket connections
io.use(socketAuthMiddleware);

// Broadcast the online users across all tasks.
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
  socket.data.userId = userId; // shared across tasks

  // One room per user: an emit reaches every tab, from any task.
  socket.join(userId);
  void broadcastOnlineUsers(); // errors are handled inside

  socket.on("disconnect", () => {
    console.log("A user disconnected", socket.user.fullName);
    void broadcastOnlineUsers();
  });
});

export { io, app, server };
