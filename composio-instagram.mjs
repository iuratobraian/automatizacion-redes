import { Composio } from '@composio/core';

/**
 * Resolves the Composio API key from environment variables or agency settings.
 * @param {object} [settings]
 * @returns {string}
 */
export function resolveComposioApiKey(settings = {}) {
  return String(
    process.env.COMPOSIO_API_KEY ||
    settings?.composioApiKey ||
    ''
  ).trim();
}

function createComposioClient(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw new Error('Falta configurar COMPOSIO_API_KEY (en .env o en Configuración de Dirección).');
  }
  return new Composio({ apiKey: key });
}

function unwrapToolResponse(res) {
  if (!res) return null;
  if (res.successful === false) {
    throw new Error(res.error || 'Error ejecutando herramienta en Composio.');
  }
  return res.data?.data ?? res.data ?? res;
}

function extractInsightMetricValue(insightsPayload, metricName) {
  const list = Array.isArray(insightsPayload?.data)
    ? insightsPayload.data
    : Array.isArray(insightsPayload)
      ? insightsPayload
      : [];
  const item = list.find(m => m?.name === metricName);
  if (!item) return null;
  if (item.total_value && Number.isFinite(Number(item.total_value.value))) {
    return Number(item.total_value.value);
  }
  if (Array.isArray(item.values) && item.values.length) {
    const sum = item.values.reduce((acc, v) => acc + (Number(v?.value) || 0), 0);
    return sum;
  }
  return null;
}

/**
 * Checks whether a client already has an active Instagram connection in Composio.
 */
export async function getClientInstagramConnection({ apiKey, userId }) {
  const composio = createComposioClient(apiKey);
  const res = await composio.connectedAccounts.list({
    userIds: [String(userId)],
    toolkitSlugs: ['instagram']
  });
  const items = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
  const active = items.find(acc => String(acc?.status || '').toUpperCase() === 'ACTIVE') || items[0] || null;
  return {
    connected: Boolean(active && String(active.status || '').toUpperCase() === 'ACTIVE'),
    status: active?.status || 'NOT_CONNECTED',
    connectionId: active?.id || null,
    createdAt: active?.createdAt || null
  };
}

/**
 * Generates an OAuth connection URL in Composio for an Instagram Business/Creator account.
 */
export async function createInstagramAuthLink({ apiKey, userId, callbackUrl, authConfigId }) {
  const composio = createComposioClient(apiKey);
  const uid = String(userId);
  try {
    if (!authConfigId && composio.create) {
      const session = await composio.create(uid, { toolkits: ['instagram'] });
      if (session?.authorize) {
        const req = await session.authorize('instagram', callbackUrl ? { callbackUrl } : undefined);
        return {
          redirectUrl: req?.redirectUrl || '',
          connectionId: req?.id || null,
          status: req?.status || 'INITIATED'
        };
      }
    }
  } catch (err) {
    // Fallback to toolkits.authorize if session-based authorize is unavailable for this config
    if (!composio.toolkits?.authorize) throw err;
  }
  const req = await composio.toolkits.authorize(uid, 'instagram', authConfigId || undefined);
  return {
    redirectUrl: req?.redirectUrl || '',
    connectionId: req?.id || null,
    status: req?.status || 'INITIATED'
  };
}

/**
 * Fetches official Instagram profile, account insights (28d), recent media, and per-post insights via Composio.
 */
