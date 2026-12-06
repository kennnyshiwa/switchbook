import { withActiveCatalogMutation } from '@/lib/catalog-mutation'
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth()
    const { id } = await params
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      )
    }

    // Get the wishlist item
    const wishlistItem = await prisma.wishlist.findFirst({
      where: {
        id,
        userId: session.user.id
      },
      include: {
        masterSwitch: true
      }
    })

    if (!wishlistItem) {
      return NextResponse.json(
        { error: "Wishlist item not found" },
        { status: 404 }
      )
    }

    // If it's linked to a master switch, add that to collection
    if (wishlistItem.masterSwitchId && wishlistItem.masterSwitch) {
    const masterSwitch = wishlistItem.masterSwitch
    return await withActiveCatalogMutation(prisma, wishlistItem.masterSwitchId, async (prisma) => {
      // Check if already in collection
      const existing = await prisma.switch.findFirst({
        where: {
          userId: session.user.id,
          masterSwitchId: wishlistItem.masterSwitchId
        }
      })

      if (existing) {
        return NextResponse.json(
          { error: "This switch is already in your collection" },
          { status: 400 }
        )
      }

      // Create switch from master switch data
      const newSwitch = await prisma.switch.create({
        data: {
          userId: session.user.id,
          masterSwitchId: wishlistItem.masterSwitchId,
          masterSwitchVersion: masterSwitch.version,
          name: masterSwitch.name,
          chineseName: masterSwitch.chineseName,
          type: masterSwitch.type,
          technology: masterSwitch.technology,
          manufacturer: masterSwitch.manufacturer,
          actuationForce: masterSwitch.actuationForce,
          bottomOutForce: masterSwitch.bottomOutForce,
          preTravel: masterSwitch.preTravel,
          bottomOut: masterSwitch.bottomOut,
          springWeight: masterSwitch.springWeight,
          springLength: masterSwitch.springLength,
          notes: masterSwitch.notes,
          topHousing: masterSwitch.topHousing,
          bottomHousing: masterSwitch.bottomHousing,
          stem: masterSwitch.stem,
          topHousingColor: masterSwitch.topHousingColor,
          bottomHousingColor: masterSwitch.bottomHousingColor,
          stemColor: masterSwitch.stemColor,
          stemShape: masterSwitch.stemShape,
          markings: masterSwitch.markings,
          magnetOrientation: masterSwitch.magnetOrientation,
          magnetPosition: masterSwitch.magnetPosition,
          magnetPolarity: masterSwitch.magnetPolarity,
          initialForce: masterSwitch.initialForce,
          initialMagneticFlux: masterSwitch.initialMagneticFlux,
          bottomOutMagneticFlux: masterSwitch.bottomOutMagneticFlux,
          pcbThickness: masterSwitch.pcbThickness,
          compatibility: masterSwitch.compatibility,
          tactileForce: masterSwitch.tactileForce,
          tactilePosition: masterSwitch.tactilePosition,
          progressiveSpring: masterSwitch.progressiveSpring,
          doubleStage: masterSwitch.doubleStage,
          clickType: masterSwitch.clickType,
          // Add custom notes if any
          personalNotes: wishlistItem.customNotes
        }
      })

      // Copy master switch images
      if (masterSwitch.imageUrl) {
        await prisma.switchImage.create({
          data: {
            switchId: newSwitch.id,
            url: masterSwitch.imageUrl,
            type: 'LINKED',
            order: 0
          }
        })
      }

      // Delete from wishlist
      await prisma.wishlist.delete({
        where: { id }
      })

      return NextResponse.json({ 
        success: true, 
        switchId: newSwitch.id 
      })
    })
    } else {
      // For custom wishlist items, create a new switch
      const newSwitch = await prisma.switch.create({
        data: {
          userId: session.user.id,
          name: wishlistItem.customName || "Unnamed Switch",
          manufacturer: wishlistItem.customManufacturer,
          notes: wishlistItem.customNotes
        }
      })

      // Delete from wishlist
      await prisma.wishlist.delete({
        where: { id }
      })

      return NextResponse.json({ 
        success: true, 
        switchId: newSwitch.id 
      })
    }
  } catch (error) {
    console.error('Error moving to collection:', error)
    return NextResponse.json(
      { error: "Failed to move to collection" },
      { status: 500 }
    )
  }
}