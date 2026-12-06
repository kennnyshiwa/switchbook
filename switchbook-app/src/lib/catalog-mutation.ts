import { NextResponse } from 'next/server'
import { catalogWriteConflict } from './catalog-lifecycle'

/** All catalog mutations and the exclusive merger use the same transaction lock.
 * The callback only receives the protected transaction client. Nested legacy
 * transaction calls are flattened into this transaction, never the global pool.
 */
export async function withActiveCatalogMutation(
  db: import('@prisma/client').PrismaClient,
  id: string | null | undefined,
  operation: (tx: import('@prisma/client').PrismaClient) => Promise<NextResponse>,
): Promise<NextResponse> {
  return db.$transaction(async tx => {
    await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock_shared(hashtext('switchbook_partner_lifecycle'))")
    const conflict = id ? await catalogWriteConflict(tx, id) : null
    if (conflict) return NextResponse.json(conflict, { status: 409 })
    // Prisma does not support nested interactive transactions. These legacy
    // routes already use callback/array transactions; run them on this exact tx.
    const scoped = new Proxy(tx, {
      get(target, prop) {
        if (prop === '$transaction') return (work: unknown) => typeof work === 'function'
          ? work(scoped) : Promise.all(work as Promise<unknown>[])
        return Reflect.get(target, prop)
      },
    }) as import('@prisma/client').PrismaClient
    return operation(scoped)
  }, { isolationLevel: 'ReadCommitted', maxWait: 10000, timeout: 30000 })
}
