// Cálculo do índice. Funções puras: recebem ocorrências e o modelo, devolvem
// números. O mesmo código é usado pelo site, pelo validador, pelo feed, pela
// consolidação dos agentes e pelos testes.
import { hasOwn } from './model.js'

// Arredondamento decimal "metade para cima" imune ao erro de ponto flutuante
// (3 × 0,7 dá 2,0999… em binário; aqui volta a ser 2,1). Todo número exibido
// ou comparado passa por ela: pontos, percentuais e o próprio índice.
export function roundTo(x, digits = 0) {
  const f = 10 ** digits
  return Math.round(Number((x * f).toPrecision(12))) / f
}

// Gravidade de uma ocorrência por dimensão: se dois códigos caem na mesma
// dimensão, vale o mais grave.
export function itemWeights(item, model) {
  const weights = {}
  for (const code of item.cases) {
    const r = hasOwn(model.rubricByCode, code) ? model.rubricByCode[code] : undefined
    if (!r) throw new Error(`Código desconhecido "${code}" em ${item.id}`)
    if (!r.dimension) continue
    weights[r.dimension] = Math.max(weights[r.dimension] ?? 0, r.gravity)
  }
  return weights
}

export function multiplierOf(item, model) {
  if (!hasOwn(model.status, item.status)) throw new Error(`Situação desconhecida "${item.status}" em ${item.id}`)
  return model.status[item.status].multiplier
}

// Peso da i-ésima dimensão mais grave: a primeira inteira, a segunda a fração
// do modelo, as demais nada (mesmo que maxDimensionsPerItem seja maior que 2).
function rankWeight(i, model) {
  if (i === 0) return 1
  if (i === 1) return model.secondDimensionWeight
  return 0
}

// Pontos por dimensão: a mais grave vale a gravidade x multiplicador; a segunda
// vale uma fração; a partir da terceira não soma. Empate de gravidade: conta
// inteira a dimensão cujo identificador vem antes em ordem alfabética
// (arbitros, impunidade, legitimidade, liberdades, regras, violencia).
export function itemContributions(item, model) {
  const m = multiplierOf(item, model)
  const ranked = Object.entries(itemWeights(item, model)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const out = {}
  ranked.slice(0, model.maxDimensionsPerItem).forEach(([id, w], i) => {
    const p = roundTo(w * m * rankWeight(i, model), 4)
    if (p > 0) out[id] = p
  })
  return out
}

export function itemPoints(item, model) {
  return roundTo(Object.values(itemContributions(item, model)).reduce((sum, p) => sum + p, 0), 4)
}

export function saturationOf(id, model) {
  return typeof model.saturation === 'number' ? model.saturation : model.saturation[id]
}

// Índice geral (0–100): média das dimensões, cada uma limitada a 100% do seu teto.
export function computeScore(items, model) {
  const totals = Object.fromEntries(model.indicators.map((i) => [i.id, 0]))
  for (const item of items) for (const [id, p] of Object.entries(itemContributions(item, model))) totals[id] += p
  const dimensions = model.indicators.map((i) => {
    const raw = roundTo(totals[i.id], 4)
    const ratio = Math.min(1, raw / saturationOf(i.id, model))
    return { ...i, raw, saturation: saturationOf(i.id, model), ratio, percent: roundTo(ratio * 100) }
  })
  // O índice é arredondado para inteiro antes de definir o estágio.
  const score = roundTo((dimensions.reduce((s, d) => s + d.ratio, 0) / dimensions.length) * 100)
  return { score, dimensions }
}
