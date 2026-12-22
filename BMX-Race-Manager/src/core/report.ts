import { grid, ordered } from './engine'
import { check, type Race } from './model'
export function standings(r: Race) {
  const heats = grid(r)
  return heats
    .filter((h) => h.stage === 3 && h.confirmed)
    .flatMap((h) =>
      ordered(h).map((rider, i) => ({
        place: h.range[0] + i,
        rider,
        history: heats
          .filter((x) => x.confirmed && x.places[rider.id])
          .map((x) => ({ heat: x.id, stage: x.stage, place: x.places[rider.id] })),
      })),
    )
}
export function protocol(r: Race) {
  const rows = standings(r)
  check(rows.length === r.size, 'Экспорт доступен после подтверждения всех финалов.')
  return {
    name: r.name,
    date: r.date,
    category: r.category,
    venue: r.venue,
    organizer: r.organizer,
    experimental: r.size !== 64,
    rows,
  }
}
