import { createContext, useContext } from 'react'
import type { Campaign, Character } from './types'

export interface CampaignState {
  campaign: Campaign
  uid: string
  myName: string
  isGM: boolean
  characters: Character[]
  /** Notas privadas del usuario, por id de personaje, PNJ o región. */
  notes: Record<string, string>
  saveNote: (entityId: string, text: string) => Promise<void>
  /** Tira y la publica en el registro de la mesa. Devuelve el mensaje de error, si lo hay. */
  roll: (opts: { expr: string; label?: string; character?: string; secret?: boolean }) => Promise<string | null>
}

export const CampaignContext = createContext<CampaignState | null>(null)

export function useCampaign(): CampaignState {
  const ctx = useContext(CampaignContext)
  if (!ctx) throw new Error('useCampaign fuera de una partida')
  return ctx
}

export const memberName = (c: Campaign, uid: string) => c.members[uid]?.name ?? 'Alguien que ya no está'
