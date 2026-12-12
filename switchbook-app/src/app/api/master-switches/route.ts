import { activeCatalogWhere } from '@/lib/catalog-lifecycle'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from '@/lib/zod'
import { MasterSwitchStatus, Prisma } from '@prisma/client'
import { masterSwitchOrderBy } from '@/lib/master-switch-sort'

// Query params schema
const querySchema = z.object({
  page: z.string().optional().default('1').transform(Number),
  limit: z.string().optional().default('50').transform((val) => {
    if (val === '0' || val === 'all') return 0; // 0 means fetch all
    return Number(val);
  }),
  search: z.string().optional(),
  manufacturer: z.string().optional(),
  type: z.string().optional(),
  technology: z.string().optional(),
  topHousing: z.string().optional(),
  bottomHousing: z.string().optional(),
  stem: z.string().optional(),
  topHousingColor: z.string().optional(),
  bottomHousingColor: z.string().optional(),
  stemColor: z.string().optional(),
  markings: z.string().optional(),
  springWeight: z.string().optional(),
  springLength: z.string().optional(),
  compatibility: z.string().optional(),
  magnetOrientation: z.string().optional(),
  magnetPosition: z.string().optional(),
  magnetPolarity: z.string().optional(),
  pcbThickness: z.string().optional(),
  actuationForceMin: z.string().optional().transform(val => val ? Number(val) : undefined),
  actuationForceMax: z.string().optional().transform(val => val ? Number(val) : undefined),
  tactileForceMin: z.string().optional().transform(val => val ? Number(val) : undefined),
  tactileForceMax: z.string().optional().transform(val => val ? Number(val) : undefined),
  bottomOutForceMin: z.string().optional().transform(val => val ? Number(val) : undefined),
  bottomOutForceMax: z.string().optional().transform(val => val ? Number(val) : undefined),
  progressiveSpring: z.string().optional(),
  doubleStage: z.string().optional(),
  clickType: z.string().optional(),
  preTravelMin: z.string().optional().transform(val => val ? Number(val) : undefined),
  preTravelMax: z.string().optional().transform(val => val ? Number(val) : undefined),
  bottomOutMin: z.string().optional().transform(val => val ? Number(val) : undefined),
  bottomOutMax: z.string().optional().transform(val => val ? Number(val) : undefined),
  initialForceMin: z.string().optional().transform(val => val ? Number(val) : undefined),
  initialForceMax: z.string().optional().transform(val => val ? Number(val) : undefined),
  initialMagneticFluxMin: z.string().optional().transform(val => val ? Number(val) : undefined),
  initialMagneticFluxMax: z.string().optional().transform(val => val ? Number(val) : undefined),
  bottomOutMagneticFluxMin: z.string().optional().transform(val => val ? Number(val) : undefined),
  bottomOutMagneticFluxMax: z.string().optional().transform(val => val ? Number(val) : undefined),
  sort: z.enum(['name', 'viewCount', 'createdAt', 'popular', 'userCount']).optional().default('name'),
  order: z.enum(['asc', 'desc']).optional().default('asc'),
})

