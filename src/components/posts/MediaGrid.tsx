"use client";

import { Media } from "@/generated/prisma";
import { cn } from "@/lib/utils";
import { Maximize2 } from "lucide-react";
import Image from "next/image";
import { useMemo, useState } from "react";

interface MediaGridProps {
  attachments: Media[];
  onOpen: (index: number) => void;
}

export default function MediaGrid({ attachments, onOpen }: MediaGridProps) {
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const visibleAttachments = attachments.slice(0, 4);
  const layout = useMediaGridLayout(attachments, ratios);

  const handleRatio = (mediaId: string, ratio: number) => {
    if (!Number.isFinite(ratio) || ratio <= 0) {
      return;
    }

    setRatios((current) =>
      current[mediaId] === ratio ? current : { ...current, [mediaId]: ratio },
    );
  };

  return (
    <div className={getGridClassName(layout)}>
      {visibleAttachments.map((media, index) => {
        const isOverflowTile = attachments.length > 4 && index === 3;
        const overflowCount = attachments.length - 3;

        return (
          <MediaTile
            key={media.id}
            media={media}
            index={index}
            layout={layout}
            isSingle={attachments.length === 1}
            overflowCount={isOverflowTile ? overflowCount : null}
            onOpen={() => onOpen(index)}
            onRatio={(ratio) => handleRatio(media.id, ratio)}
          />
        );
      })}
    </div>
  );
}

type MediaGridLayout =
  | "single"
  | "pair-columns"
  | "pair-rows"
  | "triple"
  | "quad";

function useMediaGridLayout(
  attachments: Media[],
  ratios: Record<string, number>,
): MediaGridLayout {
  return useMemo(() => {
    if (attachments.length === 1) {
      return "single";
    }

    if (attachments.length === 2) {
      const knownRatios = attachments
        .map((attachment) => ratios[attachment.id])
        .filter((ratio): ratio is number => typeof ratio === "number");

      if (!knownRatios.length) {
        return "pair-columns";
      }

      const averageRatio =
        knownRatios.reduce((total, ratio) => total + ratio, 0) /
        knownRatios.length;

      return averageRatio > 1.25 ? "pair-rows" : "pair-columns";
    }

    if (attachments.length === 3) {
      return "triple";
    }

    return "quad";
  }, [attachments, ratios]);
}

function getGridClassName(layout: MediaGridLayout) {
  return cn(
    "overflow-hidden rounded-xl bg-card",
    layout !== "single" && "grid gap-1",
    layout === "single" && "relative",
    layout === "pair-columns" && "grid-cols-2 h-[18rem] sm:h-[24rem]",
    layout === "pair-rows" && "grid-rows-2 h-[24rem] sm:h-[30rem]",
    layout === "triple" && "grid-cols-2 grid-rows-2 h-[20rem] sm:h-[28rem]",
    layout === "quad" && "grid-cols-2 grid-rows-2 h-[20rem] sm:h-[28rem]",
  );
}

interface MediaTileProps {
  media: Media;
  index: number;
  layout: MediaGridLayout;
  isSingle: boolean;
  overflowCount: number | null;
  onOpen: () => void;
  onRatio: (ratio: number) => void;
}

function MediaTile({
  media,
  index,
  layout,
  isSingle,
  overflowCount,
  onOpen,
  onRatio,
}: MediaTileProps) {
  const tileClassName = cn(
    "relative block size-full overflow-hidden bg-secondary text-left",
    layout === "single" &&
      "aspect-[4/3] max-h-[34rem] min-h-[14rem] w-full sm:aspect-[16/10]",
    layout === "triple" && index === 0 && "row-span-2",
  );

  if (media.type === "VIDEO") {
    return (
      <div className={tileClassName}>
        <video
          src={media.url}
          className={cn(
            "size-full",
            isSingle ? "object-contain" : "object-cover",
          )}
          autoPlay
          controls
          loop
          muted
          playsInline
          preload="auto"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            onRatio(video.videoWidth / video.videoHeight);
          }}
          onCanPlay={(event) => {
            const video = event.currentTarget;
            const playPromise = video.play();

            if (playPromise) {
              playPromise.catch(() => undefined);
            }
          }}
        />
        {overflowCount === null && (
          <button
            type="button"
            className="absolute right-2 top-2 flex size-9 items-center justify-center rounded-full bg-black/55 text-white shadow-sm backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            onClick={onOpen}
            aria-label={`Open attachment ${index + 1} in media viewer`}
          >
            <Maximize2 className="size-4" />
          </button>
        )}
        {overflowCount !== null && (
          <button
            type="button"
            className="absolute inset-0 flex items-center justify-center bg-black/60 text-4xl font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            onClick={onOpen}
            aria-label={`Open attachment ${index + 1} in media viewer`}
          >
            +{overflowCount}
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={cn(
        tileClassName,
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      )}
      onClick={onOpen}
      aria-label={`Open attachment ${index + 1}`}
    >
      <Image
        src={media.url}
        alt={`Post attachment ${index + 1}`}
        fill
        sizes={
          isSingle
            ? "(min-width: 640px) 640px, 100vw"
            : "(min-width: 640px) 320px, 50vw"
        }
        className={isSingle ? "object-contain" : "object-cover"}
        onLoad={(event) => {
          const image = event.currentTarget;
          onRatio(image.naturalWidth / image.naturalHeight);
        }}
      />
      {overflowCount !== null && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-4xl font-semibold text-white">
          +{overflowCount}
        </span>
      )}
    </button>
  );
}
