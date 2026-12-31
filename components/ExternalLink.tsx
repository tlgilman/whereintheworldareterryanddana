import type { ReactNode } from "react";

export const EXTERNAL_LINK_REL = "noopener noreferrer";

const NEW_TAB = "opens in a new tab";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Markup for an off-site link that cannot use the React component, such as the map attribution. */
export function externalLinkHtml(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" target="_blank" rel="${EXTERNAL_LINK_REL}">${escapeHtml(label)} <span aria-hidden="true">↗</span><span class="sr-only"> (${NEW_TAB})</span></a>`;
}

export default function ExternalLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel={EXTERNAL_LINK_REL} className={className}>
      {children}
      <span aria-hidden="true"> ↗</span>
      <span className="sr-only"> ({NEW_TAB})</span>
    </a>
  );
}
