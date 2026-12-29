import assert from 'node:assert/strict';
import test from 'node:test';
import { provenanceSchema, saveProvenanceSchema } from '../src/validators/provenance.js';
import { contentHash, publicProvenance, provenanceVersion } from '../src/services/provenance.js';
import { AdminRepository } from '../src/repositories/admin.js';
import type { TourismRepository } from '../src/repositories/tourism.js';
import { HttpError } from '../src/utils/errors.js';
const input = () => ({
  kind: 'real',
  sources: [
    {
      title: '试点材料',
      publisher: '提供机构',
      url: 'https://example.com/material',
      materialRef: '',
      collectedOn: '2026-10-01',
    },
  ],
  verifiedOn: '2026-10-02',
  verificationNote: '核实记录，仅测试',
  coordinateSystem: 'unknown',
  coordinateNote: '',
  imageType: 'placeholder',
  imageCredit: '',
  imageLicense: '',
  priceNote: '待提供报价',
});

function repositoryFixture(
  options: { migrated?: boolean; denied?: boolean; auditFailure?: boolean; demo?: boolean } = {},
) {
  const row = {
    id: 1,
    name: '新建试点',
    source_type: options.demo ? 'demo' : 'manual',
    status: 'active',
  };
  const state = { writes: 0, commits: 0, rollbacks: 0, audited: false };
  const db = {
    beginTransaction: async () => {},
    commit: async () => {
      state.commits++;
    },
    rollback: async () => {
      state.rollbacks++;
    },
    release: () => {},
    execute: async (sql: string, values: unknown[]) => {
      if (sql.includes('SELECT v.*')) return [[row], []];
      if (sql.includes('information_schema.COLUMNS'))
        return [
          options.migrated === false
            ? []
            : Array.from({ length: 5 }, () => ({ TABLE_NAME: 'test' })),
          [],
        ];
      if (sql.includes('schema_migrations'))
        return [options.migrated === false ? [] : [{ version: '011_data_provenance.sql' }], []];
      if (sql.includes('WHERE id=? AND village_id=?'))
        return [values[0] === 5 && values[1] === 1 ? [{ ...row, id: 5, village_id: 1 }] : [], []];
      if (sql.startsWith('UPDATE')) {
        state.writes++;
        return [{ affectedRows: 1 }, []];
      }
      throw new Error(`Unexpected mock SQL: ${sql}`);
    },
  };
  const tourism = {
    pool: { getConnection: async () => db },
    assertScope: async () => {
      if (options.denied) throw new HttpError(403, '范围不足');
    },
    audit: async () => {
      if (options.auditFailure) throw new Error('audit failed');
      state.audited = true;
    },
  } as unknown as TourismRepository;
  return { repo: new AdminRepository(tourism), row, state };
}
test('未迁移、越权、版本冲突及演示改标均拒绝写入', async () => {
  for (const [options, expected] of [
    [{ migrated: false }, 503],
    [{ denied: true }, 403],
    [{ demo: true }, 409],
  ] as const) {
    const { repo, row, state } = repositoryFixture(options);
    await assert.rejects(
      repo.saveProvenance(
        2,
        1,
        'village',
        1,
        provenanceVersion(row),
        provenanceSchema.parse(input()),
      ),
      (error: unknown) => error instanceof HttpError && error.status === expected,
    );
    assert.equal(state.writes, 0);
    assert.equal(state.commits, 0);
  }
  const { repo, state } = repositoryFixture();
  await assert.rejects(
    repo.saveProvenance(2, 1, 'village', 1, '0'.repeat(64), provenanceSchema.parse(input())),
    (e: unknown) => e instanceof HttpError && e.status === 409,
  );
  assert.equal(state.writes, 0);
});
test('来源保存与审计同事务，审计失败回滚；资源父乡村由数据库核对', async () => {
  const success = repositoryFixture();
  await success.repo.saveProvenance(
    2,
    1,
    'village',
    1,
    provenanceVersion(success.row),
    provenanceSchema.parse(input()),
  );
  assert.equal(success.state.writes, 1);
  assert.equal(success.state.commits, 1);
  assert.ok(success.state.audited);
  const failed = repositoryFixture({ auditFailure: true });
  await assert.rejects(
    failed.repo.saveProvenance(
      2,
      1,
      'village',
      1,
      provenanceVersion(failed.row),
      provenanceSchema.parse(input()),
    ),
  );
  assert.equal(failed.state.commits, 0);
  assert.equal(failed.state.rollbacks, 1);
  const mismatch = repositoryFixture();
  await assert.rejects(
    mismatch.repo.saveProvenance(
      2,
      1,
      'foods',
      99,
      '0'.repeat(64),
      provenanceSchema.parse(input()),
    ),
    (e: unknown) => e instanceof HttpError && e.status === 404,
  );
  assert.equal(mismatch.state.writes, 0);
});
test('来源严格校验，禁止凭证链接、伪造审核/身份及虚构核实日期', () => {
  assert.ok(provenanceSchema.safeParse(input()).success);
  const fieldEvidence = {
    fieldPath: 'address',
    verificationStatus: 'verified',
    verifiedOn: '2026-10-02',
    sourceIndexes: [0],
    reviewStatus: 'pending',
    reviewedOn: null,
    updatedOn: '2026-10-02',
    note: '来源明确支持行政归属',
  };
  assert.ok(provenanceSchema.safeParse({ ...input(), identityKey: 'zhejiang-test-village', fieldEvidence: [fieldEvidence] }).success);
  assert.equal(provenanceSchema.safeParse({ ...input(), fieldEvidence: [{ ...fieldEvidence, sourceIndexes: [1] }] }).success, false);
  assert.equal(provenanceSchema.safeParse({ ...input(), fieldEvidence: [{ ...fieldEvidence, verificationStatus: 'unverified' }] }).success, false);
  for (const change of [
    { sources: [] },
    { verifiedOn: '2099-01-01' },
    { verifiedOn: '2026-02-30' },
    { verificationNote: '' },
    { reviewStatus: 'approved' },
    { reviewHistory: [] },
    { actorId: 1 },
    { imageType: 'field-photo' },
  ])
    assert.equal(provenanceSchema.safeParse({ ...input(), ...change }).success, false);
  for (const url of [
    'javascript:alert(1)',
    'https://user:password@example.com/x',
    'https://example.com/x?token=secret',
  ])
    assert.equal(
      provenanceSchema.safeParse({ ...input(), sources: [{ ...input().sources[0], url }] }).success,
      false,
    );
  assert.equal(
    saveProvenanceSchema.safeParse({ version: '0'.repeat(64), provenance: input(), userId: 2 })
      .success,
    false,
  );
});
test('旧数据保持无来源元数据，核实记录与资料审核不混淆', () => {
  const row = { id: 1, name: '测试' };
  assert.equal(publicProvenance(row), null);
  const stored = { ...row, data_provenance: { ...input(), contentHash: contentHash(row) } };
  assert.equal(publicProvenance(stored)?.verificationStatus, 'unverified');
  assert.equal(publicProvenance(stored)?.reviewStatus, 'pending');
  assert.equal(publicProvenance(stored)?.verifiedOn, null);
});
test('编辑内容自动使核实记录失效，不修改历史JSON', () => {
  const row = { id: 1, name: '测试', price: 50 };
  const detailedInput = {
    ...input(),
    fieldEvidence: [{
      fieldPath: 'name',
      verificationStatus: 'verified' as const,
      verifiedOn: '2026-10-02',
      sourceIndexes: [0],
      reviewStatus: 'approved' as const,
      reviewedOn: '2026-10-02',
      updatedOn: '2026-10-02',
      note: '已核验名称',
    }],
  };
  const stored = { ...row, data_provenance: { ...detailedInput, contentHash: contentHash(row) } };
  const before = structuredClone(stored);
  const changed = publicProvenance({ ...stored, price: 60 });
  assert.equal(changed?.verificationStatus, 'needs-reverification');
  assert.equal(changed?.verifiedOn, null);
  assert.equal(changed?.fieldEvidence?.[0]?.verificationStatus, 'unverified');
  assert.equal(changed?.fieldEvidence?.[0]?.reviewStatus, 'pending');
  assert.deepEqual(stored, before);
  assert.notEqual(provenanceVersion(stored), provenanceVersion({ ...stored, price: 60 }));
});
test('不同JSON读取方式与数值精度表示生成一致版本，来源修改改变版本', () => {
  const row = { id: 1, longitude: 120, gallery: ['a', 'b'] };
  const meta = { ...input(), contentHash: contentHash(row) };
  const stored = { ...row, data_provenance: meta };
  assert.equal(
    provenanceVersion(stored),
    provenanceVersion({
      ...row,
      longitude: '120.0000000',
      gallery: JSON.stringify(row.gallery),
      data_provenance: JSON.stringify(meta),
    }),
  );
  assert.notEqual(
    provenanceVersion(stored),
    provenanceVersion({ ...stored, data_provenance: { ...meta, verificationNote: '另一次核实' } }),
  );
  assert.equal(publicProvenance({ ...row, data_provenance: '{invalid' }), null);
});
