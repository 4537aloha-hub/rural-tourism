import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { ExecuteValues } from 'mysql2';
import { rows, transaction, type Executor } from '../config/database.js';
import {
  defaultPreferences,
  type EnvironmentScore,
  type Preferences,
  type Resource,
  type User,
  type Village,
} from '../types/tourism.js';
import { HttpError, notFound } from '../utils/errors.js';
import {
  environmentSourceFilter,
  latestResourceEvaluation,
  mapEnvironmentRow,
  attachEnvironmentEvidence,
} from './evaluation.js';
import { publicProvenance } from '../services/provenance.js';
import { nullableNumber, villageCoordinates } from '../utils/villageData.js';
import { resourceScoresPending } from '../config/evaluation.js';
import { visibleVillagePredicate } from './villageVisibility.js';

export const resourceTables = {
  'scenic-spots': 'scenic_spots',
  homestays: 'homestays',
  foods: 'foods',
} as const;
export type ResourceKind = keyof typeof resourceTables;
export type UserRecord = RowDataPacket &
  User & { status: 'active' | 'disabled'; demoKey: string | null };
const userColumns = 'id,nickname,avatar,role,status,auth_mode AS authMode,demo_key AS demoKey';
export async function assertNullableVillageFields(db: Executor) {
  const columns = await rows<RowDataPacket>(
    db,
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='villages' AND COLUMN_NAME IN ('longitude','latitude','average_cost') AND IS_NULLABLE='YES'",
  );
  const versions = await rows<RowDataPacket>(
    db,
    'SELECT version FROM schema_migrations WHERE version=?',
    ['012_nullable_village_fields.sql'],
  );
  if (columns.length !== 3 || versions.length !== 1)
    throw new HttpError(
      503,
      '待核实字段的数据库迁移尚未完成，暂不能保存空值；请保留待核实状态，不要填写0代替',
    );
}
export const isoDate = (value: unknown): string =>
  new Date(`${String(value).replace(' ', 'T')}Z`).toISOString();
const jsonArray = (value: unknown): string[] =>
  typeof value === 'string' ? (JSON.parse(value) as string[]) : (value as string[]);

