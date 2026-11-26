"use client";

import { Media } from "@/generated/prisma";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface MediaLightboxProps {
  attachments: Media[];
  initialIndex: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function MediaLightbox({
  attachments,
  initialIndex,
  open,
  onOpenChange,
}: MediaLightboxProps) {
  const [mounted, setMounted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [isLoading, setIsLoading] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const lastIndex = attachments.length - 1;
  const currentMedia = attachments[currentIndex];
  const canGoPrevious = currentIndex > 0;
  const canGoNext = currentIndex < lastIndex;

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  const goPrevious = useCallback(() => {
    setCurrentIndex((index) => Math.max(index - 1, 0));
  }, []);

  const goNext = useCallback(() => {
    setCurrentIndex((index) => Math.min(index + 1, lastIndex));
  }, [lastIndex]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    setCurrentIndex(Math.min(Math.max(initialIndex, 0), lastIndex));
  }, [initialIndex, lastIndex, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setIsLoading(true);
  }, [currentMedia?.id, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }

      if (event.key === "ArrowLeft" && canGoPrevious) {
        event.preventDefault();
        goPrevious();
      }

      if (event.key === "ArrowRight" && canGoNext) {
        event.preventDefault();
        goNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [canGoNext, canGoPrevious, close, goNext, goPrevious, open]);

  useEffect(() => {
    if (!open || currentMedia?.type !== "VIDEO") {
      return;
    }

    const video = videoRef.current;

    if (!video) {
      return;
    }

    video.muted = true;
    const playPromise = video.play();

    if (playPromise) {
      playPromise.catch(() => undefined);
    }

    return () => {
      video.pause();
      video.muted = true;
    };
  }, [currentMedia?.id, currentMedia?.type, open]);

  if (!mounted || !open || !currentMedia) {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Post media viewer"
    >
      <div className="absolute right-3 top-3 z-20 flex items-center gap-2 sm:right-5 sm:top-5">
        <span className="rounded-full bg-white/10 px-3 py-1 text-sm font-medium text-white backdrop-blur-sm">
          {currentIndex + 1} / {attachments.length}
        </span>
        <button
          type="button"
          className="flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          onClick={close}
          aria-label="Close media viewer"
        >
          <X className="size-6" />
        </button>
      </div>

      <div className="flex h-screen w-screen items-center justify-center px-3 py-16 sm:px-16">
        <div className="relative flex size-full items-center justify-center">
          {isLoading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center">
              <div className="flex size-16 items-center justify-center rounded-full bg-white/10 backdrop-blur-sm">
                <Loader2 className="size-8 animate-spin" />
              </div>
            </div>
          )}

          {currentMedia.type === "IMAGE" && (
            <Image
              key={currentMedia.id}
              src={currentMedia.url}
              alt={`Post attachment ${currentIndex + 1}`}
              fill
              sizes="100vw"
              className={cn(
                "object-contain transition-opacity duration-200",
                isLoading ? "opacity-0" : "opacity-100",
              )}
              priority
              onLoad={() => setIsLoading(false)}
            />
          )}

          {currentMedia.type === "VIDEO" && (
            <video
              key={currentMedia.id}
              ref={videoRef}
              src={currentMedia.url}
              className={cn(
                "max-h-full max-w-full rounded-md bg-black shadow-2xl transition-opacity duration-200",
                isLoading ? "opacity-0" : "opacity-100",
              )}
              controls
              autoPlay
              muted
              playsInline
              preload="auto"
              onLoadedData={(event) => {
                const video = event.currentTarget;
                video.muted = true;
                const playPromise = video.play();

                if (playPromise) {
                  playPromise.catch(() => undefined);
                }

                setIsLoading(false);
              }}
              onCanPlay={() => setIsLoading(false)}
              onWaiting={() => setIsLoading(true)}
              onPlaying={() => setIsLoading(false)}
            />
          )}
        </div>
      </div>

      {attachments.length > 1 && (
        <>
          <LightboxNavButton
            direction="previous"
            disabled={!canGoPrevious}
            onClick={goPrevious}
          />
          <LightboxNavButton
            direction="next"
            disabled={!canGoNext}
            onClick={goNext}
          />
        </>
      )}
    </div>,
    document.body,
  );
}

interface LightboxNavButtonProps {
  direction: "previous" | "next";
  disabled: boolean;
  onClick: () => void;
}

function LightboxNavButton({
  direction,
  disabled,
  onClick,
}: LightboxNavButtonProps) {
  const isPrevious = direction === "previous";
  const Icon = isPrevious ? ChevronLeft : ChevronRight;

  if (disabled) {
    return null;
  }

  return (
    <button
      type="button"
      className={cn(
        "absolute top-1/2 z-20 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:size-14",
        isPrevious ? "left-3 sm:left-5" : "right-3 sm:right-5",
      )}
      onClick={onClick}
      aria-label={isPrevious ? "Previous attachment" : "Next attachment"}
    >
      <Icon className="size-7 sm:size-9" />
    </button>
  );
}
