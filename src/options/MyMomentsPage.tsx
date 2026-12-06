import { useCallback, useEffect, useMemo, useState } from 'react'
import { LibraryWorkspace } from '../ui/library/LibraryWorkspace.tsx'
import type { LibraryMoment, LibraryRepository, LibraryView } from '../ui/library/model.ts'
import type { MomentContextState } from '../ui/library/MomentPreview.tsx'
import { usePortalOrigin } from './usePortalOrigin.ts'
import { safeEmoteArtUrl, type MomentPresentation } from '../ui/library/MomentMedia.tsx'
import { DEVICE_CREDENTIAL_REVISION_KEY } from '../shared/storage.ts'
import { createMyMomentsRepository, useMomentMinutes, useSavedPictures } from './myMomentsData.ts'

export { createMyMomentsRepository, myMomentsProblem } from './myMomentsData.ts'

/** Which My Moments view an address opens: #moments-history History, else Saved. (#moments-storage is Privacy & data's.) */
export function libraryViewFromHash(hash: string): LibraryView {
  return hash === '#moments-history' ? 'recent' : 'saved'
}

/**
 * My Moments on the StreamPulse page, in one of its two parts
 * (LibraryWorkspace's `part`): Saved and History, or the storage controls
 * Privacy & data shows.
 */
export function MyMomentsPage({ part }: { part?: 'moments' | 'storage' }) {
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (Object.keys(changes).some(k => k === DEVICE_CREDENTIAL_REVISION_KEY || k === 'backendUrl' || k === 'pulseAccountRevision')) setRevision(v => v + 1)
    }
    chrome.storage.onChanged.addListener(changed)
    return () => chrome.storage.onChanged.removeListener(changed)
  }, [])
  const repository = useMemo(createMyMomentsRepository, [revision])
  return <MyMomentsWorkspace key={revision} repository={repository} part={part} />
}

/**
 * A row's picture data: its kept frame, and chat's top emote from the minute
 * already read for it, which the row shows when no frame was kept. Nothing
 * new is fetched for it but the emote's own image.
 */
export function withMinuteEmotes(presentations: Readonly<Record<string, MomentPresentation>>, contexts: Readonly<Record<string, MomentContextState>>): Record<string, MomentPresentation> {
  const merged: Record<string, MomentPresentation> = { ...presentations }
  for (const [id, context] of Object.entries(contexts)) {
    if (context.kind !== 'ready') continue
    const top = context.value.topEmotes.find(emote => safeEmoteArtUrl(emote.staticImageUrl))
    if (top) merged[id] = { ...merged[id], emote: { url: top.staticImageUrl!, name: top.name } }
  }
  return merged
}

function MyMomentsWorkspace({ repository, part }: { repository: LibraryRepository; part?: 'moments' | 'storage' }) {
  // Analytics links follow the configured API (a local backend opens the local
  // portal), like every other product link here. Keyed by revision above, so a
  // backend switch re-reads the origin.
  const analyticsOrigin = usePortalOrigin()
  const minutes = useMomentMinutes()
  const pictures = useSavedPictures()
  const showMoments = useCallback((moments: readonly LibraryMoment[]) => {
    minutes.show(moments)
    pictures.show(moments)
  }, [minutes.show, pictures.show])
  // The panel's View after a jump that joined History opens on History.
  const [initialView] = useState<LibraryView>(() => libraryViewFromHash(location.hash))
  const presentations = useMemo(() => withMinuteEmotes(pictures.presentations, minutes.contexts), [pictures.presentations, minutes.contexts])
  return <LibraryWorkspace repository={repository} part={part} initialView={initialView} analyticsOrigin={analyticsOrigin} contexts={minutes.contexts} looked={pictures.looked} presentations={presentations}
    onShowMoments={showMoments} onPreviewMoment={moment => minutes.show([moment], true)} onExport={json => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'streampulse-my-moments.json'; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }} />
}
