// Kader & Playbooks: verknüpfte Spielerinnen auf dem Feld "auflösen".
// Eine verknüpfte Spielerin speichert nur, WELCHE Rolle (oder Kaderspielerin) sie ist.
// Name, Nummer und Foto werden beim Anzeigen aus dem Kader geholt – deshalb ändert
// ein Austausch im Playbook sofort alle Grafiken.

import type { BoardObject } from '../model'
import type { PlayerRow, RoleRow } from './db'

export interface Roster {
  players: Map<string, PlayerRow>
  roles: Map<string, RoleRow>
}
export const EMPTY_ROSTER: Roster = { players: new Map(), roles: new Map() }

export function makeRoster(players: PlayerRow[], roles: RoleRow[]): Roster {
  return {
    players: new Map(players.filter((p) => !p.deleted).map((p) => [p.id, p])),
    roles: new Map(roles.filter((r) => !r.deleted).map((r) => [r.id, r])),
  }
}

// Anzeigename: Vorname bzw. kurze Form, damit es auf dem Feld nicht zu lang wird
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length < 2) return name.trim()
  return `${parts[0]} ${parts[parts.length - 1][0]}.`
}

export function linkedPlayer(o: BoardObject, r: Roster): PlayerRow | null {
  if (o.roleId) {
    const role = r.roles.get(o.roleId)
    return role?.player_id ? r.players.get(role.player_id) ?? null : null
  }
  if (o.playerId) return r.players.get(o.playerId) ?? null
  return null
}

export function resolve(o: BoardObject, r: Roster): BoardObject {
  if (o.kind !== 'player' || (!o.roleId && !o.playerId)) return o
  const p = linkedPlayer(o, r)
  const role = o.roleId ? r.roles.get(o.roleId) : undefined
  return {
    ...o,
    number: o.number ? (p?.number != null ? String(p.number) : '') : '',
    name: o.name ? (p ? shortName(p.name) : role?.label ?? '') : '',
    photo: p?.photo ?? o.photo,
  }
}

// Vorlagen für Grundordnungen (Positionen in Metern, eigenes Tor links bei x = 0)
export const FORMATIONS: Record<string, [string, number, number][]> = {
  '4-3-3': [['TW', 5, 34], ['LV', 24, 9], ['IV L', 18, 26], ['IV R', 18, 42], ['RV', 24, 59], ['6er', 32, 34], ['8er L', 43, 22], ['8er R', 43, 46], ['LF', 60, 11], ['ST', 64, 34], ['RF', 60, 57]],
  '4-4-2': [['TW', 5, 34], ['LV', 24, 9], ['IV L', 18, 26], ['IV R', 18, 42], ['RV', 24, 59], ['LM', 43, 10], ['ZM L', 38, 28], ['ZM R', 38, 40], ['RM', 43, 58], ['ST L', 60, 27], ['ST R', 60, 41]],
  '4-2-3-1': [['TW', 5, 34], ['LV', 24, 9], ['IV L', 18, 26], ['IV R', 18, 42], ['RV', 24, 59], ['6er L', 33, 27], ['6er R', 33, 41], ['LA', 50, 12], ['10er', 50, 34], ['RA', 50, 56], ['ST', 64, 34]],
  '3-5-2': [['TW', 5, 34], ['IV L', 18, 19], ['IV', 16, 34], ['IV R', 18, 49], ['LWB', 40, 8], ['6er', 32, 34], ['8er L', 45, 24], ['8er R', 45, 44], ['RWB', 40, 60], ['ST L', 62, 28], ['ST R', 62, 40]],
  '3-4-3': [['TW', 5, 34], ['IV L', 18, 19], ['IV', 16, 34], ['IV R', 18, 49], ['LM', 40, 9], ['ZM L', 36, 27], ['ZM R', 36, 41], ['RM', 40, 59], ['LF', 60, 13], ['ST', 64, 34], ['RF', 60, 55]],
}
