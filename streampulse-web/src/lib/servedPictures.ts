let served: HTMLImageElement[] = []

/** The served page's pictures, noted just before React adopts the page. */
export function noteServedPictures(root: ParentNode): void {
  served = [...root.querySelectorAll('img')]
}

/**
 * A picture that failed before React adopted the page has had its error event already, so nothing would
 * swap in the initials or hide the broken picture. Send the event again once the page is React's.
 */
export function retellFailedPictures(): void {
  const pictures = served
  served = []
  for (const img of pictures) {
    if (img.isConnected && img.currentSrc && img.complete && img.naturalWidth === 0) img.dispatchEvent(new Event('error'))
  }
}
