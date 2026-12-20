import { readImage } from "./storage.js";

/** GET /uploads/:name on AWS: stream the image from the private S3 bucket. */
export async function serveUpload(req, res) {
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
}
