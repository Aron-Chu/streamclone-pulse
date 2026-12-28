/** The part of data-pages.mjs the tests use: the build's own check of a data page file. Throws on the first thing wrong. */
export function validateDataPages(input: unknown, options?: { now?: Date; local?: boolean }): Record<string, unknown>[]
