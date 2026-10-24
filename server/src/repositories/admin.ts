import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type { ExecuteValues } from 'mysql2';
import bcrypt from 'bcryptjs';
import { resourceScoresPending } from '../config/evaluation.js';
import { rows, transaction, type Executor } from '../config/database.js';
import { HttpError, notFound } from '../utils/errors.js';
import {
  TourismRepository,
  resourceTables,
  type ResourceKind,
  isoDate,
  assertNullableVillageFields,
} from './tourism.js';
import { nullableNumber } from '../utils/villageData.js';
import { decodeJson, environmentHistory, latestResourceEvaluation } from './evaluation.js';
import type {
  AdminList,
  VillageForm,
  ResourceForm,
  AdministratorForm,
} from '../validators/admin.js';
import {
  contentHash,
  provenanceVersion,
  publicProvenance,
  provenanceReviewHistory,
  provenanceReviewState,
  provenanceInput,
  provenanceContentSnapshot,
} from '../services/provenance.js';
import type { ProvenanceInput } from '../validators/provenance.js';
import { provenanceSchema } from '../validators/provenance.js';
import type { ReviewInput, ReviewKind } from '../validators/provenanceReview.js';
import { prepareSourceReview } from '../services/provenanceReview.js';
import type { DataQualityQuery } from '../validators/dataQuality.js';
import { readDataQuality } from './dataQuality.js';

