/** How long Twitch keeps a past broadcast, by whose channel it is. */
export function KeepTimes() {
  return <table className="docs-table">
    <thead><tr><th scope="col">Account</th><th scope="col">Kept for</th></tr></thead>
    <tbody>
      <tr><th scope="row">Partner, Prime or Turbo</th><td>60 days</td></tr>
      <tr><th scope="row">Affiliate</th><td>14 days</td></tr>
      <tr><th scope="row">Everyone else</th><td>7 days</td></tr>
    </tbody>
  </table>
}
