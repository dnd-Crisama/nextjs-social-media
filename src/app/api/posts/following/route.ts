import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import { getPostDataInclude, PostsPage } from "@/lib/types";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  try {
    const cursor = req.nextUrl.searchParams.get("cursor") || undefined;
    const pageSize = 10;

    const { user } = await validateRequest();

    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Groups the viewer can access as an approved member or creator.
    const [memberRows, createdGroups] = await Promise.all([
      prisma.groupMember.findMany({
        where: { userId: user.id, status: "APPROVED" },
        select: { groupId: true },
      }),
      prisma.group.findMany({
        where: { userId: user.id },
        select: { id: true },
      }),
    ]);

    const accessibleGroupIds = [
      ...new Set([
        ...memberRows.map((row) => row.groupId),
        ...createdGroups.map((group) => group.id),
      ]),
    ];

    const posts = await prisma.post.findMany({
      where: {
        status: "PUBLISHED",
        userId: { not: user.id },
        OR: [
          {
            groupId: null,
            user: {
              followers: { some: { followerId: user.id } },
            },
          },
          {
            user: {
              followers: { some: { followerId: user.id } },
            },
            group: { isPublic: true },
          },
          ...(accessibleGroupIds.length > 0
            ? [
                {
                  user: {
                    followers: { some: { followerId: user.id } },
                  },
                  groupId: { in: accessibleGroupIds },
                  group: { isPublic: false },
                },
              ]
            : []),
        ],
      },
      orderBy: { createdAt: "desc" },
      take: pageSize + 1,
      cursor: cursor ? { id: cursor } : undefined,
      include: getPostDataInclude(user.id),
    });

    const nextCursor = posts.length > pageSize ? posts[pageSize].id : null;

    const data: PostsPage = {
      posts: posts.slice(0, pageSize),
      nextCursor,
    };

    return Response.json(data);
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
