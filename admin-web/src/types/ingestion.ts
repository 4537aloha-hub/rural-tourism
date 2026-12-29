export interface PresetVillageSummary {
  identityKey: string;
  province: string;
  name: string;
  subtitle: string;
  address: string;
  batch: string;
}

export interface IngestionPreset {
  id: 'national-31';
  title: string;
  sourceTitle: string;
  materialRef: string;
  sourceUrl: string;
  publishedOn: string;
  totalCount: number;
  provinces: string[];
  items: PresetVillageSummary[];
}

export interface IngestionPresetsResponse {
  tencentMapConfigured: boolean;
  presets: IngestionPreset[];
  sampleCsv: string;
}

export interface IngestionPlanItem {
  identityKey: string;
  name: string;
  address: string;
  action: 'insert' | 'skip' | 'fail';
  reason: string;
  existingId?: number;
}

export interface IngestionPlanResult {
  items: IngestionPlanItem[];
  counts: {
    added: number;
    updated: number;
    skipped: number;
    failed: number;
  };
  insertedIds?: number[];
}

export interface CustomIngestionItem {
  identityKey: string;
  province?: string;
  name: string;
  subtitle?: string;
  address: string;
  introduction: string;
  sourcePublisher?: string;
  sourceTitle?: string;
  sourceUrl?: string;
  materialRef?: string;
  publishedOn?: string | null;
}

export interface GeocodeEnrichResult {
  villageId: number;
  villageName: string;
  address: string;
  applied: boolean;
  geocode: {
    provider: 'tencent';
    coordinateSystem: 'gcj02';
    longitude: number;
    latitude: number;
    formattedAddress: string;
    level: string;
    fetchedAt: string;
  };
  nearbyPois: {
    provider: 'tencent';
    radiusMeters: number;
    counts: {
      scenic: number;
      homestay: number;
      food: number;
      transport: number;
    };
    candidates: Array<{
      id: string;
      name: string;
      category: 'scenic' | 'homestay' | 'food' | 'transport';
      typeText: string;
      address: string;
      distanceMeters: number | null;
      longitude: number | null;
      latitude: number | null;
    }>;
    transportReferenceNote: string;
    fetchedAt: string;
  } | null;
}

export interface VillageCorrectionRow {
  id: number;
  villageId: number;
  villageName: string;
  userId: number;
  reporterNickname: string;
  fieldPath: string;
  description: string;
  suggestedValue: string;
  status: 'pending' | 'resolved' | 'dismissed';
  resolutionNote: string;
  handledBy: number | null;
  handledAt: string | null;
  createdAt: string;
}

