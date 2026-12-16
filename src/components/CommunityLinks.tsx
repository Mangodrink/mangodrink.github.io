import { type LauncherGlyph, LauncherIcon } from './launcher/launcherIcons';
import { HoverHintLink } from './ui/HoverHintControl';
import './CommunityLinks.css';

/**
 * The playtest's links: its GitHub repository, as a mark in the top chrome's corner, the Settings header and the
 * Mobile Menu; and where to report problems. Playtest reports go to the playtest's own repository, never to
 * Scim.GG's Discord or issue tracker.
 */

const GITHUB_URL = 'https://github.com/Mangodrink/mangodrink.github.io';

/** The playtest's issue forms (`.github/ISSUE_TEMPLATE`). */
const NEW_ISSUE_URL = `${GITHUB_URL}/issues/new/choose`;

export interface CommunityLinkData {
  readonly id: string;
  readonly href: string;
  /** Its name, the hover card's text. */
  readonly label: string;
  /** What following it does, for assistive technology. */
  readonly description: string;
  /** Its mark, the link's only visible content. */
  readonly glyph: LauncherGlyph;
}

/** In reading order; each host lays them out outward from its own control (Plugins, Search). */
export const COMMUNITY_LINKS: readonly CommunityLinkData[] = [
  {
    id: 'github',
    href: GITHUB_URL,
    label: 'GitHub',
    description: "View the playtest's source and reports on GitHub",
    glyph: 'github',
  },
];

/**
 * One community link, opened in a new tab: only its mark shows, and its name is the hover card's.
 * Each host styles it through `className`.
 */
export function CommunityLink({
  link,
  className,
  onClick,
}: {
  readonly link: CommunityLinkData;
  readonly className: string;
  readonly onClick?: () => void;
}) {
  const { href, label, description, glyph } = link;
  return (
    <HoverHintLink
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      hint={label}
      aria-label={description}
      // Opening a link must not leave the browser's focus ring on it (Keyboard and focus policy).
      onMouseDown={(event) => event.preventDefault()}
      tabIndex={-1}
      onClick={onClick}
    >
      <LauncherIcon glyph={glyph} />
    </HoverHintLink>
  );
}

/** A link inside a line of body copy, opened in a new tab without leaving a focus ring. */
function ReportLink({ href, children }: { readonly href: string; readonly children: string }) {
  return (
    <a
      className="report-issues-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </a>
  );
}

/**
 * Where players report problems with an encounter still in beta, as one sentence for its host's
 * paragraph: after the picker's blurb, or the setup panel's note under its description.
 */
export function ReportIssues() {
  return (
    <>
      Report problems in a <ReportLink href={NEW_ISSUE_URL}>GitHub issue</ReportLink> on the playtest&apos;s repository.
    </>
  );
}
