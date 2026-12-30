"use server";

import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import { getPostDataInclude } from "@/lib/types";
import { createPostSchema, updatePostSchema } from "@/lib/validation";
import { moderatePost } from "@/lib/aiModeration";

export async function submitPost(input: {
  content: string;
  mediaIds: string[];
  groupId?: string;
}) {
  const { user } = await validateRequest();

  if (!user) throw new Error("Unauthorized");

  const { content, mediaIds, groupId } = createPostSchema.parse(input);

  // If posting to a group, check if user is an APPROVED member
  if (groupId) {
    const membership = await prisma.groupMember.findUnique({
      where: {
        groupId_userId: {
          groupId,
          userId: user.id,
        },
      },
    });

    if (!membership || membership.status !== "APPROVED") {
      throw new Error("You are not an approved member of this group");
    }
  }

  const newPost = await prisma.$transaction(async (tx) => {
    // Tạo bài viết 
    const post = await tx.post.create({
      data: {
        content,
        userId: user.id,
        groupId,
        attachments: {
          connect: mediaIds.map((id) => ({ id })),
        },
      },
      include: getPostDataInclude(user.id),
    });

    // Ghi nhận Create Post Activity 
    await tx.userActivity.create({
      data: {
        userId: user.id,
        activityType: "CREATE_POST",
      }
    });

    return post;
  });

  moderatePost(newPost.id, user.id, content)
    .then(({ deleted, banned }) => {
      if (deleted) console.log(`[moderation] Post ${newPost.id} auto-removed`);
      if (banned) console.log(`[moderation] User ${user.id} banned for 24h`);
    })
    .catch((error) => console.error("[moderation] error:", error));

  return newPost;
}

export async function updatePost(input: {
  postId: string;
  content: string;
  mediaIds: string[];
  deletedMediaIds?: string[];
}) {
  const { user } = await validateRequest();

  if (!user) throw new Error("Unauthorized");

  const { postId, content, mediaIds, deletedMediaIds } = updatePostSchema.parse(input);

  const existingPost = await prisma.post.findUnique({
    where: { id: postId },
  });

  if (!existingPost) throw new Error("Post not found");

  if (existingPost.userId !== user.id) throw new Error("Unauthorized");

  const updatedPost = await prisma.$transaction(async (tx) => {
    // Delete removed attachments from the database
    if (deletedMediaIds && deletedMediaIds.length > 0) {
      await tx.media.deleteMany({
        where: {
          id: { in: deletedMediaIds },
        },
      });
    }

    // Update the post with new content and set the correct attachments
    const post = await tx.post.update({
      where: { id: postId },
      data: {
        content,
        updatedAt: new Date(),
        aiScore: null,
        aiFlag: null,
        attachments: {
          set: mediaIds.map((id) => ({ id })),
        },
      },
      include: getPostDataInclude(user.id),
    });

    return post;
  });

  moderatePost(updatedPost.id, user.id, content)
    .then(({ deleted, banned }) => {
      if (deleted) console.log(`[moderation] Post ${updatedPost.id} auto-removed`);
      if (banned) console.log(`[moderation] User ${user.id} banned for 24h`);
    })
    .catch((error) => console.error("[moderation] error:", error));

  return updatedPost;
}
