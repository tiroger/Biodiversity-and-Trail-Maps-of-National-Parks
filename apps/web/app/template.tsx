import { type ReactNode, ViewTransition } from "react";

/** Each page fades into the next. What both pages show, such as a park's photo, travels between them. */
export default function Template({ children }: { children: ReactNode }) {
  return <ViewTransition enter="page" exit="page" default="none"><div>{children}</div></ViewTransition>;
}
