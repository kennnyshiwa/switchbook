import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { MasterSwitchStatus } from '@prisma/client'
import { z } from '@/lib/zod'
import { sendMasterSwitchRejectionEmail } from '@/lib/email'
import { resolvePartnerSubmission } from '@/lib/partner-api/moderation'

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

    // Check if submission exists and is pending
    const submission = await prisma.masterSwitch.findUnique({
      where: { id },
      select: {
        status: true,
        name: true,
        manufacturer: true,
        submittedById: true,
        submittedBy: {
          select: {
            email: true,
            username: true
          }
        }
      }
    })

    if (!submission) {
      return NextResponse.json(
        { error: 'Submission not found' },
        { status: 404 }
      )
    }

    if (submission.status !== MasterSwitchStatus.PENDING) {
      return NextResponse.json(
        { error: 'Submission is not pending' },
        { status: 400 }
      )
    }

    // Update submission status and unlink collection switches that point at it,
    // so they become normal editable personal switches instead of staying tied
    // to a rejected master.
    const [updatedSubmission] = await prisma.$transaction([
      prisma.masterSwitch.update({
        where: { id },
        data: {
          status: MasterSwitchStatus.REJECTED,
          rejectionReason: reason,
          approvedById: session.user.id,
          approvedAt: new Date(),
        }
      }),
      prisma.switch.updateMany({
        where: { masterSwitchId: id },
        data: { masterSwitchId: null, masterSwitchVersion: null },
      }),
    ])
    await resolvePartnerSubmission(id, 'REJECTED', reason)

    // Create notification for submitter
    await prisma.notification.create({
      data: {
        userId: submission.submittedById,
        type: 'SUBMISSION_REJECTED',
        title: 'Master Switch Submission Rejected',
        message: `Your submission for "${submission.name}" was not approved. Reason: ${reason}`,
        link: `/dashboard/submissions`,
        linkText: 'View Submissions'
      }
    })

    // Send email notification to submitter about rejection with reason
    await sendMasterSwitchRejectionEmail(
      submission.submittedBy.email,
      submission.name,
      reason
    )

    return NextResponse.json({
      message: 'Submission rejected',
      submission: updatedSubmission
    })

  } catch (error) {
    console.error('Error rejecting submission:', error)
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data', details: error.issues },
        { status: 400 }
      )
    }
    
    return NextResponse.json(
      { error: 'Failed to reject submission' },
      { status: 500 }
    )
  }
}
