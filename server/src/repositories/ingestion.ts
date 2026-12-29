import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { rows, transaction, type Executor } from '../config/database.js';
import type { TourismRepository } from './tourism.js';
import {
  planVillageImport,
  type ExistingVillageIdentity,
  type VillageImportSeed,
} from '../services/villageImportPlan.js';
import {
  contentHash,
  provenanceMetadata,
  provenanceReviewHistory,
} from '../services/provenance.js';
import { provenanceSchema } from '../validators/provenance.js';
import { HttpError, notFound } from '../utils/errors.js';
import {
  geocodeAddressWithTencent,
  fetchNearbyPoisWithTencent,
  type GeocodeResult,
  type NearbyPoiSummary,
} from '../services/mapEnrichment.js';
import type { GeoEnrichRequest } from '../validators/ingestion.js';

async function loadMatchingVillages(
  db: Executor,
  seeds: readonly VillageImportSeed[],
  forUpdate: boolean,
) {
  if (!seeds.length) return [] as (RowDataPacket & ExistingVillageIdentity)[];
  const names = seeds.map((seed) => seed.form.name);
  const addresses = seeds.map((seed) => seed.form.address);
  const keys = seeds.map((seed) => seed.identityKey);
  const namePh = names.map(() => '?').join(',');
  const addrPh = addresses.map(() => '?').join(',');
  const keyPh = keys.map(() => '?').join(',');
  const sql =
    `SELECT id,name,address,data_provenance FROM villages WHERE name IN (${namePh}) OR address IN (${addrPh}) OR JSON_UNQUOTE(JSON_EXTRACT(data_provenance, '$.identityKey')) IN (${keyPh})` +
    (forUpdate ? ' FOR UPDATE' : '');
  return rows<RowDataPacket & ExistingVillageIdentity>(db, sql, [...names, ...addresses, ...keys]);
}

export class IngestionRepository {
  constructor(
    private tourism: TourismRepository,
    private tencentMapKey = '',
  ) {}

  get tencentMapConfigured() {
    return this.tencentMapKey.trim().length > 0;
  }

  async previewImport(seeds: readonly VillageImportSeed[]) {
    return transaction(this.tourism.pool, async (db) => {
      const existing = await loadMatchingVillages(db, seeds, false);
      return planVillageImport(seeds, existing);
    });
  }

  async applyImport(actorId: number, seeds: readonly VillageImportSeed[]) {
    return transaction(this.tourism.pool, async (db) => {
      const existing = await loadMatchingVillages(db, seeds, true);
      const plan = planVillageImport(seeds, existing);
      if (plan.counts.failed > 0) {
        throw new HttpError(
          409,
          `预检发现 ${plan.counts.failed} 条冲突或同名异址记录，本次导入已中止，请先处理冲突项`,
        );
      }

      const insertedIds: number[] = [];
      for (const item of plan.items) {
        if (item.action !== 'insert') continue;
        const seed = seeds.find((entry) => entry.identityKey === item.identityKey);
        if (!seed) continue;
        const form = seed.form;
        const [insert] = await db.execute<ResultSetHeader>(
          "INSERT INTO villages(name,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,season,opening_hours,status,tourism_score,transport_score,accommodation_score,source_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,'manual')",
          [
            form.name,
            form.subtitle,
            form.address,
            form.introduction,
            form.cover,
            JSON.stringify(form.gallery),
            form.longitude,
            form.latitude,
            form.averageCost,
            form.season,
            form.openingHours,
            form.status,
          ],
        );
        const created = (
          await rows<RowDataPacket>(db, 'SELECT * FROM villages WHERE id=?', [insert.insertId])
        )[0];
        if (!created) throw new HttpError(500, '写入乡村档案后读取失败');
        await db.execute('UPDATE villages SET data_provenance=? WHERE id=?', [
          JSON.stringify({
            ...seed.provenance,
            contentHash: contentHash(created),
          }),
          insert.insertId,
        ]);
        insertedIds.push(insert.insertId);
      }

      await this.tourism.audit(
        db,
        actorId,
        'village.batch_import',
        'village',
        insertedIds[0] ?? 0,
      );

      return {
        ...plan,
        counts: { ...plan.counts, added: insertedIds.length },
        insertedIds,
      };
    });
  }

