type Row = Record<string, unknown>
type Page = Row & { rows: Row[] }
type Emote = Page & { services: Row[] }
type Chat = { login: string; name: string; path: string }
type Detail = Row & { rows: Row[]; peak: Row }
type Window = Row & { messages: number; channels: (Chat & { messages: number; streams: number })[] }
export const DEMO_IMAGE: string
export const DEMO_REVIEWED: string
export function demoChat(n: number): Chat
export function demoWindow(): Window
export function demoFile<P extends object>(pages: P[], approved?: boolean): Row & { window: Window; pages: P[] }
export function demoEmote(code: string, n: number): Emote
export function demoUnsettled(code: string, n: number): Page
export function demoRanking(base?: number): Page
export function demoDetail<R extends Row>(row: R, slug: string): R & { detail: Detail }
export function demoTime(n: number, change?: Row): Row
export function demoTimes(change?: Row, first?: Row): Page
export function demoReport(change?: Row): Page
