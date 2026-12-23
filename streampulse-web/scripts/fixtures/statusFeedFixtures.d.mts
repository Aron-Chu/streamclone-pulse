/** Ambient types for the /status snapshot fixtures (.mjs). */
export declare const STATUS_FEED_SCENARIOS: readonly ['healthy', 'unreachable', 'errors', 'chat-behind', 'checks-stopped', 'stale', 'none']
export type StatusFeedScenario = typeof STATUS_FEED_SCENARIOS[number]
/** The raw snapshot JSON a scenario serves at `now`, or null for "no snapshot". */
export declare function statusFeedFixture(scenario: StatusFeedScenario, now?: number): Record<string, unknown> | null
