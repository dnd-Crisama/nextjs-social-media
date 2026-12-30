import { validateRequest } from '@/auth';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/admin';
import { Prisma } from '@/generated/prisma';
import { NextResponse } from 'next/server';

const limit = 50;
const userSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  isBanned: true,
  violationCount: true,
};

export async function GET(req: Request) {
  const { user } = await validateRequest();
  requireAdmin(user);

  const { searchParams } = new URL(req.url);
  const cursor = searchParams.get('cursor') || undefined;
  const flag = searchParams.get('flag') || undefined;
  const userId = searchParams.get('userId') || undefined;
  const onlyViolations = searchParams.get('onlyViolations') === 'true';

  const commentWhere: Prisma.CommentModerationLogWhereInput = {};
  const postWhere: Prisma.PostModerationLogWhereInput = {};
  if (flag) {
    commentWhere.aiFlag = flag;
    postWhere.aiFlag = flag;
  } else if (onlyViolations) {
    commentWhere.aiFlag = { in: ['DELETE', 'FLAG'] };
    postWhere.aiFlag = { in: ['DELETE', 'FLAG'] };
  }
  if (userId) {
    commentWhere.userId = userId;
    postWhere.userId = userId;
  }

  if (cursor) {
    const [kind, id] = cursor.includes(':')
      ? cursor.split(':', 2)
      : ['COMMENT', cursor];
    const cursorLog = kind === 'POST'
      ? await prisma.postModerationLog.findUnique({ where: { id }, select: { id: true, createdAt: true } })
      : await prisma.commentModerationLog.findUnique({ where: { id }, select: { id: true, createdAt: true } });

    if (cursorLog) {
      const olderThanCursor = {
        OR: [
          { createdAt: { lt: cursorLog.createdAt } },
          { createdAt: cursorLog.createdAt, id: { lt: cursorLog.id } },
        ],
      };
      Object.assign(commentWhere, olderThanCursor);
      Object.assign(postWhere, olderThanCursor);
    }
  }

  const [commentLogs, postLogs] = await Promise.all([
    prisma.commentModerationLog.findMany({
      where: commentWhere,
      take: limit + 1,
      include: { user: { select: userSelect } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.postModerationLog.findMany({
      where: postWhere,
      take: limit + 1,
      include: { user: { select: userSelect } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
  ]);

  const logs = [
    ...commentLogs.map((log) => ({ ...log, contentType: 'COMMENT' as const })),
    ...postLogs.map((log) => ({ ...log, contentType: 'POST' as const })),
  ].sort((a, b) => {
    const dateDifference = b.createdAt.getTime() - a.createdAt.getTime();
    return dateDifference || b.id.localeCompare(a.id);
  });
  const pageLogs = logs.slice(0, limit);
  const userIds = Array.from(new Set(pageLogs.map((log) => log.userId)));

  const violationTotals = new Map<string, number>();
  if (userIds.length) {
    const [commentViolationTotals, postViolationTotals] = await Promise.all([
      prisma.commentModerationLog.groupBy({
        by: ['userId'],
        where: { userId: { in: userIds }, aiFlag: { in: ['DELETE', 'FLAG'] } },
        _count: { _all: true },
      }),
      prisma.postModerationLog.groupBy({
        by: ['userId'],
        where: { userId: { in: userIds }, aiFlag: { in: ['DELETE', 'FLAG'] } },
        _count: { _all: true },
      }),
    ]);

    for (const item of [...commentViolationTotals, ...postViolationTotals]) {
      violationTotals.set(
        item.userId,
        (violationTotals.get(item.userId) ?? 0) + item._count._all,
      );
    }
  }

  const logsWithTotals = pageLogs.map((log) => ({
    ...log,
    user: {
      ...log.user,
      violationTotal: violationTotals.get(log.userId) ?? 0,
    },
  }));
  const hasMore = logs.length > limit;
  const lastLog = pageLogs.at(-1);

  return NextResponse.json({
    logs: logsWithTotals,
    nextCursor: hasMore && lastLog ? `${lastLog.contentType}:${lastLog.id}` : null,
  });
}
