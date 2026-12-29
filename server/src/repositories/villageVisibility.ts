/**
 * Demo state is determined by explicit provenance first, then by the legacy
 * source_type field. Keep this predicate shared by every public village query.
 */
export function villageSourcePredicate(alias = 'v') {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(alias)) throw new Error('Invalid SQL alias');
  return (
    "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(" +
    alias +
    ".data_provenance, '$.kind')), CASE WHEN " +
    alias +
    ".source_type='demo' THEN 'demo' ELSE 'real' END)"
  );
}

export function visibleVillagePredicate(alias = 'v', includeDemoData = false) {
  return includeDemoData ? '1=1' : 'NOT (' + demoVillagePredicate(alias) + ')';
}

export function demoVillagePredicate(alias = 'v') {
  return villageSourcePredicate(alias) + "='demo'";
}

export function isDemoVillage(value: {
  source_type?: unknown;
  data_provenance?: unknown;
}) {
  let provenance = value.data_provenance;
  if (typeof provenance === 'string') {
    try {
      provenance = JSON.parse(provenance);
    } catch {
      provenance = null;
    }
  }
  if (provenance && typeof provenance === 'object' && 'kind' in provenance)
    return (provenance as { kind?: unknown }).kind === 'demo';
  return value.source_type === 'demo';
}