export async function GET(request: Request) {
  try {
    const session = await auth()

    // Parse query parameters
    const { searchParams } = new URL(request.url)
    const params = Object.fromEntries(searchParams.entries())
    const parsed = querySchema.safeParse(params)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid query parameters', details: parsed.error.issues },
        { status: 400 }
      )
    }

    const { 
      page, 
      limit, 
      search, 
      manufacturer, 
      type, 
      technology,
      topHousing,
      bottomHousing,
      stem,
      topHousingColor,
      bottomHousingColor,
      stemColor,
      markings,
      springWeight,
      springLength,
      compatibility,
      magnetOrientation,
      magnetPosition,
      magnetPolarity,
      pcbThickness,
      actuationForceMin,
      actuationForceMax,
      tactileForceMin,
      tactileForceMax,
      bottomOutForceMin,
      bottomOutForceMax,
      progressiveSpring,
      doubleStage,
      clickType,
      preTravelMin,
      preTravelMax,
      bottomOutMin,
      bottomOutMax,
      initialForceMin,
      initialForceMax,
      initialMagneticFluxMin,
      initialMagneticFluxMax,
      bottomOutMagneticFluxMin,
      bottomOutMagneticFluxMax,
      sort,
      order 
    } = parsed.data

    // Build where clause
    const where: Prisma.MasterSwitchWhereInput = {
      status: MasterSwitchStatus.APPROVED,
      ...activeCatalogWhere,
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { chineseName: { contains: search, mode: 'insensitive' } },
          { manufacturer: { contains: search, mode: 'insensitive' } },
        ]
      }),
      ...(manufacturer && { manufacturer: { contains: manufacturer, mode: 'insensitive' } }),
      ...(type && { type: type as any }),
      ...(technology && { technology: technology as any }),
      ...(topHousing && { topHousing: { contains: topHousing, mode: 'insensitive' } }),
      ...(bottomHousing && { bottomHousing: { contains: bottomHousing, mode: 'insensitive' } }),
      ...(stem && { stem: { contains: stem, mode: 'insensitive' } }),
      ...(topHousingColor && { topHousingColor: { contains: topHousingColor, mode: 'insensitive' } }),
      ...(bottomHousingColor && { bottomHousingColor: { contains: bottomHousingColor, mode: 'insensitive' } }),
      ...(stemColor && { stemColor: { contains: stemColor, mode: 'insensitive' } }),
      ...(markings && { markings: { contains: markings, mode: 'insensitive' } }),
      ...(springWeight && { springWeight: { contains: springWeight, mode: 'insensitive' } }),
      ...(springLength && { springLength: { contains: springLength, mode: 'insensitive' } }),
      ...(compatibility && { compatibility: { contains: compatibility, mode: 'insensitive' } }),
      ...(magnetOrientation && { magnetOrientation: { contains: magnetOrientation, mode: 'insensitive' } }),
      ...(magnetPosition && { magnetPosition: { contains: magnetPosition, mode: 'insensitive' } }),
      ...(magnetPolarity && { magnetPolarity: { contains: magnetPolarity, mode: 'insensitive' } }),
      ...(pcbThickness && { pcbThickness: { contains: pcbThickness, mode: 'insensitive' } }),
      // Force ranges
      ...((actuationForceMin !== undefined || actuationForceMax !== undefined) && {
        actuationForce: {
          ...(actuationForceMin !== undefined && { gte: actuationForceMin }),
          ...(actuationForceMax !== undefined && { lte: actuationForceMax }),
        }
      }),
      ...((tactileForceMin !== undefined || tactileForceMax !== undefined) && {
        tactileForce: {
          ...(tactileForceMin !== undefined && { gte: tactileForceMin }),
          ...(tactileForceMax !== undefined && { lte: tactileForceMax }),
        }
      }),
      ...((bottomOutForceMin !== undefined || bottomOutForceMax !== undefined) && {
        bottomOutForce: {
          ...(bottomOutForceMin !== undefined && { gte: bottomOutForceMin }),
          ...(bottomOutForceMax !== undefined && { lte: bottomOutForceMax }),
        }
      }),
      ...(progressiveSpring && { progressiveSpring: progressiveSpring === 'true' }),
      ...(doubleStage && { doubleStage: doubleStage === 'true' }),
      ...(clickType && { clickType: clickType as any }),
      ...((preTravelMin !== undefined || preTravelMax !== undefined) && {
        preTravel: {
          ...(preTravelMin !== undefined && { gte: preTravelMin }),
          ...(preTravelMax !== undefined && { lte: preTravelMax }),
        }
      }),
      ...((bottomOutMin !== undefined || bottomOutMax !== undefined) && {
        bottomOut: {
          ...(bottomOutMin !== undefined && { gte: bottomOutMin }),
          ...(bottomOutMax !== undefined && { lte: bottomOutMax }),
        }
      }),
      ...((initialForceMin !== undefined || initialForceMax !== undefined) && {
        initialForce: {
          ...(initialForceMin !== undefined && { gte: initialForceMin }),
          ...(initialForceMax !== undefined && { lte: initialForceMax }),
        }
      }),
      ...((initialMagneticFluxMin !== undefined || initialMagneticFluxMax !== undefined) && {
        initialMagneticFlux: {
          ...(initialMagneticFluxMin !== undefined && { gte: initialMagneticFluxMin }),
          ...(initialMagneticFluxMax !== undefined && { lte: initialMagneticFluxMax }),
        }
      }),
      ...((bottomOutMagneticFluxMin !== undefined || bottomOutMagneticFluxMax !== undefined) && {
        bottomOutMagneticFlux: {
          ...(bottomOutMagneticFluxMin !== undefined && { gte: bottomOutMagneticFluxMin }),
          ...(bottomOutMagneticFluxMax !== undefined && { lte: bottomOutMagneticFluxMax }),
        }
      }),
    }

    // Get total count for pagination
    const totalCount = await prisma.masterSwitch.count({ where })

    // Get master switches with pagination
    const masterSwitches = await prisma.masterSwitch.findMany({
      where,
      orderBy: masterSwitchOrderBy(sort, order),
      skip: limit ? (page - 1) * limit : 0,
      take: limit || undefined,
      include: {
        submittedBy: {
          select: {
            id: true,
            username: true,
          }
        },
        images: {
          orderBy: { order: 'asc' },
        },
        forceCurveMappings: {
          where: {
            OR: [
              { state: 'NO_MATCH' },
              { state: { in: ['AUTO_APPROVED', 'MANUALLY_APPROVED'] }, catalogEntry: { exists: true } },
            ]
          },
          select: { state: true },
        },
        _count: {
          select: {
            userSwitches: true
          }
        }
      }
    })

    // Check which master switches the user already has in their collection
    const userSwitches = session?.user?.id
      ? await prisma.switch.findMany({
          where: {
            userId: session.user.id,
            masterSwitchId: {
              in: masterSwitches.map(ms => ms.id)
            }
          },
          select: {
            masterSwitchId: true
          }
        })
      : []

    // Check which master switches are in the user's wishlist
    const wishlistItems = session?.user?.id
      ? await prisma.wishlist.findMany({
          where: {
            userId: session.user.id,
            masterSwitchId: {
              in: masterSwitches.map(ms => ms.id)
            }
          },
          select: {
            masterSwitchId: true
          }
        })
      : []

    const userSwitchIds = new Set(userSwitches.map(s => s.masterSwitchId))
    const wishlistSwitchIds = new Set(wishlistItems.map(w => w.masterSwitchId).filter(Boolean))

    // Add "inCollection" and "inWishlist" flags to each master switch
    const enrichedSwitches = masterSwitches.map(({ forceCurveMappings, ...ms }) => ({
      ...ms,
      inCollection: userSwitchIds.has(ms.id),
      inWishlist: wishlistSwitchIds.has(ms.id),
      userCount: ms._count.userSwitches,
      hasForceCurve: !forceCurveMappings.some(mapping => mapping.state === 'NO_MATCH') && forceCurveMappings.some(mapping => mapping.state === 'AUTO_APPROVED' || mapping.state === 'MANUALLY_APPROVED'),
    }))

    return NextResponse.json({
      switches: enrichedSwitches,
      pagination: {
        total: totalCount,
        pages: limit ? Math.ceil(totalCount / limit) : 1,
        current: page,
        limit
      }
    })
  } catch (error) {
    console.error('Error fetching master switches:', error)
    return NextResponse.json(
      { error: 'Failed to fetch master switches' },
      { status: 500 }
    )
  }
}
