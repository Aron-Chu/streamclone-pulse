/** The archive's month name, as the river's calendar and month bar write it: "November". */
export function archiveMonthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })
}
