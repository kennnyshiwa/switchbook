import { withActiveCatalogMutation } from '@/lib/catalog-mutation'
import { catalogWriteConflict } from '@/lib/catalog-lifecycle'
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from '@/lib/zod'
import { sendEditSuggestionRejectionEmail } from '@/lib/email'
import { resolvePartnerCorrection } from '@/lib/partner-api/moderation'

const rejectSchema = z.object({
  reason: z.string().min(1, 'Rejection reason is required')
})

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth()
    if (!session?.user?.id || session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    const body = await req.json()
    const { reason } = rejectSchema.parse(body)

    let notify: (() => Promise<unknown>) | undefined
    const response = await withActiveCatalogMutation(prisma, null, async tx => {
      // Separate requests on this suggestion must also observe its committed status.
      await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `switchbook_edit:${id}`)
      // Get the edit suggestion
      const editSuggestion = await tx.masterSwitchEdit.findUnique({
        where: { id },
        include: {
          masterSwitch: {
            select: {
              id: true,
              name: true
            }
          },
          editedBy: {
            select: {
              email: true
            }
          }
        }
      })

      if (!editSuggestion) {
        return NextResponse.json(
          { error: 'Edit suggestion not found' },
          { status: 404 }
        )
      }

      if (editSuggestion.status !== 'PENDING') {
        return NextResponse.json(
          { error: 'Edit suggestion is not pending' },
          { status: 400 }
        )
      }

      const conflict = await catalogWriteConflict(tx, editSuggestion.masterSwitchId)
      if (conflict) return NextResponse.json(conflict, { status: 409 })

      // Update the edit suggestion status
      await tx.masterSwitchEdit.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectionReason: reason,
          approvedById: session.user.id
        }
      })
      await resolvePartnerCorrection(id, 'REJECTED', reason, tx)

      // Create notification for the editor
      await tx.notification.create({
        data: {
          userId: editSuggestion.editedById,
          type: 'EDIT_REJECTED',
          title: 'Edit Suggestion Rejected',
          message: `Your edit suggestion for "${editSuggestion.masterSwitch.name}" was not approved. Reason: ${reason}`,
          link: `/switches/${editSuggestion.masterSwitchId}`,
          linkText: 'View Switch'
        }
      })

      notify = () => sendEditSuggestionRejectionEmail(editSuggestion.editedBy.email, editSuggestion.masterSwitch.name, editSuggestion.masterSwitchId, reason)
      return NextResponse.json({ message: 'Edit suggestion rejected' })
    })

    // External delivery must never happen before commit, or turn a committed
    // moderation decision into a retryable failure.
    if (response.ok && notify) {
      try { await notify() } catch (error) { console.error('Failed to send edit notification:', error) }
    }
    return response

  } catch (error) {
    console.error('Error rejecting edit suggestion:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: error.issues },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to reject edit suggestion' },
      { status: 500 }
    )
  }
}