export async function fetchComposioInstagramAnalytics({ apiKey, userId, mediaLimit = 12 }) {
  const composio = createComposioClient(apiKey);
  const uid = String(userId);
  const warnings = [];

  const conn = await getClientInstagramConnection({ apiKey, userId: uid });
  if (!conn.connected) {
    throw new Error('La cuenta de Instagram no está conectada en Composio todavía.');
  }

  // 1. Account profile info
  const userInfoRaw = await composio.tools.execute('INSTAGRAM_GET_USER_INFO', {
    userId: uid,
    arguments: {
      ig_user_id: 'me',
      fields: 'id,user_id,username,name,biography,account_type,profile_picture_url,followers_count,follows_count,media_count'
    }
  });
  const profile = unwrapToolResponse(userInfoRaw) || {};

  // 2. Account-level 28-day insights
  const nowSec = Math.floor(Date.now() / 1000);
  const sinceSec = nowSec - 28 * 86400;
  let reach28d = null;
  let profileViews28d = null;
  let accountsEngaged28d = null;
  let totalInteractions28d = null;
  let views28d = null;
  let followerGrowthSeries = [];

  try {
    const insightsRaw = await composio.tools.execute('INSTAGRAM_GET_USER_INSIGHTS', {
      userId: uid,
      arguments: {
        ig_user_id: 'me',
        metric: ['reach', 'profile_views', 'accounts_engaged', 'total_interactions', 'views'],
        period: 'day',
        metric_type: 'total_value',
        since: sinceSec,
        until: nowSec
      }
    });
    const insightsData = unwrapToolResponse(insightsRaw);
    reach28d = extractInsightMetricValue(insightsData, 'reach');
    profileViews28d = extractInsightMetricValue(insightsData, 'profile_views');
    accountsEngaged28d = extractInsightMetricValue(insightsData, 'accounts_engaged');
    totalInteractions28d = extractInsightMetricValue(insightsData, 'total_interactions');
    views28d = extractInsightMetricValue(insightsData, 'views');
  } catch (err) {
    warnings.push(`Insights de cuenta: ${err.message}`);
  }

  try {
    const followersRaw = await composio.tools.execute('INSTAGRAM_GET_USER_INSIGHTS', {
      userId: uid,
      arguments: {
        ig_user_id: 'me',
        metric: ['follower_count'],
        period: 'day',
        metric_type: 'time_series',
        since: sinceSec,
        until: nowSec
      }
    });
    const followersData = unwrapToolResponse(followersRaw);
    const list = Array.isArray(followersData?.data) ? followersData.data : [];
    const fc = list.find(m => m?.name === 'follower_count');
    if (Array.isArray(fc?.values)) {
      followerGrowthSeries = fc.values.map(v => ({
        date: String(v.end_time || '').slice(0, 10),
        delta: Number(v.value || 0)
      })).filter(x => x.date);
    }
  } catch (err) {
    // Meta requires >= 100 followers for follower_count; treat as non-fatal
    warnings.push(`Serie de seguidores: ${err.message}`);
  }

  // 3. Recent media list
  let mediaList = [];
  try {
    const mediaRaw = await composio.tools.execute('INSTAGRAM_GET_IG_USER_MEDIA', {
      userId: uid,
      arguments: {
        ig_user_id: 'me',
        limit: Math.min(25, Math.max(1, Number(mediaLimit) || 12)),
        fields: 'id,caption,media_type,media_product_type,media_url,permalink,thumbnail_url,timestamp,like_count,comments_count'
      }
    });
    const mediaPayload = unwrapToolResponse(mediaRaw);
    mediaList = Array.isArray(mediaPayload?.data)
      ? mediaPayload.data
      : Array.isArray(mediaPayload)
        ? mediaPayload
        : [];
  } catch (err) {
    warnings.push(`Publicaciones recientes: ${err.message}`);
  }

  // 4. Per-media insights in small batches to respect rate limits & speed
  const enrichedPosts = [];
  const batchSize = 4;
  for (let i = 0; i < mediaList.length; i += batchSize) {
    const batch = mediaList.slice(i, i + batchSize);
    const results = await Promise.all(batch.map(async (item) => {
      let reach = null;
      let views = null;
      let saved = null;
      let shares = null;
      let totalInteractions = null;
      try {
        const miRaw = await composio.tools.execute('INSTAGRAM_GET_IG_MEDIA_INSIGHTS', {
          userId: uid,
          arguments: {
            ig_media_id: String(item.id),
            metric: ['reach', 'views', 'saved', 'shares', 'total_interactions']
          }
        });
        const miData = unwrapToolResponse(miRaw);
        reach = extractInsightMetricValue(miData, 'reach');
        views = extractInsightMetricValue(miData, 'views');
        saved = extractInsightMetricValue(miData, 'saved');
        shares = extractInsightMetricValue(miData, 'shares');
        totalInteractions = extractInsightMetricValue(miData, 'total_interactions');
      } catch {
        // Some older or story/restricted media items may not expose all insight metrics
      }
      const likes = Number(item.like_count || 0);
      const comments = Number(item.comments_count || 0);
      const savesNum = Number(saved || 0);
      const sharesNum = Number(shares || 0);
      const engagement = totalInteractions ?? (likes + comments + savesNum + sharesNum);
      const productType = String(item.media_product_type || item.media_type || 'FEED').toUpperCase();
      const format = productType.includes('REEL') ? 'reel'
        : String(item.media_type || '').toUpperCase() === 'CAROUSEL_ALBUM' ? 'carousel'
        : 'feed';

      return {
        id: String(item.id),
        permalink: item.permalink || '',
        mediaType: item.media_type || 'IMAGE',
        format,
        caption: String(item.caption || '').slice(0, 220),
        timestamp: item.timestamp || null,
        thumbnailUrl: item.thumbnail_url || item.media_url || null,
        likes,
        comments,
        reach: reach ?? null,
        views: views ?? null,
        saved: saved ?? null,
        shares: shares ?? null,
        engagement
      };
    }));
    enrichedPosts.push(...results);
  }

  // 5. Aggregate account metrics & format breakdown
  const followers = Number(profile.followers_count || 0);
  const count = Math.max(1, enrichedPosts.length);
  const totalLikes = enrichedPosts.reduce((s, p) => s + p.likes, 0);
  const totalComments = enrichedPosts.reduce((s, p) => s + p.comments, 0);
  const totalSaves = enrichedPosts.reduce((s, p) => s + (p.saved || 0), 0);
  const totalShares = enrichedPosts.reduce((s, p) => s + (p.shares || 0), 0);
  const totalPostReach = enrichedPosts.reduce((s, p) => s + (p.reach || 0), 0);
  const totalPostViews = enrichedPosts.reduce((s, p) => s + (p.views || 0), 0);
  const totalEngagement = enrichedPosts.reduce((s, p) => s + p.engagement, 0);

  const avgEngagementPerPost = enrichedPosts.length ? totalEngagement / count : 0;
  const engagementRate = followers > 0
    ? Number(((avgEngagementPerPost / followers) * 100).toFixed(2))
    : 0;

  const summarizeFormat = (fmt) => {
    const items = enrichedPosts.filter(p => p.format === fmt);
    const n = items.length;
    if (!n) return { count: 0, avgReach: 0, avgLikes: 0, avgEngagement: 0 };
    return {
      count: n,
      avgReach: Math.round(items.reduce((s, p) => s + (p.reach || 0), 0) / n),
      avgLikes: Math.round(items.reduce((s, p) => s + p.likes, 0) / n),
      avgEngagement: Math.round(items.reduce((s, p) => s + p.engagement, 0) / n)
    };
  };

  const topPosts = [...enrichedPosts]
    .sort((a, b) => (b.engagement + (b.reach || 0) * 0.1) - (a.engagement + (a.reach || 0) * 0.1))
    .slice(0, 8);

  return {
    source: 'Composio IG Graph API',
    connectionId: conn.connectionId,
    updatedAt: new Date().toISOString(),
    warnings,
    account: {
      id: profile.id || null,
      username: profile.username || null,
      name: profile.name || null,
      biography: profile.biography || null,
      accountType: profile.account_type || null,
      profilePictureUrl: profile.profile_picture_url || null,
      followers,
      following: Number(profile.follows_count || 0),
      mediaCount: Number(profile.media_count || 0),
      reach28d: reach28d ?? totalPostReach,
      views28d: views28d ?? totalPostViews,
      profileViews28d: profileViews28d ?? 0,
      accountsEngaged28d: accountsEngaged28d ?? 0,
      totalInteractions28d: totalInteractions28d ?? totalEngagement,
      engagementRate,
      avgLikes: Math.round(totalLikes / count),
      avgComments: Math.round(totalComments / count),
      avgSaves: Math.round(totalSaves / count),
      avgShares: Math.round(totalShares / count),
      avgReach: Math.round(totalPostReach / count),
      totalSaves,
      totalShares
    },
    breakdown: {
      reel: summarizeFormat('reel'),
      feed: summarizeFormat('feed'),
      carousel: summarizeFormat('carousel')
    },
    followerGrowthSeries,
    topPosts
  };
}
