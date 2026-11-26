"use client";

import { Media } from "@/generated/prisma";
import { useState } from "react";
import MediaGrid from "./MediaGrid";
import MediaLightbox from "./MediaLightbox";

interface PostMediaProps {
  attachments: Media[];
}

export default function PostMedia({ attachments }: PostMediaProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  if (!attachments.length) {
    return null;
  }

  return (
    <>
      <MediaGrid attachments={attachments} onOpen={setLightboxIndex} />
      <MediaLightbox
        key={lightboxIndex ?? "closed"}
        attachments={attachments}
        initialIndex={lightboxIndex ?? 0}
        open={lightboxIndex !== null}
        onOpenChange={(open) => {
          if (!open) {
            setLightboxIndex(null);
          }
        }}
      />
    </>
  );
}
