import { randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { ENV } from "./env.js";

// Image uploads. STORAGE_DRIVER=local writes to disk (development); s3 uses the task's IAM role.
// Both return a relative path (/uploads/<id>.<ext>), which CloudFront routes to the bucket.

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

// Magic bytes: reject files whose content does not match the declared type.
const SIGNATURES = {
  "image/png": (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  "image/jpeg": (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  "image/gif": (b) => b.subarray(0, 4).toString("ascii") === "GIF8",
  "image/webp": (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP",
};

export class ImageError extends Error {
  constructor(message) {
    super(message);
    this.name = "ImageError";
    this.status = 400;
  }
}

/** Parse a base64 data URI into { buffer, contentType, ext }. */
export function parseImage(dataUri) {
  if (typeof dataUri !== "string") throw new ImageError("Image must be a base64 data URI.");

  const comma = dataUri.indexOf(",");
  const header = comma === -1 ? "" : dataUri.slice(0, comma);
  const match = /^data:(image\/[a-z+.-]+);base64$/i.exec(header);
  if (!match) throw new ImageError("Image must be a base64 data URI.");

  const contentType = match[1].toLowerCase();
  const ext = TYPES[contentType];
  if (!ext) throw new ImageError("Only PNG, JPEG, WEBP or GIF images are allowed.");

  const buffer = Buffer.from(dataUri.slice(comma + 1), "base64");
  if (buffer.length === 0) throw new ImageError("Image is empty.");
  if (buffer.length > MAX_IMAGE_BYTES) throw new ImageError("Image is larger than 5 MB.");
  if (!SIGNATURES[contentType](buffer)) throw new ImageError("File content does not match its image type.");

  return { buffer, contentType, ext };
}

export const LOCAL_UPLOAD_DIR = path.resolve(ENV.LOCAL_UPLOAD_DIR || "uploads");

const driver = () => (ENV.STORAGE_DRIVER || "local").toLowerCase();

let s3Client;
const getS3 = () => (s3Client ??= new S3Client({ region: ENV.AWS_REGION || "ap-south-1" }));
/** Test hook: inject a fake S3 client. */
export const _setS3ClientForTests = (client) => {
  s3Client = client;
};

/** Validate and store an image; returns its public path. */
export async function uploadImage(dataUri) {
  const { buffer, contentType, ext } = parseImage(dataUri);
  const fileName = `${randomUUID()}.${ext}`;

  if (driver() === "s3") {
    if (!ENV.UPLOADS_BUCKET) throw new Error("UPLOADS_BUCKET is not configured");
    await getS3().send(
      new PutObjectCommand({
        Bucket: ENV.UPLOADS_BUCKET,
        Key: `uploads/${fileName}`,
        Body: buffer,
        ContentType: contentType,
        // Random, immutable file names: safe to cache for a year
        CacheControl: "public, max-age=31536000, immutable",
      })
    );
  } else {
    await fs.mkdir(LOCAL_UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(LOCAL_UPLOAD_DIR, fileName), buffer);
  }

  return `/uploads/${fileName}`;
}

const IMAGE_NAME = /^[0-9a-f-]{36}\.(png|jpg|webp|gif)$/;
const TYPE_BY_EXT = Object.fromEntries(Object.entries(TYPES).map(([type, ext]) => [ext, type]));

/** Read a stored image from S3. Returns { body, contentType }, or null if the name is invalid or missing. */
export async function readImage(fileName) {
  if (!IMAGE_NAME.test(fileName)) return null; // also blocks path tricks such as "../"
  try {
    const out = await getS3().send(new GetObjectCommand({ Bucket: ENV.UPLOADS_BUCKET, Key: `uploads/${fileName}` }));
    return { body: out.Body, contentType: TYPE_BY_EXT[fileName.split(".").pop()] };
  } catch (error) {
    if (error.name === "NoSuchKey") return null;
    throw error;
  }
}
