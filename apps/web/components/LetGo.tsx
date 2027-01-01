"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { choosePark } from "@/lib/chosen";
import { CloseButton, useEscape } from "./CloseButton";

/** A park's own page: the park is the chosen one, and the cross goes back to all of them. */
export function LetGo({ park }: { park: string }) {
  const router = useRouter();
  useEffect(() => choosePark(park), [park]);
  const close = () => { choosePark(null); router.push("/"); };
  useEscape(close);
  return <CloseButton onClose={close} />;
}
