export type Channel = 'official' | 'scoop' | 'custom'
export interface Release {
  kind?: 'zip' | 'file' | 'scoop'
  installed?: boolean
  version: string
  url: string
  sha256: string
  executable: string
}

export interface Source {
  url?: string
  data?: unknown
  script?: string
}

export interface LocalBuild {
  version: string
  path: string
  origin: 'Scoop' | 'BuildBay' | 'Local'
}

export interface Profile {
  id: string
  name: string
  description?: string
  cover?: 'explorer' | 'fox' | 'knight'
  scan?: { package: string; executable: string }
  channel?: Channel
  checkCustom?: boolean
  source?: Source
  versions: LocalBuild[]
  selected?: string
}

export interface Library {
  autoCheck?: boolean
  schema: 1
  active: string
  apps: Profile[]
}

export interface Progress {
  stage: 'download' | 'extract'
  total: number | null
  received: number
}
