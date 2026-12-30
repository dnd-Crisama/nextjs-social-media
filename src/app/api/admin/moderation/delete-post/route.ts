import { validateRequest } from '@/auth';
import { requireAdmin } from '@/lib/admin';
import prisma from '@/lib/prisma';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const { user } = await validateRequest();
  requireAdmin(user);

  const body = await req.json().catch(() => null);
  const postId = body?.postId;
  if (typeof postId !== 'string' || !postId) {
    return NextResponse.json({ error: 'postId is required' }, { status: 400 });
  }

  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, userId: true, content: true, status: true },
  });

  if (!post) {
    return NextResponse.json({ error: 'Post not found' }, { status: 404 });
  }

  if (post.status !== 'REMOVED') {
    await prisma.$transaction([
      prisma.post.update({
        where: { id: postId },
        data: { status: 'REMOVED' },
      }),
      prisma.auditLog.create({
        data: {
          adminId: user.id,
          action: 'DELETE_POST',
          targetType: 'Post',
          targetId: postId,
          detail: `Removed post by user ${post.userId}: "${post.content.substring(0, 100)}"`,
        },
      }),
    ]);
  }

  return NextResponse.json({ success: true, postId });
}
