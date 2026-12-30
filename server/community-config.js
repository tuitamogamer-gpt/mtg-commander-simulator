// Keep the web build aligned with the API. Only a boolean reaches the HTML.
export function communityEnabled(env) {
  return env.COMMUNITY_ENABLED === '1' && env.COMMUNITY_DISABLED !== '1'
    && !!(env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL)
    && !!(env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN);
}
