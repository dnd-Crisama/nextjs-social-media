import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import streamServerClient from "@/lib/stream";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { user } = await validateRequest();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const { channelId, action } = body;
    if (
      typeof channelId !== "string" ||
      !channelId.trim() ||
      !["update", "addMembers", "removeMember"].includes(action)
    ) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const channel = streamServerClient.channel("messaging", channelId);
    const result = await channel.query({
      state: true,
      watch: false,
      members: { limit: 100 },
      messages: { limit: 1 },
    });
    const members = result.members ?? [];

    if (!members.some((member) => member.user_id === user.id)) {
      return NextResponse.json(
        { error: "Not a channel member" },
        { status: 403 },
      );
    }

    const channelData = channel.data as unknown as
      | Record<string, unknown>
      | undefined;
    const isGroupChat =
      channelData?.is_group_chat === true ||
      (typeof channelData?.name === "string" && !!channelData.name) ||
      members.length > 2;

    if (!isGroupChat) {
      return NextResponse.json(
        { error: "This action is only available for group chats" },
        { status: 400 },
      );
    }

    if (action === "update") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const image = body.image;

      if (
        !name ||
        name.length > 80 ||
        (image !== undefined &&
          image !== null &&
          (typeof image !== "string" ||
            !image.startsWith("https://utfs.io/f/")))
      ) {
        return NextResponse.json(
          { error: "Enter a group name and choose a valid image" },
          { status: 400 },
        );
      }
    } else if (action === "addMembers") {
      if (
        !Array.isArray(body.userIds) ||
        body.userIds.some((id: unknown) => typeof id !== "string")
      ) {
        return NextResponse.json(
          { error: "Choose members to add" },
          { status: 400 },
        );
      }

      const userIds = [...new Set<string>(body.userIds)];
      if (!userIds.length || userIds.length > 50 || userIds.includes(user.id)) {
        return NextResponse.json({ error: "Invalid members" }, { status: 400 });
      }

      const validUsers = await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true },
      });
      if (validUsers.length !== userIds.length) {
        return NextResponse.json(
          { error: "One or more users cannot be added" },
          { status: 400 },
        );
      }
    } else {
      const memberId = body.memberId;
      if (
        typeof memberId !== "string" ||
        memberId === user.id ||
        !members.some((member) => member.user_id === memberId)
      ) {
        return NextResponse.json({ error: "Invalid member" }, { status: 400 });
      }
    }

    return NextResponse.json({ authorized: true });
  } catch (error) {
    console.error("Failed to update group chat", error);
    return NextResponse.json(
      { error: "Unable to update group chat" },
      { status: 500 },
    );
  }
}
