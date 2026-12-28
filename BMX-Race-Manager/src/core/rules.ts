import type { Rules } from './model'
export const standard: Rules = {
  pairs: [
    [1, 5],
    [2, 6],
    [3, 7],
    [4, 8],
  ],
  early: false,
}
export const stages = ['Стартовый этап', 'Четвертьфиналы', 'Полуфиналы', 'Финалы']
export const codes = ['С', 'Ч', 'П', 'Ф']
export const experimentalStarts = [
  [8, 1],
  [16, 2],
  [32, 4],
  [64, 8],
] as const
export const startCount = (size: number) => experimentalStarts.find(([max]) => size <= max)![1]
// Дорожки по исходной строке группы, даже если на следующем мото есть выбывшие.
export const classicLanes = [
  [8, 2, 3],
  [7, 6, 1],
  [6, 3, 5],
  [5, 1, 7],
  [4, 8, 2],
  [3, 5, 6],
  [2, 7, 4],
  [1, 4, 8],
]
export const split = 4
export const advances = (rules: Rules) => [
  { groupSize: 8, pairs: rules.pairs },
  {
    groupSize: 4,
    pairs: [
      [1, 3],
      [2, 4],
    ],
  },
  { groupSize: 2, pairs: [[1, 2]] },
]
export const round = (h: import('./model').Heat) =>
  h.times ? 'Хроно' : h.moto ? 'Мото ' + h.moto : stages[h.stage]
export const provisional = (n: number) => ![8, 16, 32, 37, 64].includes(n)
