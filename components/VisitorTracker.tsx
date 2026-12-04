"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Counts each page once per browser session, with the same storage key as the home page and the games pages, so
// reloads and going back and forth aren't new visits. The server also skips bots, signed-in users and repeats.
export default function VisitorTracker() {
  const pathname = usePathname();

  useEffect(() => {
    // Browsers driven by automation tools say so.
    if (!pathname || navigator.webdriver) return;
    const key = `visitor_tracked_${pathname}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "true");
    } catch {
      // No session storage: count the page anyway.
    }
    fetch("/api/track-visitor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname, referrer: document.referrer }),
    }).catch(() => {});
  }, [pathname]);

  return null;
}
