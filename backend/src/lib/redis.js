import Redis from 'ioredis';
import { ENV } from './env.js';

const redisUrl = ENV.REDIS_URL;

if (!redisUrl) {
  throw new Error('REDIS_URL is not defined in environment variables');
}

// Create a Redis client
const redis = new Redis(redisUrl);

redis.on('connect', () => {
  console.log('✅ Connected to Redis');
});

redis.on('error', (err) => {
  console.error('❌ Redis error:', err);
});

export async function setJSON(key, value, ttl = 300) {
  const json = JSON.stringify(value);
  if (ttl > 0) {
    await redis.set(key, json, 'EX', ttl);
  } else {
    await redis.set(key, json);
  }
}

export async function getJSON(key) {
  const data = await redis.get(key);
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

export async function del(key) {
  await redis.del(key);
}

// Delete every key that matches a pattern, e.g. "contacts:*" (uses SCAN, not KEYS)
export async function delByPattern(pattern) {
  const keys = [];
  for await (const batch of redis.scanStream({ match: pattern, count: 100 })) {
    keys.push(...batch);
  }
  if (keys.length) await redis.del(...keys);
}

export default redis;