export class TourismRepository {
  constructor(
    public pool: Pool,
    public includeDemoData = true,
  ) {}
  async assertVillageAvailable(id: number, db: Executor = this.pool, lock = false) {
    const visibility = this.includeDemoData ? '' : ' AND ' + visibleVillagePredicate('v');
    const row = (
      await rows<RowDataPacket>(
        db,
        "SELECT v.id FROM villages v WHERE v.id=? AND v.status='active'" +
          visibility +
          (lock ? ' FOR SHARE' : ''),
        [id],
      )
    )[0];
    if (!row) throw notFound();
  }
  user(id: number, db: Executor = this.pool) {
    return rows<UserRecord>(db, `SELECT ${userColumns} FROM users WHERE id=?`, [id]).then(
      (result) => result[0],
    );
  }
  demoUser(key: string) {
    return rows<UserRecord>(this.pool, `SELECT ${userColumns} FROM users WHERE demo_key=?`, [
      key,
    ]).then((result) => result[0]);
  }
  async wechatUser(openid: string) {
    return transaction(this.pool, async (db) => {
      // UNIQUE(openid) 保证并发首次登录只有一条身份，不修改已有角色/资料/状态。
      await db.execute(
        "INSERT INTO users(openid,nickname,role,auth_mode) VALUES (?,'微信游客','tourist','wechat') ON DUPLICATE KEY UPDATE id=id",
        [openid],
      );
      const user = (
        await rows<UserRecord>(
          db,
          `SELECT ${userColumns} FROM users WHERE BINARY openid=BINARY ? FOR UPDATE`,
          [openid],
        )
      )[0];
      if (!user || user.authMode !== 'wechat' || user.role !== 'tourist')
        throw new HttpError(401, '微信身份不可用');
      return user;
    });
  }
  async credential(username: string) {
    return (
      await rows<RowDataPacket & { user_id: number; password_hash: string }>(
        this.pool,
        'SELECT user_id,password_hash FROM admin_credentials WHERE username=?',
        [username],
      )
    )[0];
  }
  tags(db: Executor = this.pool) {
    return rows<RowDataPacket & { id: number; name: string; symbol: string }>(
      db,
      'SELECT id,name,symbol FROM tags ORDER BY id',
    );
  }
  async list(
    query: { page: number; pageSize: number; keyword: string; tagId?: number },
    actor?: User,
  ) {
    const filters = ["v.status='active'"];
    if (!this.includeDemoData) filters.push(visibleVillagePredicate('v'));
    const values: ExecuteValues[] = [];
    if (query.keyword) {
      filters.push(
        "(v.name LIKE ? ESCAPE '=' OR v.subtitle LIKE ? ESCAPE '=' OR EXISTS(SELECT 1 FROM village_tags search_vt JOIN tags search_t ON search_t.id=search_vt.tag_id WHERE search_vt.village_id=v.id AND search_t.name LIKE ? ESCAPE '='))",
      );
      const pattern = `%${query.keyword.replace(/[=%_]/g, (char) => `=${char}`)}%`;
      values.push(pattern, pattern, pattern);
    }
    if (query.tagId) {
      filters.push(
        'EXISTS(SELECT 1 FROM village_tags vt WHERE vt.village_id=v.id AND vt.tag_id=?)',
      );
      values.push(query.tagId);
    }
    if (actor?.role === 'village_admin') {
      filters.push(
        'EXISTS(SELECT 1 FROM village_admins va WHERE va.village_id=v.id AND va.user_id=?)',
      );
      values.push(actor.id);
    }
    const where = filters.join(' AND ');
    const count = (
      await rows<RowDataPacket & { total: number }>(
        this.pool,
        `SELECT COUNT(*) AS total FROM villages v WHERE ${where}`,
        values,
      )
    )[0]!.total;
    const selected = await rows<RowDataPacket>(
      this.pool,
      `SELECT v.* FROM villages v WHERE ${where} ORDER BY v.id LIMIT ? OFFSET ?`,
      [...values, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const items = await this.mapInBatches(selected, (row) => this.mapVillage(row));
    return { items, page: query.page, pageSize: query.pageSize, total: Number(count) };
  }
  async village(id: number, db: Executor = this.pool): Promise<Village> {
    const row = (
      await rows<RowDataPacket>(
        db,
        this.includeDemoData
          ? "SELECT * FROM villages WHERE id=? AND status='active'"
          : "SELECT v.* FROM villages v WHERE v.id=? AND v.status='active' AND " + visibleVillagePredicate('v'),
        [id],
      )
    )[0];
    if (!row) throw notFound();
    return this.mapVillage(row, db);
  }
  private async mapInBatches<T>(input: T[], map: (item: T) => Promise<Village>) {
    const output: Village[] = [];
    // 每个乡村有多个关联查询，限制展开并发，避免合法大分页耗尽连接池队列。
    for (let offset = 0; offset < input.length; offset += 4)
      output.push(...(await Promise.all(input.slice(offset, offset + 4).map(map))));
    return output;
  }
  async environment(id: number, db: Executor = this.pool): Promise<EnvironmentScore> {
    const row = (
      await rows<RowDataPacket>(
        db,
        `SELECT e.* FROM environmental_scores e JOIN villages v ON v.id=e.village_id
         WHERE e.village_id=? AND ${environmentSourceFilter('e')}
         ORDER BY e.record_date DESC,e.id DESC LIMIT 1`,
        [id],
      )
    )[0];
    return (await attachEnvironmentEvidence(db, id, [mapEnvironmentRow(row)]))[0]!;
  }
  async resources(
    kind: ResourceKind,
    villageId: number,
    db: Executor = this.pool,
  ): Promise<Resource[]> {
    const selected = await rows<RowDataPacket>(
      db,
      `SELECT * FROM ${resourceTables[kind]} WHERE village_id=? AND status='active' ORDER BY id`,
      [villageId],
    );
    return selected.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      price: Number(row.price),
      unit: row.unit,
      provenance: publicProvenance(row),
    }));
  }
  async resource(kind: ResourceKind, id: number) {
    const visibility = this.includeDemoData ? '' : ' AND ' + visibleVillagePredicate('v');
    const visible = await rows<RowDataPacket>(
      this.pool,
      'SELECT r.id FROM ' +
        resourceTables[kind] +
        " r JOIN villages v ON v.id=r.village_id WHERE r.id=? AND r.status='active' AND v.status='active'" +
        visibility,
      [id],
    );
    if (!visible.length) throw notFound();
    const row = (
      await rows<RowDataPacket & Resource & { villageId: number }>(
        this.pool,
        `SELECT r.* FROM ${resourceTables[kind]} r JOIN villages v ON v.id=r.village_id WHERE r.id=? AND r.status='active' AND v.status='active'`,
        [id],
      )
    )[0];
    if (!row) throw notFound();
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      price: Number(row.price),
      unit: row.unit,
      villageId: row.village_id,
      provenance: publicProvenance(row),
    };
  }
  private async mapVillage(row: RowDataPacket, db: Executor = this.pool): Promise<Village> {
    const [tagRows, environment, scenicSpots, homestays, foods, resourceEvaluation] =
      await Promise.all([
        rows<RowDataPacket & { tag_id: number }>(
          db,
          'SELECT tag_id FROM village_tags WHERE village_id=? ORDER BY tag_id',
          [row.id],
        ),
        this.environment(row.id, db),
        this.resources('scenic-spots', row.id, db),
        this.resources('homestays', row.id, db),
        this.resources('foods', row.id, db),
        latestResourceEvaluation(db, row.id),
      ]);
    return {
      sourceType: row.source_type,
      provenance: publicProvenance(row),
      id: row.id,
      name: row.name,
      subtitle: row.subtitle,
      address: row.address,
      introduction: row.introduction,
      cover: row.cover,
      gallery: jsonArray(row.gallery),
      tagIds: tagRows.map((tag) => tag.tag_id),
      coordinates: villageCoordinates(row.longitude, row.latitude),
      averageCost: nullableNumber(row.average_cost),
      resourceScorePending: resourceScoresPending(
        row.source_type,
        [Number(row.tourism_score), Number(row.transport_score), Number(row.accommodation_score)],
        resourceEvaluation !== null,
      ),
      tourismScore: Number(row.tourism_score),
      transportScore: Number(row.transport_score),
      accommodationScore: Number(row.accommodation_score),
      season: row.season,
      openingHours: row.opening_hours,
      environment,
      resourceEvaluation,
      scenicSpots,
      homestays,
      foods,
    };
  }
  async preferences(userId: number, db: Executor = this.pool): Promise<Preferences> {
    const row = (
      await rows<RowDataPacket>(db, 'SELECT * FROM user_preferences WHERE user_id=?', [userId])
    )[0];
    if (!row) return defaultPreferences();
    const tags = await rows<RowDataPacket & { tag_id: number }>(
      db,
      'SELECT tag_id FROM user_preference_tags WHERE user_id=? ORDER BY tag_id',
      [userId],
    );
    return {
      tagIds: tags.map((tag) => tag.tag_id),
      budgetMin: nullableNumber(row.budget_min),
      budgetMax: nullableNumber(row.budget_max),
      budgetMode: row.budget_mode,
      distanceLimitKm: nullableNumber(row.distance_limit_km),
      origin:
        row.origin_longitude === null
          ? null
          : { longitude: Number(row.origin_longitude), latitude: Number(row.origin_latitude) },
      weightMode: row.weight_mode,
      focusWeights: {
        tourism: Number(row.tourism_weight),
        environment: Number(row.environment_weight),
        transport: Number(row.transport_weight),
        accommodation: Number(row.accommodation_weight),
        price: Number(row.price_weight),
      },
    };
  }
  async savePreferences(userId: number, preference: Preferences) {
    return transaction(this.pool, async (db) => {
      await this.lockUser(userId, db);
      const validTags = new Set((await this.tags(db)).map((tag) => tag.id));
      if (preference.tagIds.some((id) => !validTags.has(id)))
        throw new HttpError(400, '标签不存在');
      const p = preference,
        w = p.focusWeights;
      await db.execute(
        `INSERT INTO user_preferences(user_id,budget_min,budget_max,budget_mode,distance_limit_km,origin_longitude,origin_latitude,weight_mode,tourism_weight,environment_weight,transport_weight,accommodation_weight,price_weight) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE budget_min=VALUES(budget_min),budget_max=VALUES(budget_max),budget_mode=VALUES(budget_mode),distance_limit_km=VALUES(distance_limit_km),origin_longitude=VALUES(origin_longitude),origin_latitude=VALUES(origin_latitude),weight_mode=VALUES(weight_mode),tourism_weight=VALUES(tourism_weight),environment_weight=VALUES(environment_weight),transport_weight=VALUES(transport_weight),accommodation_weight=VALUES(accommodation_weight),price_weight=VALUES(price_weight)`,
        [
          userId,
          p.budgetMin,
          p.budgetMax,
          p.budgetMode,
          p.distanceLimitKm,
          p.origin?.longitude ?? null,
          p.origin?.latitude ?? null,
          p.weightMode,
          w.tourism,
          w.environment,
          w.transport,
          w.accommodation,
          w.price,
        ],
      );
      await db.execute('DELETE FROM user_preference_tags WHERE user_id=?', [userId]);
      for (const tag of p.tagIds)
        await db.execute('INSERT INTO user_preference_tags(user_id,tag_id) VALUES (?,?)', [
          userId,
          tag,
        ]);
      return this.preferences(userId, db);
    });
  }
  async favorites(userId: number) {
    const visibility = this.includeDemoData ? '' : ' AND ' + visibleVillagePredicate('v');
    const ids = await rows<RowDataPacket & { village_id: number }>(
      this.pool,
      "SELECT f.village_id FROM favorites f JOIN villages v ON v.id=f.village_id WHERE f.user_id=? AND v.status='active'" + visibility + ' ORDER BY f.created_at,f.village_id',
      [userId],
    );
    return {
      items: await this.mapInBatches(ids, (row) => this.village(row.village_id)),
      villageIds: ids.map((row) => row.village_id),
    };
  }
  async favorite(userId: number, villageId: number, add: boolean) {
    await transaction(this.pool, async (db) => {
      await this.lockUser(userId, db);
      if (add) {
        await this.village(villageId, db);
        await db.execute(
          'INSERT INTO favorites(user_id,village_id) VALUES (?,?) ON DUPLICATE KEY UPDATE village_id=VALUES(village_id)',
          [userId, villageId],
        );
      } else
        await db.execute('DELETE FROM favorites WHERE user_id=? AND village_id=?', [
          userId,
          villageId,
        ]);
    });
    return { villageId, favorited: add };
  }
  async profile(userId: number, nickname: string, avatar?: string) {
    await transaction(this.pool, async (db) => {
      await this.lockUser(userId, db);
      if (avatar !== undefined) {
        await db.execute('UPDATE users SET nickname=?,avatar=? WHERE id=?', [
          nickname,
          avatar,
          userId,
        ]);
      } else {
        await db.execute('UPDATE users SET nickname=? WHERE id=?', [nickname, userId]);
      }
    });
    return this.user(userId);
  }
  async updateAvatar(userId: number, avatar: string) {
    await transaction(this.pool, async (db) => {
      await this.lockUser(userId, db);
      await db.execute('UPDATE users SET avatar=? WHERE id=?', [avatar, userId]);
    });
    return this.user(userId);
  }
  private async lockUser(id: number, db: Executor) {
    const actor = (
      await rows<UserRecord>(db, `SELECT ${userColumns} FROM users WHERE id=? FOR UPDATE`, [id])
    )[0];
    if (!actor || actor.status !== 'active') throw new HttpError(401, '身份已失效');
    return actor;
  }
  async assertScope(actorId: number, villageId: number, db: Executor = this.pool, lock = false) {
    const actor = lock ? await this.lockUser(actorId, db) : await this.user(actorId, db);
    if (!actor || actor.status !== 'active') throw new HttpError(401, '身份已失效');
    if (actor.role === 'system_admin') return;
    if (actor.role !== 'village_admin') throw new HttpError(403, '需要管理员权限');
    const grants = await rows<RowDataPacket>(
      db,
      `SELECT user_id FROM village_admins WHERE user_id=? AND village_id=?${lock ? ' FOR SHARE' : ''}`,
      [actorId, villageId],
    );
    if (!grants.length) throw new HttpError(403, '未获授权管理这个乡村');
  }
  async audit(db: Executor, actorId: number, action: string, entity: string, id: number) {
    await db.execute(
      'INSERT INTO audit_logs(actor_id,action,entity_type,entity_id) VALUES (?,?,?,?)',
      [actorId, action, entity, id],
    );
  }
  async updateVillage(
    actorId: number,
    id: number,
    data: { name: string; subtitle: string; introduction: string; averageCost: number | null },
  ) {
    await transaction(this.pool, async (db) => {
      await this.assertScope(actorId, id, db, true);
      if (
        !(
          await rows<RowDataPacket>(
            db,
            "SELECT id FROM villages WHERE id=? AND status='active' FOR UPDATE",
            [id],
          )
        ).length
      )
        throw notFound();
      await this.village(id, db);
      if (data.averageCost === null) await assertNullableVillageFields(db);
      await db.execute(
        'UPDATE villages SET name=?,subtitle=?,introduction=?,average_cost=? WHERE id=?',
        [data.name, data.subtitle, data.introduction, data.averageCost, id],
      );
      await this.audit(db, actorId, 'village.update', 'village', id);
    });
    return this.village(id);
  }
  async updateResource(
    actorId: number,
    kind: ResourceKind,
    id: number,
    data: { name: string; description: string; price: number },
  ) {
    await transaction(this.pool, async (db) => {
      const row = (
        await rows<RowDataPacket>(
          db,
          `SELECT village_id FROM ${resourceTables[kind]} WHERE id=? AND status='active'`,
          [id],
        )
      )[0];
      if (!row) throw notFound();
      await this.assertVillageAvailable(row.village_id, db, true);
      await this.assertScope(actorId, row.village_id, db, true);
      if (
        !(
          await rows<RowDataPacket>(
            db,
            "SELECT id FROM villages WHERE id=? AND status='active' FOR UPDATE",
            [row.village_id],
          )
        ).length
      )
        throw notFound();
      if (
        !(
          await rows<RowDataPacket>(
            db,
            `SELECT id FROM ${resourceTables[kind]} WHERE id=? AND village_id=? AND status='active' FOR UPDATE`,
            [id, row.village_id],
          )
        ).length
      )
        throw notFound();
      await db.execute(
        `UPDATE ${resourceTables[kind]} SET name=?,description=?,price=? WHERE id=?`,
        [data.name, data.description, data.price, id],
      );
      await this.audit(db, actorId, 'resource.update', kind, id);
    });
    return this.resource(kind, id);
  }
  async grant(actorId: number, userId: number, villageId: number, add: boolean) {
    await transaction(this.pool, async (db) => {
      const actor = await this.lockUser(actorId, db);
      if (actor.role !== 'system_admin') throw new HttpError(403, '需要系统管理员权限');
      const user = (
        await rows<UserRecord>(db, `SELECT ${userColumns} FROM users WHERE id=? FOR UPDATE`, [
          userId,
        ])
      )[0];
      if (!user) throw notFound();
      if (user.role !== 'village_admin') throw new HttpError(400, '授权对象须为乡村管理员');
      if (add && user.status !== 'active') throw new HttpError(400, '请先启用管理员账号');
      const village = (
        await rows<RowDataPacket>(db, 'SELECT id,status FROM villages WHERE id=? FOR UPDATE', [
          villageId,
        ])
      )[0];
      if (!village) throw notFound();
      if (add && village.status !== 'active') throw new HttpError(400, '请先启用乡村');
      if (add)
        await db.execute(
          'INSERT INTO village_admins(user_id,village_id) VALUES (?,?) ON DUPLICATE KEY UPDATE user_id=VALUES(user_id)',
          [userId, villageId],
        );
      else
        await db.execute('DELETE FROM village_admins WHERE user_id=? AND village_id=?', [
          userId,
          villageId,
        ]);
      await this.audit(db, actorId, add ? 'grant.add' : 'grant.remove', 'village', villageId);
    });
    return { userId, villageId, granted: add };
  }
  async setUserState(actorId: number, userId: number, status: 'active' | 'disabled') {
    await transaction(this.pool, async (db) => {
      const actor = await this.lockUser(actorId, db);
      if (actor.role !== 'system_admin') throw new HttpError(403, '需要系统管理员权限');
      if (actorId === userId) throw new HttpError(400, '不能通过此接口修改自己的状态');
      if (!(await this.user(userId, db))) throw notFound();
      await db.execute('UPDATE users SET status=? WHERE id=?', [status, userId]);
      await this.audit(db, actorId, 'user.status', 'user', userId);
    });
    return { userId, status };
  }
}
