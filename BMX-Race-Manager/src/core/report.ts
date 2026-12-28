import { dropped, finished, orderByHeat } from './moto'
import { unique } from './model'
import { provisional } from './rules'
import { grid, ordered } from './engine'
import { check, type Race } from './model'
export function standings(r: Race) {
  const heats = grid(r)
  if (r.version === 2) {
    if (!heats.length) return []
    const tail = dropped(r, heats)
    const closed = heats.every(finished)
    const finals = heats
      .filter((h) => h.stage === 3 && h.confirmed)
      .sort((a, b) => a.range[0] - b.range[0])
    if ((r.updated && tail.pending) || (!closed && tail.list.length)) return []
    const ranked = finals.flatMap((h) =>
      [...orderByHeat(h), ...(r.updated ? tail.list.filter((x) => h.exits?.[x.id]) : [])].map(
        (rider, i) => ({ rider, place: h.range[0] + i }),
      ),
    )
    if (r.format === 'chrono' && closed)
      ranked.push(...orderByHeat(heats[0]).map((rider, i) => ({ rider, place: i + 1 })))
    if (r.format === 'classic' || (r.updated && r.format === 'BMX Race 64' && r.size <= 8)) {
      const motos = heats.filter((h) => h.moto === 3)
      if (motos.length && motos.every(finished)) {
        const cut = motos.length === 1 ? 0 : 4
        const lower = motos.flatMap((h) =>
          orderByHeat(h)
            .map((rider, i) => ({ rider, position: i, points: h.points![rider.id], group: h.index }))
            .slice(cut),
        )
        lower.sort((a, b) => a.position - b.position || a.points - b.points || a.group - b.group)
        ranked.push(...lower.map(({ rider }, i) => ({ rider, place: cut * motos.length + i + 1 })))
      }
    }
    if (closed && !tail.pending)
      ranked.push(
        ...tail.list
          .filter((x) => !ranked.some((y) => y.rider.id === x.id))
          .map((rider) => ({ rider, place: 0 })),
      )
    if (closed && !tail.pending)
      check(
        unique(ranked.map((x) => x.rider.id)) && ranked.length === r.size,
        'Ошибка итоговой классификации.',
      )
    return ranked.map(({ rider, place }, i) => ({
      rider,
      place: closed ? i + 1 : place,
      history: heats
        .filter((h) => h.confirmed && (h.places[rider.id] || h.exits?.[rider.id]))
        .map((h) => ({ heat: h.id, stage: h.stage, place: h.exits?.[rider.id] ?? h.places[rider.id] })),
    }))
  }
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
  check(rows.length === r.size, 'Сначала завершите заезды и подтвердите порядок выбывших.')
  return {
    name: r.name,
    date: r.date,
    category: r.category,
    venue: r.venue,
    organizer: r.organizer,
    experimental: r.format === 'BMX Race 64' && (r.version ? provisional(r.size) : r.size !== 64),
    rows,
  }
}
