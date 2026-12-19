import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  try {
    const { user } = await validateRequest();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    const pattern = `%${q}%`;
    const startsWithPattern = `${q}%`;
    const userIds = q
      ? (
          await prisma.$queryRaw<{ id: string }[]>`
            SELECT id
            FROM users
            WHERE id <> ${user.id}
              AND (
                unaccent(lower("displayName")) LIKE unaccent(lower(${pattern}))
                OR unaccent(lower(username)) LIKE unaccent(lower(${pattern}))
              )
            ORDER BY
              CASE WHEN unaccent(lower("displayName")) = unaccent(lower(${q})) THEN 0 ELSE 1 END,
              CASE WHEN unaccent(lower("displayName")) LIKE unaccent(lower(${startsWithPattern})) THEN 0 ELSE 1 END,
              "createdAt" DESC
            LIMIT 15
          `
        ).map(({ id }) => id)
      : (
          await prisma.user.findMany({
            where: { id: { not: user.id } },
            select: { id: true },
            orderBy: { createdAt: "desc" },
            take: 15,
          })
        ).map(({ id }) => id);

    const users = await prisma.user.findMany({
      where: {
        id: { in: userIds },
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarUrl: true,
      },
    });

    const usersById = new Map(users.map((user) => [user.id, user]));
    const orderedUsers = userIds.flatMap((id) => {
      const user = usersById.get(id);
      return user ? [user] : [];
    });

    return NextResponse.json({
      users: orderedUsers.map(({ displayName, avatarUrl, ...user }) => ({
        ...user,
        name: displayName,
        image: avatarUrl,
      })),
    });
  } catch (error) {
    console.error("Failed to load users for a new chat", error);
    return NextResponse.json(
      { error: "Unable to load users" },
      { status: 500 },
    );
  }
}
