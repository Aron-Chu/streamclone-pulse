import listed from '../generated/data-page-links.json'

export interface DataPageLink { kind: string; path: string; /** Its short name in the streamer list. */ nav?: string; heading: string; description: string; period: string; localOnly?: boolean }

/**
 * The dated pages that count across chats (scripts/data-pages.mjs). A normal build lists a page only once a person
 * has approved it, so every link to one asks here first and nothing points at a draft. A local draft build lists its
 * drafts too, marked `localOnly`, and the deploy refuses those files.
 */
export const DATA_PAGE_LINKS = listed as DataPageLink[]

export const dataPageListed = (path: string): boolean => DATA_PAGE_LINKS.some(page => page.path === path)
