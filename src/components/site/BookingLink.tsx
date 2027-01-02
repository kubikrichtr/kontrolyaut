import { Link } from "@tanstack/react-router";
import type { ComponentPropsWithoutRef } from "react";

/** Keep a real URL for new tabs; repeat clicks must scroll even if the hash hasn't changed. */
export function BookingLink({ onClick, ...props }: Omit<ComponentPropsWithoutRef<"a">, "href">) {
  return <Link {...props} to="/" hash="kontakt" hashScrollIntoView={{ behavior: "instant", block: "start" }} onClick={(event) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (window.location.pathname === "/") {
      requestAnimationFrame(() => {
        const target = document.getElementById("kontakt");
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ behavior: "instant", block: "start" });
      });
    }
  }} />;
}