"use client";

import { parkPhoto, parkPhotos, photoCredit } from "@/lib/format";
import { PhotoButton, type Shot } from "./PhotoViewer";
import { Wall } from "./Wall";

type Photo = { url: string; alt: string; credit: string };
const idOf = (photo: Photo) => photo.url;

export function ParkPhotos({ photos, shots }: { photos: Photo[]; shots: Shot[] }) {
  return (
    <Wall items={photos} id={idOf}>
      {(photo, i, sizes) => (
        <figure>
          <PhotoButton shots={shots} first={i + 1}><img src={parkPhoto(photo.url, 800)} srcSet={parkPhotos(photo.url)} sizes={sizes} alt={photo.alt} loading="lazy" className="arrives" /></PhotoButton>
          <figcaption className="words credit">{photoCredit(photo.credit)}</figcaption>
        </figure>
      )}
    </Wall>
  );
}
