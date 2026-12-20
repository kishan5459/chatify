// Shared safety checks for the integration tests. They need a real MongoDB and Redis, and they
// delete data, so they only run against databases that are clearly meant for tests.
export const MONGO = process.env.TEST_MONGO_URI;
export const REDIS = process.env.TEST_REDIS_URL;

function reason() {
  if (!MONGO || !REDIS) return "set TEST_MONGO_URI and TEST_REDIS_URL to run";
  if (!/_test$/.test(new URL(MONGO).pathname)) return "TEST_MONGO_URI must name a database ending in _test";
  if (!/^\/[1-9]\d*$/.test(new URL(REDIS).pathname)) return "TEST_REDIS_URL must select a non-zero database, e.g. /3";
  return false;
}

export const skip = reason();

export function useTestEnv(extra = {}) {
  Object.assign(process.env, {
    MONGO_URI: MONGO,
    REDIS_URL: REDIS,
    JWT_SECRET: "test-secret",
    NODE_ENV: "development",
    STORAGE_DRIVER: "local",
    ARCJET_KEY: "",
    ...extra,
  });
}

// The app logs with console.log. Inside the test process those lines share stdout with the test
// runner's own data frames, and on newer Node 22 releases they can corrupt them
// ("Unable to deserialize cloned data"). Tests report through assertions, so mute the app logs.
export function quietLogs() {
  for (const method of ["log", "info", "warn", "error", "debug"]) console[method] = () => {};
}