export class AdminRepository {
  constructor(private tourism: TourismRepository) {}
  dataQuality(actorId: number, query: DataQualityQuery) {
    return transaction(this.tourism.pool, async (db) => {
      const actor = await this.actor(db, actorId);
      return readDataQuality(db, this.scope(actor.role, actorId), query);
    });
  }
  private async actor(db: Executor, id: number, system = false, lock = false) {
    const user = (
      await rows<RowDataPacket>(
        db,
        `SELECT role,status FROM users WHERE id=? ${lock ? 'FOR UPDATE' : 'FOR SHARE'}`,
        [id],
      )
    )[0];
    if (!user || user.status !== 'active') throw new HttpError(401, '身份已失效');
    if (user.role === 'tourist' || (system && user.role !== 'system_admin'))
      throw new HttpError(403, '需要管理员权限');
    return user;
  }
  private scope(role: string, id: number, alias = 'v') {
    return role === 'system_admin'
      ? { sql: '1=1', values: [] as ExecuteValues[] }
      : {
          sql: `EXISTS(SELECT 1 FROM village_admins g WHERE g.village_id=${alias}.id AND g.user_id=?)`,
          values: [id] as ExecuteValues[],
        };
  }
  private async village(db: Executor, actorId: number, id: number, lock = false) {
    await this.tourism.assertScope(actorId, id, db, lock);
    const row = (
      await rows<RowDataPacket>(
        db,
        `SELECT v.*,EXISTS(SELECT 1 FROM tourism_resource_scores rs WHERE rs.village_id=v.id) AS has_resource_evaluation FROM villages v WHERE id=?${lock ? ' FOR UPDATE' : ''}`,
        [id],
      )
    )[0];
    if (!row) throw notFound();
    return row;
  }
  private mapVillage(row: RowDataPacket) {
    return {
      provenance: publicProvenance(row),
      provenanceVersion: provenanceVersion(row),
      id: row.id,
      name: row.name,
      subtitle: row.subtitle,
      address: row.address,
      introduction: row.introduction,
      cover: row.cover,
      gallery: decodeJson<string[]>(row.gallery),
      longitude: nullableNumber(row.longitude),
      latitude: nullableNumber(row.latitude),
      averageCost: nullableNumber(row.average_cost),
      season: row.season,
      openingHours: row.opening_hours,
      status: row.status,
      sourceType: row.source_type,
      tourismScore: Number(row.tourism_score),
      resourceScorePending: resourceScoresPending(
        row.source_type,
        [Number(row.tourism_score), Number(row.transport_score), Number(row.accommodation_score)],
        Boolean(row.has_resource_evaluation),
      ),
      transportScore: Number(row.transport_score),
      accommodationScore: Number(row.accommodation_score),
      updatedAt: isoDate(row.updated_at),
    };
  }
  list(actorId: number, query: AdminList) {
    return transaction(this.tourism.pool, async (db) => {
      const actor = await this.actor(db, actorId),
        scope = this.scope(actor.role, actorId);
      const keyword = `%${query.keyword.replace(/[=%_]/g, (c) => `=${c}`)}%`;
      const where = `${scope.sql} AND (v.name LIKE ? ESCAPE '=' OR v.address LIKE ? ESCAPE '=')${query.status ? ' AND v.status=?' : ''}`;
      const values: ExecuteValues[] = [
        ...scope.values,
        keyword,
        keyword,
        ...(query.status ? [query.status] : []),
      ];
      const total = (
        await rows<RowDataPacket>(
          db,
          `SELECT COUNT(*) total FROM villages v WHERE ${where}`,
          values,
        )
      )[0]!.total;
      const items = await rows<RowDataPacket>(
        db,
        `SELECT v.*,EXISTS(SELECT 1 FROM tourism_resource_scores rs WHERE rs.village_id=v.id) AS has_resource_evaluation FROM villages v WHERE ${where} ORDER BY v.id DESC LIMIT ? OFFSET ?`,
        [...values, query.pageSize, (query.page - 1) * query.pageSize],
      );
      return { items: items.map((r) => this.mapVillage(r)), total: Number(total), ...query };
    });
  }
  detail(actorId: number, id: number, query: { page: number; pageSize: number }) {
    return transaction(this.tourism.pool, async (db) => {
      await this.actor(db, actorId);
      const village = await this.village(db, actorId, id);
      const tags = await rows<RowDataPacket>(
        db,
        'SELECT tag_id FROM village_tags WHERE village_id=?',
        [id],
      );
      const resources = {} as Record<ResourceKind, unknown[]>;
      for (const kind of Object.keys(resourceTables) as ResourceKind[]) {
        resources[kind] = await rows<RowDataPacket>(
          db,
          `SELECT * FROM ${resourceTables[kind]} WHERE village_id=? ORDER BY id DESC`,
          [id],
        );
        resources[kind] = resources[kind].map((value) => {
          const row = value as RowDataPacket;
          return {
            id: row.id,
            name: row.name,
            description: row.description,
            price: Number(row.price),
            unit: row.unit,
            status: row.status,
            provenance: publicProvenance(row),
            provenanceVersion: provenanceVersion(row),
          };
        });
      }
      return {
        provenanceEnabled: await this.provenanceEnabled(db),
        ...this.mapVillage(village),
        tagIds: tags.map((t) => t.tag_id),
        resources,
        environmentHistory: await environmentHistory(db, id, query),
        resourceEvaluation: await latestResourceEvaluation(db, id),
      };
    });
  }
  private async provenanceEnabled(db: Executor) {
    const columns = await rows<RowDataPacket>(
      db,
      "SELECT TABLE_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('villages','scenic_spots','homestays','foods','activities') AND COLUMN_NAME='data_provenance' AND DATA_TYPE='json'",
    );
    const migration = await rows<RowDataPacket>(
      db,
      'SELECT version FROM schema_migrations WHERE version=?',
      ['011_data_provenance.sql'],
    );
    return columns.length === 5 && migration.length === 1;
  }
  saveProvenance(
    actorId: number,
    villageId: number,
    kind: 'village' | ResourceKind | 'activities',
    id: number,
    version: string,
    input: ProvenanceInput,
  ) {
    return transaction(this.tourism.pool, async (db) => {
      const village = await this.village(db, actorId, villageId, true);
      if (!(await this.provenanceEnabled(db)))
        throw new HttpError(503, '来源元数据迁移尚未完成，暂不能保存');
      const table =
        kind === 'village'
          ? 'villages'
          : kind === 'activities'
            ? 'activities'
            : resourceTables[kind];
      const row =
        kind === 'village'
          ? village
          : (
              await rows<RowDataPacket>(
                db,
                `SELECT * FROM ${table} WHERE id=? AND village_id=? FOR UPDATE`,
                [id, villageId],
              )
            )[0];
      if (!row) throw notFound();
      if (version !== provenanceVersion(row))
        throw new HttpError(409, '资料或来源已变化，请重新加载后核实');
      if (input.kind === 'real' && (row.source_type === 'demo' || village.source_type === 'demo'))
        throw new HttpError(409, '现有演示资料不得直接改标真实，请创建独立真实乡村和资源');
      const stored = {
        ...input,
        contentHash: contentHash(row),
        reviewHistory: provenanceReviewHistory(row),
      };
      await db.execute(`UPDATE ${table} SET data_provenance=? WHERE id=?`, [
        JSON.stringify(stored),
        id,
      ]);
      await this.tourism.audit(db, actorId, 'provenance.save', kind, id);
      return { id };
    });
  }
  sourceReviews(actorId: number, villageId: number) {
    return transaction(this.tourism.pool, async (db) => {
      const actor = await this.actor(db, actorId);
      const village = await this.village(db, actorId, villageId);
      const target = (row: RowDataPacket, kind: ReviewKind) => {
        const state = provenanceReviewState(row),
          source = provenanceSchema.safeParse(provenanceInput(row));
        return {
          id: row.id as number,
          kind,
          label: String(row.name ?? row.title ?? ''),
          version: provenanceVersion(row),
          status: state.status,
          source: source.success ? source.data : null,
          content: provenanceContentSnapshot(row),
          history: state.history.slice().reverse(),
        };
      };
      const targets = [target(village, 'village')];
      for (const [table, kind] of [
        ['scenic_spots', 'scenic-spots'],
        ['homestays', 'homestays'],
        ['foods', 'foods'],
        ['activities', 'activities'],
      ] as const) {
        const resources = await rows<RowDataPacket>(
          db,
          `SELECT * FROM ${table} WHERE village_id=? ORDER BY id LIMIT 1001`,
          [villageId],
        );
        if (resources.length > 1000)
          throw new HttpError(503, '资源超过单次审核清单上限，请分批查看');
        targets.push(...resources.map((row) => target(row, kind)));
      }
      return { canReview: actor.role === 'system_admin', villageId, targets };
    });
  }
  reviewSource(
    actorId: number,
    villageId: number,
    kind: ReviewKind,
    id: number,
    input: ReviewInput,
  ) {
    return transaction(this.tourism.pool, async (db) => {
      await this.actor(db, actorId, true, true);
      const village = await this.village(db, actorId, villageId, true);
      if (kind === 'village' && id !== villageId) throw notFound();
      const table =
        kind === 'village'
          ? 'villages'
          : kind === 'activities'
            ? 'activities'
            : resourceTables[kind];
      const row =
        kind === 'village'
          ? village
          : (
              await rows<RowDataPacket>(
                db,
                `SELECT * FROM ${table} WHERE id=? AND village_id=? FOR UPDATE`,
                [id, villageId],
              )
            )[0];
      if (!row) throw notFound();
      if (input.decision === 'approved' && village.source_type === 'demo')
        throw new HttpError(400, '演示乡村不能核实为真实资料');
      const reviewer = (
        await rows<RowDataPacket>(db, 'SELECT nickname FROM users WHERE id=?', [actorId])
      )[0];
      const prepared = prepareSourceReview(
        row,
        { id: actorId, nickname: String(reviewer?.nickname ?? '') },
        input,
      );
      if (!prepared.replayed) {
        await db.execute(`UPDATE ${table} SET data_provenance=? WHERE id=?`, [
          JSON.stringify(prepared.stored),
          id,
        ]);
        await this.tourism.audit(db, actorId, `provenance.review.${input.decision}`, kind, id);
      }
      return {
        id,
        kind,
        status: prepared.event.decision,
        event: prepared.event,
        replayed: prepared.replayed,
      };
    });
  }
  saveVillage(actorId: number, id: number | null, form: VillageForm) {
    return transaction(this.tourism.pool, async (db) => {
      if (id === null) {
        await this.actor(db, actorId, true, true);
      } else await this.village(db, actorId, id, true);
      if (form.longitude === null || form.latitude === null || form.averageCost === null)
        await assertNullableVillageFields(db);
      const tags = await rows<RowDataPacket>(db, 'SELECT id FROM tags');
      if (form.tagIds.some((t) => !tags.some((row) => row.id === t)))
        throw new HttpError(400, '包含不存在的标签');
      const values = [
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
      ];
      if (id === null) {
        const [insert] = await db.execute<ResultSetHeader>(
          "INSERT INTO villages(name,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,season,opening_hours,status,tourism_score,transport_score,accommodation_score,source_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,'manual')",
          values,
        );
        id = insert.insertId;
      } else
        await db.execute(
          'UPDATE villages SET name=?,subtitle=?,address=?,introduction=?,cover=?,gallery=?,longitude=?,latitude=?,average_cost=?,season=?,opening_hours=?,status=? WHERE id=?',
          [...values, id],
        );
      await db.execute('DELETE FROM village_tags WHERE village_id=?', [id]);
      for (const tagId of form.tagIds)
        await db.execute('INSERT INTO village_tags(village_id,tag_id) VALUES (?,?)', [id, tagId]);
      await this.tourism.audit(db, actorId, 'village.save', 'village', id);
      return { id };
    });
  }
  saveResource(
    actorId: number,
    villageId: number,
    kind: ResourceKind,
    id: number | null,
    form: ResourceForm,
  ) {
    return transaction(this.tourism.pool, async (db) => {
      const village = await this.village(db, actorId, villageId, true);
      if (village.status !== 'active') throw new HttpError(400, '请先启用乡村再维护资源');
      if (id !== null) {
        const resource = (
          await rows<RowDataPacket>(
            db,
            `SELECT id FROM ${resourceTables[kind]} WHERE id=? AND village_id=? FOR UPDATE`,
            [id, villageId],
          )
        )[0];
        if (!resource) throw notFound();
      }
      const values = [form.name, form.description, form.price, form.unit, form.status];
      if (id === null) {
        const [insert] = await db.execute<ResultSetHeader>(
          `INSERT INTO ${resourceTables[kind]}(name,description,price,unit,status,village_id) VALUES (?,?,?,?,?,?)`,
          [...values, villageId],
        );
        id = insert.insertId;
      } else
        await db.execute(
          `UPDATE ${resourceTables[kind]} SET name=?,description=?,price=?,unit=?,status=? WHERE id=? AND village_id=?`,
          [...values, id, villageId],
        );
      await this.tourism.audit(db, actorId, 'resource.save', kind, id);
      return { id };
    });
  }
  users(actorId: number, query: AdminList) {
    return transaction(this.tourism.pool, async (db) => {
      await this.actor(db, actorId, true);
      const keyword = `%${query.keyword.replace(/[=%_]/g, (c) => `=${c}`)}%`;
      const where = `(u.nickname LIKE ? ESCAPE '=' OR c.username LIKE ? ESCAPE '=')${query.status ? ' AND u.status=?' : ''}`;
      const values = [keyword, keyword, ...(query.status ? [query.status] : [])];
      const total = (
        await rows<RowDataPacket>(
          db,
          `SELECT COUNT(*) total FROM users u LEFT JOIN admin_credentials c ON c.user_id=u.id WHERE ${where}`,
          values,
        )
      )[0]!.total;
      const users = await rows<RowDataPacket>(
        db,
        `SELECT u.id,u.nickname,u.role,u.status,u.auth_mode authMode,u.created_at createdAt,c.username FROM users u LEFT JOIN admin_credentials c ON c.user_id=u.id WHERE ${where} ORDER BY u.id DESC LIMIT ? OFFSET ?`,
        [...values, query.pageSize, (query.page - 1) * query.pageSize],
      );
      const grants = await rows<RowDataPacket>(
        db,
        'SELECT g.user_id userId,v.id,v.name,v.status FROM village_admins g JOIN villages v ON v.id=g.village_id',
      );
      return {
        items: users.map((u) => ({
          ...u,
          createdAt: isoDate(u.createdAt),
          villages: grants
            .filter((g) => g.userId === u.id)
            .map((g) => ({ id: g.id, name: g.name, status: g.status })),
        })),
        total: Number(total),
        ...query,
      };
    });
  }
  async createAdministrator(actorId: number, input: AdministratorForm) {
    const hash = await bcrypt.hash(input.password, 12);
    return transaction(this.tourism.pool, async (db) => {
      await this.actor(db, actorId, true, true);
      if (
        (
          await rows<RowDataPacket>(db, 'SELECT user_id FROM admin_credentials WHERE username=?', [
            input.username,
          ])
        ).length
      )
        throw new HttpError(409, '登录账号已存在');
      const [insert] = await db.execute<ResultSetHeader>(
        "INSERT INTO users(nickname,role,auth_mode) VALUES (?,?,'password')",
        [input.nickname, input.role],
      );
      try {
        await db.execute(
          'INSERT INTO admin_credentials(user_id,username,password_hash) VALUES (?,?,?)',
          [insert.insertId, input.username, hash],
        );
      } catch (error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'ER_DUP_ENTRY'
        )
          throw new HttpError(409, '登录账号已存在');
        throw error;
      }
      await this.tourism.audit(db, actorId, 'user.create', 'user', insert.insertId);
      return { id: insert.insertId };
    });
  }
  statistics(actorId: number) {
    return transaction(this.tourism.pool, async (db) => {
      const actor = await this.actor(db, actorId),
        scope = this.scope(actor.role, actorId);
      const villages = await rows<RowDataPacket>(
        db,
        `SELECT v.id,v.name,v.status,v.tourism_score tourismScore,v.transport_score transportScore,v.accommodation_score accommodationScore,v.source_type sourceType,EXISTS(SELECT 1 FROM tourism_resource_scores rs WHERE rs.village_id=v.id) AS has_resource_evaluation FROM villages v WHERE ${scope.sql} ORDER BY v.id`,
        scope.values,
      );
      const items = [];
      for (const v of villages) {
        const environment = await this.tourism.environment(v.id, db);
        const counts: Record<string, number> = {};
        for (const kind of Object.keys(resourceTables) as ResourceKind[])
          counts[kind] = Number(
            (
              await rows<RowDataPacket>(
                db,
                `SELECT COUNT(*) total FROM ${resourceTables[kind]} WHERE village_id=? AND status='active'`,
                [v.id],
              )
            )[0]!.total,
          );
        const favorites = Number(
          (
            await rows<RowDataPacket>(
              db,
              'SELECT COUNT(*) total FROM favorites WHERE village_id=?',
              [v.id],
            )
          )[0]!.total,
        );
        const recommendations = Number(
          (
            await rows<RowDataPacket>(
              db,
              'SELECT COUNT(*) total FROM recommendations WHERE village_id=?',
              [v.id],
            )
          )[0]!.total,
        );
        items.push({
          id: Number(v.id),
          name: String(v.name),
          status: String(v.status),
          sourceType: String(v.sourceType),
          resourceScorePending: resourceScoresPending(
            v.sourceType,
            [Number(v.tourismScore), Number(v.transportScore), Number(v.accommodationScore)],
            Boolean(v.has_resource_evaluation),
          ),
          tourismScore: Number(v.tourismScore),
          environment: {
            totalScore: environment.totalScore,
            status: environment.status,
            sourceType: environment.sourceType,
            recordDate: environment.recordDate,
          },
          counts,
          favorites,
          recommendations,
        });
      }
      const active = items.filter((v) => v.status === 'active');
      const summary = {
        villages: items.length,
        activeVillages: active.length,
        resources: active.reduce(
          (s, v) => s + Object.values(v.counts).reduce((a, b) => a + b, 0),
          0,
        ),
        completeEnvironment: active.filter((v) => v.environment.status === 'complete').length,
        favorites: items.reduce((s, v) => s + v.favorites, 0),
        recommendations: items.reduce((s, v) => s + v.recommendations, 0),
        users:
          actor.role === 'system_admin'
            ? Number((await rows<RowDataPacket>(db, 'SELECT COUNT(*) total FROM users'))[0]!.total)
            : null,
      };
      return {
        summary,
        items,
        scope: actor.role === 'system_admin' ? 'all' : 'authorized',
        generatedAt: new Date().toISOString(),
        notice:
          '仅统计本系统已有记录；推荐次数为登录用户已保存结果中出现该乡村的次数，不代表访问量、订单或游客人数。',
      };
    });
  }
  audits(actorId: number, query: { page: number; pageSize: number }) {
    return transaction(this.tourism.pool, async (db) => {
      await this.actor(db, actorId, true);
      const total = Number(
        (await rows<RowDataPacket>(db, 'SELECT COUNT(*) total FROM audit_logs'))[0]!.total,
      );
      const items = await rows<RowDataPacket>(
        db,
        'SELECT a.id,a.action,a.entity_type entityType,a.entity_id entityId,a.created_at createdAt,u.nickname actor FROM audit_logs a JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT ? OFFSET ?',
        [query.pageSize, (query.page - 1) * query.pageSize],
      );
      return {
        items: items.map((i) => ({ ...i, createdAt: isoDate(i.createdAt) })),
        total,
        ...query,
      };
    });
  }
}
