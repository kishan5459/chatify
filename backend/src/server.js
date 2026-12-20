import express from "express";
import cookieParser from "cookie-parser";
import path from "path";
import cors from "cors";

import authRoutes from "./routes/auth.route.js";
import messageRoutes from "./routes/message.route.js";
import { connectDB } from "./lib/db.js";
import { ENV } from "./lib/env.js";
import { app, server } from "./lib/socket.js";
import { LOCAL_UPLOAD_DIR, readImage } from "./lib/storage.js";

const __dirname = path.resolve();

const PORT = ENV.PORT || 3000;

// Client IP comes from X-Forwarded-For behind the ALB
app.set("trust proxy", true);

// Health check, registered first so it skips auth and Arcjet.
app.get("/api/health", (_req, res) => res.status(200).json({ status: "ok" }));

app.use(express.json({ limit: "5mb" })); // req.body
app.use(cors({ origin: ENV.CLIENT_URL, credentials: true }));
app.use(cookieParser());

// Uploaded images: from a local folder in development, streamed from the private S3 bucket on AWS.
if ((ENV.STORAGE_DRIVER || "local") === "local") {
  app.use("/uploads", express.static(LOCAL_UPLOAD_DIR, { setHeaders: (res) => res.set("X-Content-Type-Options", "nosniff") }));
} else {
  app.get("/uploads/:name", async (req, res) => {
    try {
      const image = await readImage(req.params.name);
      if (!image) return res.status(404).end();
      res.set({
        "Content-Type": image.contentType,
        "Cache-Control": "public, max-age=31536000, immutable", // file names are random and never change
        "X-Content-Type-Options": "nosniff",
      });
      image.body.on("error", () => res.destroy()).pipe(res);
    } catch (error) {
      console.error("Error reading upload:", error.message);
      res.status(500).end();
    }
  });
}
// Anything else under /uploads is a missing file, not a page of the React app
app.use("/uploads", (_req, res) => res.status(404).end());

app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);

// Serve the React build from this server (the Docker image ships it in FRONTEND_DIST).
if (ENV.SERVE_FRONTEND === "true") {
  const dist = path.resolve(ENV.FRONTEND_DIST || path.join(__dirname, "../frontend/dist"));

  app.use(
    express.static(dist, {
      index: false,
      setHeaders: (res, file) => {
        // Vite names files in /assets by content hash, so they can be cached for a year
        if (file.includes(`${path.sep}assets${path.sep}`)) res.set("Cache-Control", "public, max-age=31536000, immutable");
      },
    })
  );

  // React Router: any other path gets index.html, which must always be re-checked
  app.get("*", (_, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(dist, "index.html"));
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
