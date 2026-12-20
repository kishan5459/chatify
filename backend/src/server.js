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

// Client IP comes from X-Forwarded-For behind CloudFront and the ALB
app.set("trust proxy", true);

// Health check, registered first so it skips auth and Arcjet.
app.get("/api/health", (_req, res) => res.status(200).json({ status: "ok" }));

app.use(express.json({ limit: "5mb" })); // req.body
app.use(cors({ origin: ENV.CLIENT_URL, credentials: true }));
app.use(cookieParser());

// Local storage driver only; with s3, CloudFront serves /uploads.
if ((ENV.STORAGE_DRIVER || "local") === "local") {
  app.use("/uploads", express.static(LOCAL_UPLOAD_DIR, { setHeaders: (res) => res.set("X-Content-Type-Options", "nosniff") }));
}

app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);

// Optional: serve the React build from Node (on AWS it comes from S3 + CloudFront).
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

// ECS sends SIGTERM when replacing a task: drain, then exit.
process.on("SIGTERM", () => {
  console.log("SIGTERM received, shutting down");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref(); // safety net
});
