import type { GuideScope } from '@/server/db/types';

export type { GuideScope };
export type Pose = 'wave' | 'point' | 'cheer';

/**
 * One thing Pip points at. A step only looks and explains: it never presses a button or changes anything.
 * - page: open this address first (the part before any ?).
 * - follow: open the first link inside that marked area whose address contains `match`, such as today's queue.
 *   When there is no such link, the step is explained in words instead.
 * - target: the marked area to light up (data-tour). The first one that is on screen is used, so a menu item
 *   can name both its sidebar and bottom-bar places. Nothing found means the step is shown in the middle.
 */
export type Step = {
  title: string;
  text: string;
  page?: string;
  follow?: { target: string; match: string };
  target?: string | string[];
};

export type Section = {
  id: string;
  title: string;
  /** What it covers, in a few words, for the Guide list. */
  sub: string;
  steps: Step[];
  /** The manual page that says more. */
  article?: string;
};

export type Group = 'Start here' | 'Front desk' | 'The queue' | 'Doctors' | 'Money' | 'Running the clinic' | 'The platform' | 'Questions';

/** One page of the manual. Steps are a short bold action and, if needed, a plain sentence after it. */
export type Article = {
  slug: string;
  title: string;
  group: Group;
  lead: string;
  for: GuideScope[];
  steps?: [string, string?][];
  notes?: string[];
  /** The tour section that shows the same thing. */
  tour?: string;
};
