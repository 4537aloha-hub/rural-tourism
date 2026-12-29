import { HttpError } from '../utils/errors.js';

export interface GeocodeResult {
  provider: 'tencent';
  coordinateSystem: 'gcj02';
  longitude: number;
  latitude: number;
  formattedAddress: string;
  level: string;
  fetchedAt: string;
}

export interface NearbyPoiCandidate {
  id: string;
  name: string;
  category: 'scenic' | 'homestay' | 'food' | 'transport';
  typeText: string;
  address: string;
  distanceMeters: number | null;
  longitude: number | null;
  latitude: number | null;
}

export interface NearbyPoiSummary {
  provider: 'tencent';
  radiusMeters: number;
  counts: {
    scenic: number;
    homestay: number;
    food: number;
    transport: number;
  };
  candidates: NearbyPoiCandidate[];
  transportReferenceNote: string;
  fetchedAt: string;
}

type FetchLike = typeof fetch;

const TENCENT_GEOCODE_ENDPOINT = 'https://apis.map.qq.com/ws/geocoder/v1/';
const TENCENT_PLACE_SEARCH_ENDPOINT = 'https://apis.map.qq.com/ws/place/v1/search';

function normalizeCoordinate(lng: unknown, lat: unknown) {
  const longitude = Number(lng);
  const latitude = Number(lat);
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    return null;
  }
  return {
    longitude: Number(longitude.toFixed(7)),
    latitude: Number(latitude.toFixed(7)),
  };
}

export async function geocodeAddressWithTencent(
  address: string,
  apiKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<GeocodeResult> {
  if (!apiKey.trim()) {
    throw new HttpError(
      503,
      '未配置腾讯位置服务密钥（TENCENT_MAP_KEY），请先在 server/.env 中配置后再执行在线地理编码',
    );
  }
  const url = new URL(TENCENT_GEOCODE_ENDPOINT);
  url.searchParams.set('key', apiKey.trim());
  url.searchParams.set('address', address.trim());

  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new HttpError(502, '腾讯位置服务地理编码请求超时或网络不可达');
  }
  if (!response.ok) {
    throw new HttpError(502, `腾讯位置服务地理编码返回异常状态（HTTP ${response.status}）`);
  }
  const payload = (await response.json()) as {
    status?: number;
    message?: string;
    result?: {
      title?: string;
      location?: { lng?: number; lat?: number };
      address_components?: {
        province?: string;
        city?: string;
        district?: string;
        street?: string;
      };
      level?: number;
      reliability?: number;
    };
  };
  if (payload.status !== 0) {
    throw new HttpError(502, `腾讯位置服务地理编码返回失败：${payload.message || '未知错误'}`);
  }
  const coords = normalizeCoordinate(payload.result?.location?.lng, payload.result?.location?.lat);
  if (!payload.result || !coords) {
    throw new HttpError(404, `未能根据地址“${address}”解析出有效坐标，请核对行政区划`);
  }
  const comp = payload.result.address_components;
  const formattedAddress =
    [comp?.province, comp?.city, comp?.district, comp?.street, payload.result.title]
      .filter(Boolean)
      .join('') || address;

  return {
    provider: 'tencent',
    coordinateSystem: 'gcj02',
    longitude: coords.longitude,
    latitude: coords.latitude,
    formattedAddress,
    level:
      payload.result.reliability !== undefined
        ? `可信度 ${payload.result.reliability}/10（级别 ${payload.result.level ?? '-'}）`
        : `级别 ${payload.result.level ?? '未知'}`,
    fetchedAt: new Date().toISOString(),
  };
}

const POI_GROUPS: ReadonlyArray<{
  category: NearbyPoiCandidate['category'];
  keyword: string;
}> = [
  { category: 'scenic', keyword: '景点' },
  { category: 'homestay', keyword: '民宿' },
  { category: 'food', keyword: '农家乐' },
  { category: 'transport', keyword: '公交站' },
];

export async function fetchNearbyPoisWithTencent(
  longitude: number,
  latitude: number,
  radiusMeters: number,
  apiKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<NearbyPoiSummary> {
  if (!apiKey.trim()) {
    throw new HttpError(
      503,
      '未配置腾讯位置服务密钥（TENCENT_MAP_KEY），无法执行周边 POI 检索',
    );
  }
  const counts = { scenic: 0, homestay: 0, food: 0, transport: 0 };
  const candidates: NearbyPoiCandidate[] = [];

  for (const group of POI_GROUPS) {
    const url = new URL(TENCENT_PLACE_SEARCH_ENDPOINT);
    url.searchParams.set('key', apiKey.trim());
    url.searchParams.set('keyword', group.keyword);
    url.searchParams.set('boundary', `nearby(${latitude},${longitude},${radiusMeters})`);
    url.searchParams.set('page_size', '5');
    url.searchParams.set('page_index', '1');

    let response: Response;
    try {
      response = await fetchImpl(url.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      continue;
    }
    if (!response.ok) continue;
    const payload = (await response.json()) as {
      status?: number;
      count?: number;
      data?: Array<{
        id?: string;
        title?: string;
        category?: string;
        address?: string;
        _distance?: number;
        location?: { lng?: number; lat?: number };
      }>;
    };
    if (payload.status !== 0) continue;
    const total = Number(payload.count ?? 0);
    counts[group.category] = Number.isFinite(total) ? total : 0;

    for (const poi of (payload.data ?? []).slice(0, 5)) {
      const coords = normalizeCoordinate(poi.location?.lng, poi.location?.lat);
      const distance =
        typeof poi._distance === 'number' && Number.isFinite(poi._distance)
          ? Math.round(poi._distance)
          : null;
      candidates.push({
        id: String(poi.id ?? `${group.category}-${candidates.length}`),
        name: String(poi.title ?? '未命名地点'),
        category: group.category,
        typeText: String(poi.category ?? group.keyword),
        address: String(poi.address ?? ''),
        distanceMeters: distance,
        longitude: coords?.longitude ?? null,
        latitude: coords?.latitude ?? null,
      });
    }
  }

  const transportReferenceNote =
    counts.transport > 0
      ? `周边 ${radiusMeters} 米内检索到 ${counts.transport} 处公共交通节点，可作为交通可达性评分的客观参考。`
      : `周边 ${radiusMeters} 米内未检索到公共交通节点，建议结合自驾路网情况人工核实交通评分。`;

  return {
    provider: 'tencent',
    radiusMeters,
    counts,
    candidates,
    transportReferenceNote,
    fetchedAt: new Date().toISOString(),
  };
}
