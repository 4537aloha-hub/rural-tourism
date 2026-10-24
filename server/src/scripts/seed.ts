import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import type { Pool, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { rows, transaction } from '../config/database.js';
import type { Role, Village } from '../types/tourism.js';
export interface SeedPasswords {
  system: string;
  villageA: string;
  villageB: string;
}
export async function seed(pool: Pool, passwords: SeedPasswords) {
  for (const password of Object.values(passwords))
    if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72)
      throw new Error('种子管理员密码须为 12～72 字节');
  const data = JSON.parse(
    await readFile(new URL('../../sql/demo-data.json', import.meta.url), 'utf8'),
  ) as { villages: Village[]; tags: { id: number; name: string; symbol: string }[] };
  return transaction(pool, async (db) => {
    for (const tag of data.tags)
      await db.execute(
        'INSERT INTO tags(id,name,symbol) VALUES (?,?,?) ON DUPLICATE KEY UPDATE id=VALUES(id)',
        [tag.id, tag.name, tag.symbol],
      );
    for (const village of data.villages) {
      const v = village;
      const existing = await rows<RowDataPacket>(db, 'SELECT id FROM villages WHERE id=?', [v.id]);
      if (existing.length) continue; // 不覆盖或给既有业务乡村追加演示资源。
      if (v.coordinates === null || v.averageCost === null)
        throw new Error('演示种子缺少坐标或费用，停止导入；不使用零占位');
      await db.execute(
        `INSERT INTO villages(id,name,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,tourism_score,transport_score,accommodation_score,season,opening_hours,source_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'demo')`,
        [
          v.id,
          v.name,
          v.subtitle,
          v.address,
          v.introduction,
          v.cover,
          JSON.stringify(v.gallery),
          v.coordinates.longitude,
          v.coordinates.latitude,
          v.averageCost,
          v.tourismScore,
          v.transportScore,
          v.accommodationScore,
          v.season,
          v.openingHours,
        ],
      );
      for (const tag of v.tagIds)
        await db.execute('INSERT INTO village_tags(village_id,tag_id) VALUES (?,?)', [v.id, tag]);
      const env = v.environment,
        s = env.scores;
      await db.execute(
        `INSERT INTO environmental_scores(village_id,air_score,water_score,soil_score,ecology_score,garbage_score,agriculture_score,total_score,level,status,source_type,source,rule_version,record_date,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          v.id,
          s.air,
          s.water,
          s.soil,
          s.ecology,
          s.garbage,
          s.agriculture,
          env.totalScore,
          env.level,
          env.status,
          env.sourceType,
          env.source,
          env.ruleVersion,
          env.recordDate,
          env.updatedAt.replace('T', ' ').replace('Z', ''),
        ],
      );
      for (const [table, resources] of [
        ['scenic_spots', v.scenicSpots],
        ['homestays', v.homestays],
        ['foods', v.foods],
      ] as const)
        for (const resource of resources)
          await db.execute(
            `INSERT INTO ${table}(village_id,name,description,price,unit) VALUES (?,?,?,?,?)`,
            [v.id, resource.name, resource.description, resource.price, resource.unit],
          );
    }
    // 仅对仍为演示来源的乡村补充一次虚构活动；不覆盖编辑或恢复停用活动。
    for (const v of data.villages) {
      const existing = await rows<RowDataPacket>(
        db,
        "SELECT id FROM villages WHERE id=? AND source_type='demo'",
        [v.id],
      );
      if (!existing.length) continue;
      await db.execute(
        "INSERT INTO activities(village_id,demo_key,title,description,start_date,end_date,price,unit,source_type) VALUES (?,?,?,?,?,?,?,?, 'demo') ON DUPLICATE KEY UPDATE id=id",
        [
          v.id,
          `activity-village-${v.id}`,
          `${v.name}乡野体验（演示）`,
          '虚构活动，用于界面与规则演示；不接受报名，不代表真实举办。',
          '2026-11-01',
          '2026-12-01',
          30,
          '参考费用 / 人',
        ],
      );
    }
    for (const [key, name] of [
      ['visitor-a', '演示旅人 A'],
      ['visitor-b', '演示旅人 B'],
    ])
      await db.execute(
        "INSERT INTO users(demo_key,nickname,role,auth_mode) VALUES (?,?,'tourist','demo') ON DUPLICATE KEY UPDATE id=id",
        [key, name],
      );
    const administrators: [string, string, Role, string, number[]][] = [
      ['demo_system_admin', '演示系统管理员', 'system_admin', passwords.system, []],
      ['demo_village_a', '演示乡村管理员 A', 'village_admin', passwords.villageA, [1, 2]],
      ['demo_village_b', '演示乡村管理员 B', 'village_admin', passwords.villageB, [3]],
    ];
    for (const [username, nickname, role, password, grants] of administrators) {
      const existing = await rows<RowDataPacket>(
        db,
        'SELECT user_id FROM admin_credentials WHERE username=?',
        [username],
      );
      if (existing.length) continue; // 不重设密码、不恢复已撤销授权。
      const [inserted] = await db.execute<ResultSetHeader>(
        "INSERT INTO users(nickname,role,auth_mode) VALUES (?,?,'password')",
        [nickname, role],
      );
      const hash = await bcrypt.hash(password, 12);
      await db.execute(
        'INSERT INTO admin_credentials(user_id,username,password_hash) VALUES (?,?,?)',
        [inserted.insertId, username, hash],
      );
      for (const villageId of grants)
        await db.execute('INSERT INTO village_admins(user_id,village_id) VALUES (?,?)', [
          inserted.insertId,
          villageId,
        ]);
    }
    return { villages: data.villages.length, tags: data.tags.length };
  });
}