  async enrichVillageGeo(
    actorId: number,
    villageId: number,
    options: GeoEnrichRequest,
    fetchImpl?: typeof fetch,
  ): Promise<{
    villageId: number;
    villageName: string;
    address: string;
    applied: boolean;
    geocode: GeocodeResult;
    nearbyPois: NearbyPoiSummary | null;
  }> {
    const villageRow = await transaction(this.tourism.pool, async (db) => {
      await this.tourism.assertScope(actorId, villageId, db, false);
      const row = (
        await rows<RowDataPacket>(db, 'SELECT * FROM villages WHERE id=?', [villageId])
      )[0];
      if (!row) throw notFound();
      return row;
    });

    const geocode = await geocodeAddressWithTencent(
      String(villageRow.address),
      this.tencentMapKey,
      fetchImpl,
    );

    const nearbyPois = options.includeNearbyPois
      ? await fetchNearbyPoisWithTencent(
          geocode.longitude,
          geocode.latitude,
          options.radiusMeters,
          this.tencentMapKey,
          fetchImpl,
        )
      : null;

    let applied = false;
    if (options.applyCoordinates) {
      await transaction(this.tourism.pool, async (db) => {
        await this.tourism.assertScope(actorId, villageId, db, true);
        const locked = (
          await rows<RowDataPacket>(db, 'SELECT * FROM villages WHERE id=? FOR UPDATE', [villageId])
        )[0];
        if (!locked) throw notFound();

        await db.execute('UPDATE villages SET longitude=?,latitude=? WHERE id=?', [
          geocode.longitude,
          geocode.latitude,
          villageId,
        ]);

        const updatedRow = (
          await rows<RowDataPacket>(db, 'SELECT * FROM villages WHERE id=?', [villageId])
        )[0];
        if (!updatedRow) throw notFound();

        const today = new Date().toISOString().slice(0, 10);
        const existingMeta = provenanceMetadata(locked);
        const existingHistory = provenanceReviewHistory(locked);
        const rawSources = Array.isArray(existingMeta?.sources) ? [...existingMeta.sources] : [];
        const tencentSource = {
          title: '腾讯位置服务地理编码 WebService API',
          publisher: '腾讯位置服务（Tencent Location Service）',
          url: 'https://lbs.qq.com/service/webService/webServiceGuide/address/Gcoder',
          materialRef: `解析地址：${geocode.formattedAddress}（${geocode.level}）`,
          publishedOn: null,
          collectedOn: today,
        };
        let tencentSourceIndex = rawSources.findIndex(
          (src) =>
            src &&
            typeof src === 'object' &&
            'publisher' in src &&
            String((src as { publisher?: unknown }).publisher).includes('腾讯'),
        );
        if (tencentSourceIndex === -1) {
          if (rawSources.length < 5) {
            tencentSourceIndex = rawSources.length;
            rawSources.push(tencentSource);
          } else {
            tencentSourceIndex = 4;
            rawSources[4] = tencentSource;
          }
        } else {
          rawSources[tencentSourceIndex] = tencentSource;
        }

        const existingEvidence = Array.isArray(existingMeta?.fieldEvidence)
          ? existingMeta.fieldEvidence.filter(
              (item) =>
                item &&
                typeof item === 'object' &&
                (item as { fieldPath?: unknown }).fieldPath !== 'coordinates',
            )
          : [];
        const coordEvidence = {
          fieldPath: 'coordinates',
          verificationStatus: 'verified' as const,
          verifiedOn: today,
          sourceIndexes: [tencentSourceIndex],
          reviewStatus: 'pending' as const,
          reviewedOn: null,
          updatedOn: today,
          note: `通过腾讯位置服务地理编码 API 自动补全（${geocode.formattedAddress}，${geocode.level}），待管理员终审。`,
        };

        const nextProvenance = provenanceSchema.parse({
          ...(existingMeta && typeof existingMeta.identityKey === 'string'
            ? { identityKey: existingMeta.identityKey }
            : {}),
          kind: existingMeta?.kind === 'demo' ? 'demo' : 'real',
          sources: rawSources,
          verifiedOn:
            typeof existingMeta?.verifiedOn === 'string' ? existingMeta.verifiedOn : null,
          verificationNote:
            typeof existingMeta?.verificationNote === 'string'
              ? existingMeta.verificationNote
              : '坐标已由腾讯位置服务地理编码 API 补全，其余字段待核实。',
          coordinateSystem: 'gcj02',
          coordinateNote: `腾讯位置服务地理编码补全（${geocode.formattedAddress}，${geocode.level}，采集时间 ${today}）`,
          imageType:
            typeof existingMeta?.imageType === 'string' ? existingMeta.imageType : 'unknown',
          imageCredit:
            typeof existingMeta?.imageCredit === 'string' ? existingMeta.imageCredit : '',
          imageLicense:
            typeof existingMeta?.imageLicense === 'string' ? existingMeta.imageLicense : '',
          priceNote:
            typeof existingMeta?.priceNote === 'string' ? existingMeta.priceNote : '',
          fieldEvidence: [...existingEvidence, coordEvidence],
        });

        await db.execute('UPDATE villages SET data_provenance=? WHERE id=?', [
          JSON.stringify({
            ...nextProvenance,
            contentHash: contentHash(updatedRow),
            reviewHistory: existingHistory,
          }),
          villageId,
        ]);
        await this.tourism.audit(db, actorId, 'village.geo_enrich', 'village', villageId);
        applied = true;
      });
    }

    return {
      villageId,
      villageName: String(villageRow.name),
      address: String(villageRow.address),
      applied,
      geocode,
      nearbyPois,
    };
  }
}
