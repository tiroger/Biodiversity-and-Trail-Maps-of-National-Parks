import type { LifeGroup } from "@parks/core/vocab";
import type { CSSProperties } from "react";

import { ICONS, type IconName } from "@/lib/icons";
import { groupOf } from "@/lib/life-names";

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />;
}

export const tint = (color: string) => ({ "--c": color }) as CSSProperties;

/** A person's profile picture. */
export function Face({ picture }: { picture: LifeGroup }) {
  return <span className="face" style={tint(groupOf(picture).color)}><Icon name={picture} /></span>;
}
