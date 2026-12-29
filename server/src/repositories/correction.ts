import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import type { ExecuteValues } from 'mysql2';
import { rows, transaction, type Executor } from '../config/database.js';
import type { TourismRepository } from './tourism.js';
import { HttpError, notFound } from '../utils/errors.js';
import type {
  CreateCorrectionInput,
  HandleCorrectionInput,
  ListCorrectionsQuery,
} from '../validators/correction.js';

export interface CorrectionItem {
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

export class CorrectionRepository {
  constructor(private tourism: TourismRepository) {}

  private async ensureTableAvailable(db: Executor) {
    const found = await rows<RowDataPacket>(
      db,
      "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='village_corrections'",
    );
    if (!found.length) {
      throw new HttpError(
        503,
        '纠错反馈表尚未初始化，请先执行 server/sql/014_village_corrections.sql 迁移',
      );
    }
  }

  async create(userId: number, villageId: number, input: CreateCorrectionInput) {
    return transaction(this.tourism.pool, async (db) => {
      await this.ensureTableAvailable(db);
      const village = (
        await rows<RowDataPacket>(db, 'SELECT id FROM villages WHERE id=?', [villageId])
      )[0];
      if (!village) throw notFound();
      const [inserted] = await db.execute<ResultSetHeader>(
        'INSERT INTO village_corrections(village_id,user_id,field_path,description,suggested_value,status) VALUES (?,?,?,?,?,?)',
        [villageId, userId, input.fieldPath, input.description, input.suggestedValue, 'pending'],
      );
      return {
        id: inserted.insertId,
        villageId,
        status: 'pending' as const,
      };
    });
  }

  async listForAdmin(actorId: number, query: ListCorrectionsQuery) {
    return transaction(this.tourism.pool, async (db) => {
      await this.ensureTableAvailable(db);
      const user = (
        await rows<RowDataPacket>(db, 'SELECT role,status FROM users WHERE id=?', [actorId])
      )[0];
      if (!user || user.status !== 'active' || user.role === 'tourist') {
        throw new HttpError(403, '需要管理员权限');
      }

      const conditions: string[] = [];
      const values: ExecuteValues[] = [];
      if (user.role !== 'system_admin') {
        conditions.push(
          'EXISTS(SELECT 1 FROM village_admins g WHERE g.village_id=c.village_id AND g.user_id=?)',
        );
        values.push(actorId);
      }
      if (query.status !== 'all') {
        conditions.push('c.status=?');
        values.push(query.status);
      }

      const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const totalRows = await rows<RowDataPacket>(
        db,
        `SELECT COUNT(*) AS total FROM village_corrections c ${whereSql}`,
        values,
      );
      const total = Number(totalRows[0]?.total ?? 0);
      const offset = (query.page - 1) * query.pageSize;

      const list = await rows<RowDataPacket>(
        db,
        `SELECT c.*, v.name AS village_name, u.nickname AS reporter_nickname
         FROM village_corrections c
         JOIN villages v ON v.id = c.village_id
         JOIN users u ON u.id = c.user_id
         ${whereSql}
         ORDER BY FIELD(c.status,'pending','resolved','dismissed'), c.created_at DESC
         LIMIT ? OFFSET ?`,
        [...values, query.pageSize, offset],
      );

      const items: CorrectionItem[] = list.map((row) => ({
        id: Number(row.id),
        villageId: Number(row.village_id),
        villageName: String(row.village_name ?? ''),
        userId: Number(row.user_id),
        reporterNickname: String(row.reporter_nickname ?? '游客'),
        fieldPath: String(row.field_path),
        description: String(row.description),
        suggestedValue: String(row.suggested_value ?? ''),
        status: row.status as 'pending' | 'resolved' | 'dismissed',
        resolutionNote: String(row.resolution_note ?? ''),
        handledBy: row.handled_by === null ? null : Number(row.handled_by),
        handledAt: row.handled_at ? new Date(row.handled_at).toISOString() : null,
        createdAt: new Date(row.created_at).toISOString(),
      }));

      return {
        items,
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async handle(actorId: number, correctionId: number, input: HandleCorrectionInput) {
    return transaction(this.tourism.pool, async (db) => {
      await this.ensureTableAvailable(db);
      const current = (
        await rows<RowDataPacket>(db, 'SELECT * FROM village_corrections WHERE id=? FOR UPDATE', [
          correctionId,
        ])
      )[0];
      if (!current) throw notFound();
      await this.tourism.assertScope(actorId, Number(current.village_id), db, false);
      await db.execute(
        'UPDATE village_corrections SET status=?,resolution_note=?,handled_by=?,handled_at=NOW() WHERE id=?',
        [input.status, input.resolutionNote, actorId, correctionId],
      );
      await this.tourism.audit(db, actorId, 'correction.handle', 'village_correction', correctionId);
      return { id: correctionId, status: input.status };
    });
  }
}
