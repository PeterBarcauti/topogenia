// siteLinks.ts
// The links to the website and to the page of the Store (ADR 111): the addresses the host gives in the profile (`links`, none when the operator hides them), the pages of the site built on them in the language of the site key (ADR 149), the version installed and the kind of installation written in the fragment, which the browser never sends; opened by the browser in a new tab, the page itself asking nothing of the network.

import { RefreshCw } from 'lucide-react';
import type { CommandItem } from '../shared/commands/commands.ts';
import { formatDay } from '../shared/i18n/formatDate.ts';
import { DEFAULT_LANGUAGE } from '../shared/i18n/i18n.ts';
import { languageValue } from '../shared/i18n/languageData.ts';
import type { Profile } from './profile/profileStore.ts';

type Links = NonNullable<Profile['links']>;

/** The id of the line « Check for updates » in the Help menu and in the menu of the account. */
export const UPDATE_COMMAND = 'update';

/** The site key of a language of the interface (`locale.site` of its file, ADR 149), read by its short code: the language of the pages of the site it opens; null without a file. */
const siteKey = (language: string): string | null => languageValue(language, 'locale.site');

/**
 * The path of a page of the site for a site key: the page of the default language, the one of the site, at the root;
 * the page of another key in its folder; with no key, a language without a file, the English page, written entire.
 */
function pagePath(site: string | null, own: string, other: string, english: string): string {
  if (site === null) return english;
  return site === DEFAULT_LANGUAGE ? own : `${site}/${other}`;
}

/**
 * The page of the versions of the site, in the language of the site key; the fragment carries the version installed
 * (`v`) and the kind of installation (`d`: `portable` for the desktop mode outside the Store, `server`), which the page
 * reads in the browser.
 */
function versionsAddress(links: Links, site: string | null, kind: 'portable' | 'server'): string {
  const fragment = new URLSearchParams({ v: __APP_VERSION__, d: kind }).toString();
  return `${links.site}/${pagePath(site, 'versions/', 'versions/', 'en/versions/')}#${fragment}`;
}

/**
 * What « Check for updates » opens: the page of the Store for the Store version, which updates by itself, else the page
 * of the versions in the language of the site key, given or read for the language; null when it is not offered: no
 * links given by the host (SiteLinks false), or a user who is not administrator, who can install nothing.
 */
export function updateAddress(profile: Profile | null, language: string, site: string | null = siteKey(language)): string | null {
  const links = profile?.links;
  if (profile === null || links === null || links === undefined || !profile.is_admin) return null;
  return profile.store === true ? links.store_page : versionsAddress(links, site, profile.desktop === true ? 'portable' : 'server');
}

/** The line « Check for updates » of a menu, its tooltip saying the version installed and its day; null when it is not offered. */
export function updateItem(profile: Profile | null, language: string): CommandItem | null {
  if (updateAddress(profile, language) === null) return null;
  return {
    id: UPDATE_COMMAND, label: 'app.update_check', icon: RefreshCw, shortcut: undefined, disabled: false,
    title: profile?.store === true ? 'app.update_check_store_help' : 'app.update_check_help',
    labelValues: { version: __APP_VERSION__, date: formatDay(__APP_RELEASE_DATE__, language) },
  };
}

/** Opens an address of the site in a new tab of the browser, which is given neither the window of the application nor where it comes from. */
export function openSite(address: string): void {
  window.open(address, '_blank', 'noopener,noreferrer');
}

/** Runs « Check for updates »: the address it opens, when it is offered. */
export function openUpdate(profile: Profile | null, language: string): void {
  const address = updateAddress(profile, language);
  if (address !== null) openSite(address);
}

/** The gallery of templates of the site, in the language of the site key, given or read for the language; null without the links the host gives. */
export function galleryAddress(profile: Profile | null, language: string, site: string | null = siteKey(language)): string | null {
  const links = profile?.links;
  if (links === null || links === undefined) return null;
  return `${links.site}/${pagePath(site, 'modeles/', 'templates/', 'en/templates/')}`;
}
