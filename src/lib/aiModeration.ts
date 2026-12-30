import prisma from '@/lib/prisma';

const BAN_THRESHOLD = 3;
const BAN_DURATION_MS = 24 * 60 * 60 * 1000;

interface AIResult {
  score: number;
  action: 'ALLOW' | 'FLAG' | 'DELETE';
  label?: string;
}

export async function scoreText(text: string): Promise<AIResult | null> {
  const apiUrl = process.env.AI_MODERATION_URL?.replace(/\/+$/, '');
  if (!apiUrl) {
    console.error('[aiModeration] AI_MODERATION_URL is not configured');
    return null;
  }

  try {
    const res = await fetch(`${apiUrl}/predict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.AI_MODERATION_SECRET
          ? { 'X-API-Key': process.env.AI_MODERATION_SECRET }
          : {}),
      },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`AI API error: ${res.status}`);

    const result = await res.json() as Partial<AIResult>;
    if (
      typeof result.score !== 'number' ||
      !Number.isFinite(result.score) ||
      !['ALLOW', 'FLAG', 'DELETE'].includes(result.action ?? '')
    ) {
      throw new Error('AI API returned an invalid moderation result');
    }

    return result as AIResult;
  } catch (error) {
    console.error('[aiModeration] scoreText failed:', error);
    return null;
  }
}

export const scoreComment = scoreText;

export async function moderateComment(
  commentId: string,
  userId: string,
  content: string
): Promise<{ deleted: boolean; banned: boolean }> {
  const result = await scoreText(content);
  if (!result) {
    await prisma.comment.update({
      where: { id: commentId },
      data: { aiScore: null, aiFlag: 'ALLOW' },
    });
    return { deleted: false, banned: false };
  }

  await prisma.comment.update({
    where: { id: commentId },
    data: { aiScore: result.score, aiFlag: result.action },
  });

  if (result.action === 'DELETE' || result.action === 'FLAG') {
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        violationCount: { increment: 1 },
        totalViolations: { increment: 1 },
      },
    });

    await prisma.commentModerationLog.create({
      data: {
        commentId,
        userId,
        content,
        aiScore: result.score,
        aiFlag: result.action,
        action: result.action === 'DELETE' ? 'AUTO_DELETED' : 'FLAGGED',
      },
    });

    if (result.action !== 'DELETE') {
      return { deleted: false, banned: false };
    }

    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      select: { postId: true },
    });

    if (!comment) {
      return { deleted: false, banned: false };
    }

    await prisma.notification.deleteMany({
      where: {
        type: { in: ['COMMENT', 'MENTION'] },
        issuerId: userId,
        postId: comment.postId,
      },
    });
    await prisma.comment.delete({ where: { id: commentId } });
    await prisma.notification.create({
      data: {
        issuerId: userId,
        recipientId: userId,
        type: 'MODERATION',
      },
    });

    if (updatedUser.violationCount >= BAN_THRESHOLD) {
      const banUntil = new Date(Date.now() + BAN_DURATION_MS);
      await prisma.user.update({
        where: { id: userId },
        data: { isBanned: true, bannedUntil: banUntil },
      });
      await prisma.session.deleteMany({ where: { userId } });
      return { deleted: true, banned: true };
    }

    return { deleted: true, banned: false };
  }

  await prisma.commentModerationLog.create({
    data: {
      commentId,
      userId,
      content,
      aiScore: result.score,
      aiFlag: 'ALLOW',
      action: 'KEPT',
    },
  });
  return { deleted: false, banned: false };
}

export async function moderatePost(
  postId: string,
  userId: string,
  content: string
): Promise<{ deleted: boolean; banned: boolean }> {
  const result = await scoreText(content);

  if (!result) {
    await prisma.post.updateMany({
      where: { id: postId, content, status: 'PUBLISHED' },
      data: { aiScore: null, aiFlag: 'ALLOW' },
    });
    return { deleted: false, banned: false };
  }

  return prisma.$transaction(async (tx) => {
    const updateResult = await tx.post.updateMany({
      // Ignore stale AI responses if the author edited the post while scoring ran.
      where: { id: postId, content, status: 'PUBLISHED' },
      data: {
        aiScore: result.score,
        aiFlag: result.action,
        ...(result.action === 'DELETE' ? { status: 'REMOVED' as const } : {}),
      },
    });

    if (updateResult.count === 0) {
      return { deleted: false, banned: false };
    }

    let banned = false;
    if (result.action === 'FLAG' || result.action === 'DELETE') {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          violationCount: { increment: 1 },
          totalViolations: { increment: 1 },
        },
      });

      await tx.postModerationLog.create({
        data: {
          postId,
          userId,
          content,
          aiScore: result.score,
          aiFlag: result.action,
          action: result.action === 'DELETE' ? 'AUTO_REMOVED' : 'FLAGGED',
        },
      });

      if (result.action === 'DELETE') {
        await tx.notification.create({
          data: {
            issuerId: userId,
            recipientId: userId,
            type: 'MODERATION',
          },
        });

        if (updatedUser.violationCount >= BAN_THRESHOLD) {
          await tx.user.update({
            where: { id: userId },
            data: {
              isBanned: true,
              bannedUntil: new Date(Date.now() + BAN_DURATION_MS),
            },
          });
          await tx.session.deleteMany({ where: { userId } });
          banned = true;
        }
      }
    } else {
      await tx.postModerationLog.create({
        data: {
          postId,
          userId,
          content,
          aiScore: result.score,
          aiFlag: 'ALLOW',
          action: 'KEPT',
        },
      });
    }

    return { deleted: result.action === 'DELETE', banned };
  });
}
