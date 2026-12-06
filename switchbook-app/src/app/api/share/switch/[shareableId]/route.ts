import { resolveCanonicalMaster } from '@/lib/catalog-lifecycle'
import { withActiveCatalogMutation } from '@/lib/catalog-mutation'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ shareableId: string }> }
) {
  try {
    return await withActiveCatalogMutation(prisma, null, async (prisma) => {
    const { shareableId } = await params

    if (!shareableId) {
      return NextResponse.json(
        { error: 'Shareable ID is required' },
        { status: 400 }
      )
    }

    const original = await prisma.masterSwitch.findUnique({ where: { shareableId }, select: { id: true } })
    const canonical = original && await resolveCanonicalMaster(prisma, original.id)
    if (!canonical) return NextResponse.json({ error: 'Switch not found' }, { status: 404 })

    // Find the canonical master switch
    const masterSwitch = await prisma.masterSwitch.findFirst({
      where: { 
        id: canonical.id,
        // Only show approved switches
        status: 'APPROVED'
      },
      include: {
        submittedBy: {
          select: {
            id: true,
            username: true
          }
        },
        images: true
      }
    })

    if (!masterSwitch) {
      return NextResponse.json(
        { error: 'Switch not found' },
        { status: 404 }
      )
    }

    // Record the view before the protected transaction completes.
    await prisma.masterSwitch.update({
      where: { id: masterSwitch.id },
      data: { viewCount: { increment: 1 } }
    })

    return NextResponse.json(masterSwitch)
    })

  } catch (error) {
    console.error('Error fetching shared master switch:', error)
    return NextResponse.json(
      { error: 'Failed to fetch switch' },
      { status: 500 }
    )
  }
}