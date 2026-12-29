import type { VillageForm } from '../validators/admin.js';
import type { ProvenanceInput } from '../validators/provenance.js';

export interface VillageImportSeed {
  identityKey: string;
  form: VillageForm;
  provenance: ProvenanceInput;
}

export interface ExistingVillageIdentity {
  id: number;
  name: string;
  address: string;
  data_provenance?: unknown;
}

export interface VillageImportPlanItem {
  identityKey: string;
  name: string;
  address: string;
  action: 'insert' | 'skip' | 'fail';
  reason: string;
  existingId?: number;
}

function identityKeyOf(value: ExistingVillageIdentity) {
  let provenance = value.data_provenance;
  if (typeof provenance === 'string') {
    try {
      provenance = JSON.parse(provenance);
    } catch {
      provenance = null;
    }
  }
  if (provenance && typeof provenance === 'object' && 'identityKey' in provenance) {
    const identityKey = (provenance as { identityKey?: unknown }).identityKey;
    return typeof identityKey === 'string' ? identityKey : null;
  }
  return null;
}

export function planVillageImport(
  seeds: readonly VillageImportSeed[],
  existingRows: readonly ExistingVillageIdentity[],
) {
  const keys = seeds.map((seed) => seed.identityKey);
  const addresses = seeds.map((seed) => seed.form.address);
  const duplicateKeys = new Set(keys.filter((key, index) => keys.indexOf(key) !== index));
  const duplicateAddresses = new Set(
    addresses.filter((address, index) => addresses.indexOf(address) !== index),
  );
  const claimedIds = new Set<number>();
  const items = seeds.map((seed): VillageImportPlanItem => {
    if (duplicateKeys.has(seed.identityKey) || duplicateAddresses.has(seed.form.address))
      return {
        identityKey: seed.identityKey,
        name: seed.form.name,
        address: seed.form.address,
        action: 'fail',
        reason: '导入清单中存在重复稳定标识或完整行政地址',
      };

    const matches = existingRows.filter(
      (row) =>
        identityKeyOf(row) === seed.identityKey ||
        row.address === seed.form.address,
    );
    if (matches.length > 1)
      return {
        identityKey: seed.identityKey,
        name: seed.form.name,
        address: seed.form.address,
        action: 'fail',
        reason: '数据库中存在多个稳定标识/完整地址匹配项，停止并人工查重',
      };
    const existing = matches[0];
    if (existing) {
      if (claimedIds.has(existing.id))
        return {
          identityKey: seed.identityKey,
          name: seed.form.name,
          address: seed.form.address,
          action: 'fail',
          reason: '同一数据库记录匹配多个导入项，停止并人工核查',
        };
      claimedIds.add(existing.id);
      return {
        identityKey: seed.identityKey,
        name: seed.form.name,
        address: seed.form.address,
        action: 'skip',
        reason: '稳定标识或完整行政地址已存在；不覆盖现有记录',
        existingId: existing.id,
      };
    }
    if (existingRows.some((row) => row.name === seed.form.name))
      return {
        identityKey: seed.identityKey,
        name: seed.form.name,
        address: seed.form.address,
        action: 'fail',
        reason: '存在同名乡村但完整行政地址不同的记录，需人工确认后再导入',
      };
    return {
      identityKey: seed.identityKey,
      name: seed.form.name,
      address: seed.form.address,
      action: 'insert',
      reason: '未发现稳定标识或完整行政地址匹配项',
    };
  });
  const counts = {
    added: items.filter((item) => item.action === 'insert').length,
    updated: 0,
    skipped: items.filter((item) => item.action === 'skip').length,
    failed: items.filter((item) => item.action === 'fail').length,
  };
  return { items, counts };
}
