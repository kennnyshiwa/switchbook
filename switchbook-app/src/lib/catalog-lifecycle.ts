import type { Prisma } from '@prisma/client'

/** Legacy records predate lifecycle rows; null means active, not hidden. */
export const activeCatalogWhere: Prisma.MasterSwitchWhereInput = {
  AND: [{ OR: [{ lifecycle: { is: null } }, { lifecycle: { is: { status: 'ACTIVE' } } }] }],
}

type CanonicalRecord = { id: string; status: string; shareableId: string | null; lifecycle: { status: string; mergedIntoId: string | null } | null }
type Lookup = (id: string) => Promise<CanonicalRecord | null>

/** Follow tombstones without changing the partner API's explicit MERGED response. */
export async function followCanonicalMaster(id: string, lookup: Lookup): Promise<CanonicalRecord | null> {
  const visited = new Set<string>()
  let current = id
  while (!visited.has(current)) {
    visited.add(current)
    const record = await lookup(current)
    if (!record || record.lifecycle?.status === 'REMOVED') return null
    if (record.lifecycle?.status !== 'MERGED') {
      // A pending record may still be read by its submitter, never as a merge target.
      return current === id || record.status === 'APPROVED' ? record : null
    }
    if (!record.lifecycle.mergedIntoId) return null
    current = record.lifecycle.mergedIntoId
  }
  return null // Invalid historic cycles must not loop or expose a retired record.
}

export async function resolveCanonicalMaster(db: { masterSwitch: { findUnique: Function } }, id: string) {
  return followCanonicalMaster(id, current => db.masterSwitch.findUnique({
    where: { id: current }, select: { id: true, status: true, shareableId: true, lifecycle: { select: { status: true, mergedIntoId: true } } },
  }))
}

/** Reject stale mutations; a GET may redirect, but a write must not silently change its subject. */
export async function catalogWriteConflict(db: { masterSwitchLifecycle: { findUnique: Function } }, id: string) {
  const lifecycle = await db.masterSwitchLifecycle.findUnique({ where: { masterSwitchId: id }, select: { status: true, mergedIntoId: true } })
  return lifecycle && lifecycle.status !== 'ACTIVE'
    ? { error: 'This catalog switch is no longer active. Use the canonical switch.', status: lifecycle.status, mergedIntoId: lifecycle.mergedIntoId }
    : null
}

