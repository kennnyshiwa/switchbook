/*
 * Seeds the throwaway E2E database: one verified credentials user and a few
 * approved master switches. Refuses to run unless E2E_ALLOW_SEED=1, the
 * database host is local (or the CI compose service) and the database name
 * ends in "_e2e", so it can never touch production.
 */
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

export const E2E_USER = { username: 'e2e_collector', email: 'e2e-collector@example.test' }

export const E2E_SWITCHES = [
  { id: 'e2e-master-aurora', name: 'E2E Aurora Linear', manufacturer: 'E2E Labs', type: 'LINEAR', actuationForce: 45, bottomOutForce: 55, springWeight: '45g', preTravel: 2, bottomOut: 4, topHousing: 'Nylon', bottomHousing: 'Nylon', stem: 'POM' },
  { id: 'e2e-master-borealis', name: 'E2E Borealis Tactile', manufacturer: 'E2E Labs', type: 'TACTILE', actuationForce: 62, bottomOutForce: 67, springWeight: '62g', preTravel: 2, bottomOut: 3.8, topHousing: 'Polycarbonate', bottomHousing: 'Nylon', stem: 'POM' },
  { id: 'e2e-master-comet', name: 'E2E Comet Clicky', manufacturer: 'Nova Switch Co', type: 'CLICKY', actuationForce: 60, bottomOutForce: 70, springWeight: '60g', preTravel: 2.2, bottomOut: 4, topHousing: 'Polycarbonate', bottomHousing: 'Polycarbonate', stem: 'POM' },
  { id: 'e2e-master-drift', name: 'E2E Drift Silent', manufacturer: 'Nova Switch Co', type: 'SILENT_LINEAR', actuationForce: 50, bottomOutForce: 58, springWeight: '50g', preTravel: 2, bottomOut: 3.7, topHousing: 'Nylon', bottomHousing: 'Nylon', stem: 'UPE' },
] as const

const SAFE_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'postgres'])

export function assertThrowawayDatabase(raw: string | undefined) {
  if (process.env.E2E_ALLOW_SEED !== '1') throw new Error('Refusing to seed: set E2E_ALLOW_SEED=1 (E2E databases only)')
  if (process.env.NODE_ENV === 'production' && process.env.CI !== 'true') throw new Error('Refusing to seed with NODE_ENV=production outside CI')
  if (!raw) throw new Error('Refusing to seed: DATABASE_URL is not set')
  const url = new URL(raw)
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
  if (!SAFE_HOSTS.has(url.hostname)) throw new Error('Refusing to seed: database host ' + url.hostname + ' is not local')
  if (!database.endsWith('_e2e')) throw new Error('Refusing to seed: database name must end in _e2e')
}

async function main() {
  assertThrowawayDatabase(process.env.DATABASE_URL)
  const password = process.env.E2E_USER_PASSWORD
  if (!password || password.length < 12) throw new Error('E2E_USER_PASSWORD (12+ chars) is required')

  const prisma = new PrismaClient()
  try {
    const hash = await bcrypt.hash(password, 10)
    const user = await prisma.user.upsert({
      where: { email: E2E_USER.email },
      update: { username: E2E_USER.username, password: hash, emailVerified: new Date(), role: 'USER' },
      create: { ...E2E_USER, password: hash, emailVerified: new Date(), role: 'USER', emailMarketing: false, emailNotifications: false },
    })
    // Start every run from an empty collection so the write path is repeatable.
    await prisma.switch.deleteMany({ where: { userId: user.id } })

    for (const { id, ...data } of E2E_SWITCHES) {
      const fields = { ...data, technology: 'MECHANICAL' as const, status: 'APPROVED' as const, approvedAt: new Date(), submittedById: user.id }
      await prisma.masterSwitch.upsert({ where: { id }, update: fields, create: { id, ...fields } })
    }
    console.log('Seeded E2E user ' + E2E_USER.username + ' and ' + E2E_SWITCHES.length + ' master switches')
  } finally {
    await prisma.$disconnect()
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
