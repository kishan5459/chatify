import "dotenv/config";

export const ENV = {
  PORT: process.env.PORT,
  MONGO_URI: process.env.MONGO_URI,
  JWT_SECRET: process.env.JWT_SECRET,
  NODE_ENV: process.env.NODE_ENV,
  CLIENT_URL: process.env.CLIENT_URL,
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_SERVICE: process.env.SMTP_SERVICE,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_MAIL: process.env.SMTP_MAIL,
  SMTP_PASSWORD: process.env.SMTP_PASSWORD,
  EMAIL_FROM: process.env.EMAIL_FROM,
  EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME,
  ARCJET_KEY: process.env.ARCJET_KEY,
  ARCJET_ENV: process.env.ARCJET_ENV,
  REDIS_URL: process.env.REDIS_URL,
  SERVE_FRONTEND: process.env.SERVE_FRONTEND,
  STORAGE_DRIVER: process.env.STORAGE_DRIVER, // "local" (default) or "s3"
  UPLOADS_BUCKET: process.env.UPLOADS_BUCKET,
  AWS_REGION: process.env.AWS_REGION,
  LOCAL_UPLOAD_DIR: process.env.LOCAL_UPLOAD_DIR,
};
