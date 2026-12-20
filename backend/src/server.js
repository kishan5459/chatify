import express from "express";
import cookieParser from "cookie-parser";
import path from "path";
import cors from "cors";

import authRoutes from "./routes/auth.route.js";
import messageRoutes from "./routes/message.route.js";
import { connectDB } from "./lib/db.js";
import { ENV } from "./lib/env.js";
import { app, server } from "./lib/socket.js";
import { LOCAL_UPLOAD_DIR } from "./lib/storage.js";

const __dirname = path.resolve();

const PORT = ENV.PORT || 3000;

// Behind CloudFront and the ALB the real client IP arrives in X-Forwarded-For
app.set("trust proxy", true);

// Health check for the load balancer and the container. Registered before every
// other middleware so it needs no login and is never blocked by Arcjet.
app.get("/api/health", (_req, res) => res.status(200).json({ status: "ok" }));

app.use(express.json({ limit: "5mb" })); // req.body
app.use(cors({ origin: ENV.CLIENT_URL, credentials: true }));
app.use(cookieParser());

// Development only: with STORAGE_DRIVER=s3 the images are served by CloudFront from the bucket
if ((ENV.STORAGE_DRIVER || "local") === "local") {
  app.use("/uploads", express.static(LOCAL_UPLOAD_DIR, { setHeaders: (res) => res.set("X-Content-Type-Options", "nosniff") }));
}

app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);

// Only serve the React build from Node when asked (single-container setups).
// On AWS the frontend is served from S3 + CloudFront instead.
if (ENV.SERVE_FRONTEND === "true") {
  app.use(express.static(path.join(__dirname, "../frontend/dist")));

  app.get("*", (_, res) => {
    res.sendFile(path.join(__dirname, "../frontend", "dist", "index.html"));
  });
}

server.listen(PORT, () => {
  console.log("Server running on port: " + PORT);
  connectDB();
});

// ECS sends SIGTERM when it replaces a task: stop accepting connections, then exit
process.on("SIGTERM", () => {
  console.log("SIGTERM received, shutting down");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref(); // safety net
});
