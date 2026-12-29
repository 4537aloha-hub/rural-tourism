import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { rows, transaction, type Executor } from '../config/database.js';
import { TourismRepository, isoDate } from './tourism.js';
import { RecommendationRepository } from './recommendation.js';
import { calculateRecommendations } from '../algorithms/recommendation.js';
import { calculateTrip } from '../algorithms/trip.js';
import type { Activity, Review, TripPlan } from '../types/travel.js';
import type { ActivityInput, ReviewInput, TripInput } from '../validators/travel.js';
import { HttpError, notFound } from '../utils/errors.js';
import { createHash } from 'node:crypto';
import { publicProvenance, provenanceVersion } from '../services/provenance.js';
import { demoVillagePredicate, visibleVillagePredicate } from './villageVisibility.js';

type Page = { page: number; pageSize: number };
const decode = <T>(v: unknown): T => (typeof v === 'string' ? (JSON.parse(v) as T) : (v as T));
const reviewVersion = (r: RowDataPacket) =>
  createHash('sha256')
    .update(
      JSON.stringify([r.rating, r.content, r.status, r.updated_at, r.reviewed_by, r.reviewed_at]),
    )
    .digest('hex');
const activity = (r: RowDataPacket): Activity => ({
  provenance: publicProvenance(r),
  provenanceVersion: provenanceVersion(r),
  id: r.id,
  villageId: r.village_id,
  title: r.title,
  description: r.description,
  startDate: r.start_date,
  endDate: r.end_date,
  price: Number(r.price),
  unit: r.unit,
  sourceType: r.source_type,
  status: r.status,
});
const review = (r: RowDataPacket): Review => ({
  id: r.id,
  rating: r.rating,
  content: r.content,
  nickname: r.nickname,
  status: r.status,
  updatedAt: isoDate(r.updated_at),
  version: reviewVersion(r),
});
export class TravelRepository {
  constructor(private tourism: TourismRepository) {}
  private async user(db: Executor, id: number) {
    const user = (
      await rows<RowDataPacket>(db, 'SELECT status FROM users WHERE id=? FOR UPDATE', [id])
    )[0];
    if (user?.status !== 'active') throw new HttpError(401, '身份已失效');
  }
  private async village(db: Executor, id: number) {
    await this.tourism.assertVillageAvailable(id, db, true);
  }
  private async assertTripVisible(db: Executor, tripId: number) {
    if (this.tourism.includeDemoData) return;
    const hidden = await rows<RowDataPacket>(
      db,
      `SELECT ts.trip_id FROM trip_stops ts JOIN villages v ON v.id=ts.village_id WHERE ts.trip_id=? AND ${demoVillagePredicate('v')} LIMIT 1`,
      [tripId],
    );
    if (hidden.length) throw notFound();
  }
  async activities(villageId: number, adminId?: number, db: Executor = this.tourism.pool) {
    if (adminId !== undefined) await this.tourism.assertScope(adminId, villageId, db);
    await this.village(db, villageId);
    return {
      items: (
        await rows<RowDataPacket>(
          db,
          `SELECT * FROM activities WHERE village_id=? ${adminId === undefined ? "AND status='active'" : ''} ORDER BY start_date,id`,
          [villageId],
        )
      ).map(activity),
    };
  }
  async activity(id: number) {
    const visible = await rows<RowDataPacket>(
      this.tourism.pool,
      `SELECT a.id FROM activities a JOIN villages v ON v.id=a.village_id WHERE a.id=? AND a.status='active' AND v.status='active' AND ${visibleVillagePredicate('v', this.tourism.includeDemoData)}`,
      [id],
    );
    if (!visible.length) throw notFound();
    const r = (
      await rows<RowDataPacket>(
        this.tourism.pool,
        "SELECT a.* FROM activities a JOIN villages v ON v.id=a.village_id WHERE a.id=? AND a.status='active' AND v.status='active'",
        [id],
      )
    )[0];
    if (!r) throw notFound();
    return activity(r);
  }
  async saveActivity(actorId: number, villageId: number, input: ActivityInput, id?: number) {
    return transaction(this.tourism.pool, async (db) => {
      await this.tourism.assertScope(actorId, villageId, db, true);
      await this.village(db, villageId);
      if (
        id !== undefined &&
        !(
          await rows<RowDataPacket>(
            db,
            'SELECT id FROM activities WHERE id=? AND village_id=? FOR UPDATE',
            [id, villageId],
          )
        ).length
      )
        throw notFound();
      const values = [
        input.title,
        input.description,
        input.startDate,
        input.endDate,
        input.price,
        input.unit,
        input.sourceType,
        input.status,
      ];
      if (id === undefined) {
        const [r] = await db.execute<ResultSetHeader>(
          'INSERT INTO activities(title,description,start_date,end_date,price,unit,source_type,status,village_id) VALUES (?,?,?,?,?,?,?,?,?)',
          [...values, villageId],
        );
        id = r.insertId;
      } else
        await db.execute(
          'UPDATE activities SET title=?,description=?,start_date=?,end_date=?,price=?,unit=?,source_type=?,status=? WHERE id=? AND village_id=?',
          [...values, id, villageId],
        );
      await this.tourism.audit(db, actorId, 'activity.save', 'activity', id);
      return activity(
        (await rows<RowDataPacket>(db, 'SELECT * FROM activities WHERE id=?', [id]))[0]!,
      );
    });
  }
  async reviews(villageId: number, page: Page, adminId?: number, status?: string) {
    return transaction(this.tourism.pool, async (db) => {
      if (adminId !== undefined) await this.tourism.assertScope(adminId, villageId, db);
      else await this.village(db, villageId);
      const filter =
        adminId === undefined
          ? "AND r.status='approved' AND u.status='active'"
          : status
            ? 'AND r.status=?'
            : '';
      const params = status && adminId !== undefined ? [villageId, status] : [villageId];
      const where = `FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.village_id=? ${filter}`;
      const count = (await rows<RowDataPacket>(db, `SELECT COUNT(*) AS total ${where}`, params))[0]!
        .total;
      const data = await rows<RowDataPacket>(
        db,
        `SELECT r.*,u.nickname ${where} ORDER BY r.updated_at DESC,r.id DESC LIMIT ? OFFSET ?`,
        [...params, page.pageSize, (page.page - 1) * page.pageSize],
      );
      return { ...page, total: Number(count), items: data.map(review) };
    });
  }
  async ownReview(userId: number, villageId: number) {
    await this.village(this.tourism.pool, villageId);
    const r = (
      await rows<RowDataPacket>(
        this.tourism.pool,
        'SELECT r.*,u.nickname FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.user_id=? AND r.village_id=?',
        [userId, villageId],
      )
    )[0];
    return r ? review(r) : null;
  }
  async saveReview(userId: number, villageId: number, input: ReviewInput) {
    await transaction(this.tourism.pool, async (db) => {
      await this.user(db, userId);
      await this.village(db, villageId);
      await db.execute(
        "INSERT INTO reviews(user_id,village_id,rating,content,status) VALUES (?,?,?,?,'pending') ON DUPLICATE KEY UPDATE rating=VALUES(rating),content=VALUES(content),status='pending',reviewed_by=NULL,reviewed_at=NULL,updated_at=CURRENT_TIMESTAMP(3)",
        [userId, villageId, input.rating, input.content],
      );
    });
    return this.ownReview(userId, villageId);
  }
  async withdrawReview(userId: number, villageId: number) {
    await transaction(this.tourism.pool, async (db) => {
      await this.user(db, userId);
      await this.village(db, villageId);
      await db.execute(
        "UPDATE reviews SET status='withdrawn',updated_at=CURRENT_TIMESTAMP(3) WHERE user_id=? AND village_id=?",
        [userId, villageId],
      );
    });
    return { withdrawn: true };
  }
  async moderate(
    actorId: number,
    villageId: number,
    id: number,
    status: 'approved' | 'rejected',
    version: string,
  ) {
    return transaction(this.tourism.pool, async (db) => {
      await this.tourism.assertScope(actorId, villageId, db, true);
      const r = (
        await rows<RowDataPacket>(
          db,
          'SELECT * FROM reviews WHERE id=? AND village_id=? FOR UPDATE',
          [id, villageId],
        )
      )[0];
      if (!r) throw notFound();
      if (r.status === 'withdrawn') throw new HttpError(409, '游客已撤回评价，无法审核');
      if (reviewVersion(r) !== version)
        throw new HttpError(409, '评价内容或状态已变化，请重新加载后审核');
      await db.execute(
        'UPDATE reviews SET status=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP(3) WHERE id=?',
        [status, actorId, id],
      );
      await this.tourism.audit(db, actorId, `review.${status}`, 'review', id);
      return { id, status };
    });
  }
  async recordVisit(userId: number, villageId: number) {
    return transaction(this.tourism.pool, async (db) => {
      await this.user(db, userId);
      await this.village(db, villageId);
      const snapshot = await this.tourism.village(villageId, db);
      await db.execute(
        "INSERT INTO browsing_history(user_id,village_id,village_snapshot) VALUES (?,?,?) ON DUPLICATE KEY UPDATE village_snapshot=VALUES(village_snapshot),status='active',viewed_at=CURRENT_TIMESTAMP(3)",
        [userId, villageId, JSON.stringify(snapshot)],
      );
      return { villageId, recorded: true };
    });
  }
  async history(userId: number, page: Page) {
    return transaction(this.tourism.pool, async (db) => {
      const total = (
        await rows<RowDataPacket>(
          db,
          `SELECT COUNT(*) AS total FROM browsing_history h JOIN villages v ON v.id=h.village_id WHERE h.user_id=? AND h.status='active' AND ${visibleVillagePredicate('v', this.tourism.includeDemoData)}`,
          [userId],
        )
      )[0]!.total;
      const data = await rows<RowDataPacket>(
        db,
        `SELECT h.*,v.status AS village_status FROM browsing_history h JOIN villages v ON v.id=h.village_id WHERE h.user_id=? AND h.status='active' AND ${visibleVillagePredicate('v', this.tourism.includeDemoData)} ORDER BY h.viewed_at DESC,h.village_id DESC LIMIT ? OFFSET ?`,
        [userId, page.pageSize, (page.page - 1) * page.pageSize],
      );
      return {
        ...page,
        total: Number(total),
        items: data.map((r) => ({
          villageId: r.village_id,
          viewedAt: isoDate(r.viewed_at),
          village: decode(r.village_snapshot),
          available: r.village_status === 'active',
        })),
      };
    });
  }
  async clearHistory(userId: number) {
    await transaction(this.tourism.pool, async (db) => {
      await this.user(db, userId);
      await db.execute("UPDATE browsing_history SET status='deleted' WHERE user_id=?", [userId]);
    });
    return { cleared: true };
  }
  private async compute(db: Executor, input: TripInput) {
    const records = new RecommendationRepository(this.tourism.pool, this.tourism.includeDemoData),
      computed = calculateRecommendations(
        await records.candidates(db),
        await this.tourism.tags(db),
        { preferences: input.preferences, sort: 'recommended', limit: 100 },
      );
    const villages = [];
    for (const r of computed.items) villages.push(await this.tourism.village(r.villageId, db));
    const activities = (
      await rows<RowDataPacket>(
        db,
        `SELECT a.* FROM activities a JOIN villages v ON v.id=a.village_id WHERE a.status='active' AND v.status='active' AND ${visibleVillagePredicate('v', this.tourism.includeDemoData)} ORDER BY a.start_date,a.id`,
      )
    ).map(activity);
    return calculateTrip(villages, computed.items, activities, input);
  }
  preview(input: TripInput) {
    return transaction(this.tourism.pool, (db) => this.compute(db, input));
  }
  async saveTrip(userId: number, input: TripInput) {
    return transaction(this.tourism.pool, async (db) => {
      await this.user(db, userId);
      // 锁定所有候选乡村后再读取价格和推荐快照，保存不信任客户端预览。
      await rows<RowDataPacket>(
        db,
        "SELECT id FROM villages WHERE status='active' ORDER BY id FOR SHARE",
      );
      const preview = await this.compute(db, input);
      if (!preview.plan) throw new HttpError(422, preview.reasons.join(' '));
      const plan = preview.plan;
      const [r] = await db.execute<ResultSetHeader>(
        'INSERT INTO trips(user_id,start_date,days,people_count,budget,estimated_cost,input_snapshot,plan_snapshot,rule_version) VALUES (?,?,?,?,?,?,?,?,?)',
        [
          userId,
          input.startDate,
          input.days,
          input.peopleCount,
          input.totalBudget,
          plan.estimatedCost,
          JSON.stringify(input),
          JSON.stringify(plan),
          plan.ruleVersion,
        ],
      );
      for (const day of plan.days)
        await db.execute('INSERT INTO trip_stops(trip_id,day_number,village_id) VALUES (?,?,?)', [
          r.insertId,
          day.day,
          day.village.id,
        ]);
      return { id: r.insertId, createdAt: new Date().toISOString(), plan };
    });
  }
  async trips(userId: number, page: Page) {
    return transaction(this.tourism.pool, async (db) => {
      const total = (
        await rows<RowDataPacket>(
          db,
          `SELECT COUNT(*) AS total FROM trips t WHERE t.user_id=? AND t.status='active'${this.tourism.includeDemoData ? '' : ` AND NOT EXISTS (SELECT 1 FROM trip_stops ts JOIN villages v ON v.id=ts.village_id WHERE ts.trip_id=t.id AND ${demoVillagePredicate('v')})`}`,
          [userId],
        )
      )[0]!.total;
      const data = await rows<RowDataPacket>(
        db,
        `SELECT t.id,t.created_at,t.plan_snapshot FROM trips t WHERE t.user_id=? AND t.status='active'${this.tourism.includeDemoData ? '' : ` AND NOT EXISTS (SELECT 1 FROM trip_stops ts JOIN villages v ON v.id=ts.village_id WHERE ts.trip_id=t.id AND ${demoVillagePredicate('v')})`} ORDER BY t.created_at DESC,t.id DESC LIMIT ? OFFSET ?`,
        [userId, page.pageSize, (page.page - 1) * page.pageSize],
      );
      return {
        ...page,
        total: Number(total),
        items: data.map((r) => ({
          id: r.id,
          createdAt: isoDate(r.created_at),
          plan: decode<TripPlan>(r.plan_snapshot),
        })),
      };
    });
  }
  async trip(userId: number, id: number) {
    if (!this.tourism.includeDemoData) {
      const hidden = await rows<RowDataPacket>(
        this.tourism.pool,
        `SELECT 1 FROM trip_stops ts JOIN villages v ON v.id=ts.village_id JOIN trips t ON t.id=ts.trip_id WHERE t.id=? AND t.user_id=? AND ${demoVillagePredicate('v')} LIMIT 1`,
        [id, userId],
      );
      if (hidden.length) throw notFound();
    }
    const r = (
      await rows<RowDataPacket>(
        this.tourism.pool,
        "SELECT id,created_at,plan_snapshot FROM trips WHERE id=? AND user_id=? AND status='active'",
        [id, userId],
      )
    )[0];
    if (!r) throw notFound();
    return { id: r.id, createdAt: isoDate(r.created_at), plan: decode<TripPlan>(r.plan_snapshot) };
  }
  async deleteTrip(userId: number, id: number) {
    return transaction(this.tourism.pool, async (db) => {
      await this.user(db, userId);
      const [r] = await db.execute<ResultSetHeader>(
        "UPDATE trips SET status='deleted' WHERE id=? AND user_id=? AND status='active'",
        [id, userId],
      );
      if (!r.affectedRows) throw notFound();
      return { deleted: true };
    });
  }
}
