"use client";

import { useState } from "react";
import { AnnotationOverlay } from "src/components/annotation-overlay";
import type { AnswerImage } from "src/lib/answer-image-urls";

/**
 * The photos a student sent in for one question, with nothing drawn on them.
 * @param photos - The student's own photos with their display links.
 */
export function SavedAnswerPhotos({ photos }: { photos: AnswerImage[] }) {
  return (
    <div className="grid gap-3">
      {photos.map((photo) => (
        <SavedPhoto key={photo.key} url={photo.url} />
      ))}
    </div>
  );
}

function SavedPhoto({ url }: { url: string }) {
  // Every answer save refreshes the page with new links; keeping the first one
  // spares a phone from downloading the same photo again.
  const [src] = useState(url);
  return <AnnotationOverlay src={src} alt="Your submitted work" strokes={[]} />;
}
