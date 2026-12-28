// 问题、检查提示和算错排查的文字。只说发现了什么、建议查哪里，不下「合格」之类的结论。
import type {
  AnswerReview, Check, Curve, Issue, MistakeMatch, NoErrorReason, PasteQuestion, ResultFlag, StepName,
} from '../contracts.ts'
import { fixed, measureText, raw, sig } from '../format.ts'
import { messages } from './core.ts'

/** 中文里样品名以字母或数字结尾时，后面空一格。 */
const spaced = (name: string) => /[A-Za-z0-9]$/.test(name) ? `${name} ` : name

const withUnit = (value: string, unit: string) => unit ? `${value} ${unit}` : value

const text = messages({
  noData: '还没有数据。在 Excel 里复制浓度和读数，粘贴到这里。',
  noX: '还没有指定浓度列。请把其中一列设为「浓度」。',
  noY: '还没有指定读数列。请至少把一列设为「读数」。',
  needTwoX: '至少要有两个不同的浓度才能画线。',
  missingX: (row: number) => `第 ${row} 行有读数，但没有填浓度。`,
  missingY: (row: number) => `第 ${row} 行有浓度，但没有填读数。`,
  cell: (row: number, col: number) => `第 ${row} 行第 ${col} 列`,
  readingCell: (n: number) => n > 0 ? `第 ${n} 次读数` : '这一格',
  badText: (where: string, value: string) => `${where}的「${value}」不是数字，请改成数字或清空。`,
  badError: (where: string, value: string) => `${where}是「${value}」。这是表格软件的错误值，请回原表查这一格的公式。`,
  badComma: (where: string, value: string) => `${where}的「${value}」里有逗号，分不清是小数点还是千分位，请改用小数点。`,
  badUnit: (where: string, value: string) => `${where}的「${value}」带了单位，请只留数字，单位写在表头旁边。`,
  duplicateX: (x: string, count: number) => `浓度 ${x} 出现在 ${count} 行里。它们是同一组的平行读数吗？`,
  missingReading: '填了答案，但还没填读数。',
  volumeMissing: '定容体积和取样体积要一起填。',
  volumeInvalid: '定容体积和取样体积都要大于 0。',
  factorBelowOne: '稀释倍数不能小于 1，没有稀释就填 1。请看看定容体积和取样体积是不是填反了。',
  flat: '拟合线的斜率为 0，读数不随浓度变化，没法反算浓度。请检查标准样的读数。',
  direction: (slope: string) =>
    `斜率是 ${slope}，吸光度随浓度升高反而下降。检查是否填成了透光率，或把两列填反。`,
  unitMix: (sample: string, reading: string, max: string) =>
    `${spaced(sample)}的读数 ${reading} 超过最高标准读数 ${max} 的 10 倍。检查是否混用了 mAU 和 AU，或小数点位置。`,
  outlier: (index: number, x: string, mean: string, predicted: string) =>
    `第 ${index} 个点（浓度 ${x}）偏离其余点连成的线。它的读数是 ${mean}，按其余点估计约为 ${predicted}。检查读数或配制。`,
  scatter: (x: string, sd: string, others: string) =>
    `浓度 ${x} 这一组的平行读数太散，SD 是 ${sd}，其余各组合起来是 ${others}。检查这一组是否抄错。`,
  above: (sample: string, conc: string, limit: string) =>
    `${spaced(sample)}的测定液浓度 ${conc} 高于最高标准浓度 ${limit}，属于外推，仅供参考。建议稀释后重测，或补更高的标准点。`,
  below: (sample: string, conc: string, limit: string) =>
    `${spaced(sample)}的测定液浓度 ${conc} 低于最低标准浓度 ${limit}，属于外推，仅供参考。建议补更低的标准点。`,
  negative: (sample: string, conc: string) => `${spaced(sample)}算出的浓度是负数（${conc}）。检查空白和读数。`,
  nearZero: (sample: string, conc: string) => `${spaced(sample)}的浓度 ${conc} 和 0 分不开。这个浓度太低，曲线分辨不出来。`,
  flagExtrapolated: '外推，仅供参考',
  flagNegative: '浓度为负，检查空白和读数',
  flagNearZero: '与 0 分不开',
  noErrorTwo: '只有两个浓度，算不出误差',
  noErrorUnreliable: '标准点太少或太散，给不出可靠的误差',
  noErrorScatter: '标准点完全落在一条直线上，算不出误差',
  errorScope: '只含标准曲线和读数的误差，不含移液、定容和称量',
  mNotMultiplied: '还没乘稀释倍数',
  mDivided: '稀释倍数用反了，应当乘',
  mVolumeSum: '稀释体积加错了，倍数应为定容体积 ÷ 取样体积',
  mNoIntercept: '没减截距，或只给标准扣了空白',
  mInterceptSign: '截距的正负号反了',
  mSampleBlank: '只给样品扣了空白，标准没有扣',
  mForcedOrigin: '拟合时强制过了原点',
  mNotOrigin: '拟合时没有过原点',
  mSwapped: '读数代到了 x 的位置，或两列填反',
  mUnit: '单位差了 1000 倍',
  match: '和计算结果一致',
  alsoOrigin: '也和「强制过原点」的结果对得上，确认一下拟合方式。',
  alsoNotOrigin: '也和「没有过原点」的结果对得上，确认一下拟合方式。',
  also: (mistake: string) => `也和「${mistake}」的结果对得上，确认一下这一步。`,
  mistakesOne: '和计算结果对不上，可能是：',
  mistakesMany: '和计算结果对不上，下面几种错法都会得到这个数：',
  unrecognized: '没认出是哪种错',
  askSteps: (names: string) => `补填你自己的${names}，可以逐项比对是哪一步对不上。`,
  firstMismatch: (step: string) => `第一个对不上的是${step}`,
  givenExpected: (given: string, expected: string) => `你填的是 ${given}，这里算出 ${expected}。`,
  finalMismatch: '问题在最后一步',
  finalNoDilution: '问题在反算浓度这一步',
  finalCheck: (names: string) => `你填的${names}都对得上。请检查稀释倍数和单位换算。`,
  finalCheckNoDilution: (names: string) => `你填的${names}都对得上。请检查代入的读数和公式。`,
  stepSlope: '斜率',
  stepIntercept: '截距',
  stepDiluted: '测定液浓度',
  stepFinal: '最后结果',
  list: (names: string[]) => names.join('、'),
  qUnclear: '没认出哪一列是浓度、哪一列是读数，请指定一下。',
  qSampleIds: '有一列像是样品编号，已先设为忽略，请确认。',
  qMeanSd: '表头里有均值或 SD。SD 不能当读数用，已先设为忽略，请确认。',
  qMixedUnits: '读数里有单位，或几列的单位不一样，请确认它们可以放在一起。',
  qDecimalComma: '数字里有逗号。如果它是小数点，保持勾选下面的选项。',
  summary: (groups: number, readings: string) => `${groups} 个浓度 · ${readings} · 按浓度均值拟合`,
  each: (n: number) => n === 1 ? '每组 1 次读数' : `每组 ${n} 次读数`,
  range: (a: number, b: number) => `每组 ${a}–${b} 次读数`,
  twoGroups: '只有两个浓度，线一定会穿过两个点，无法判断拟合质量，所以不显示 R²。',
}, {
  noData: 'No data yet. Copy concentrations and readings in Excel, then paste them here.',
  noX: 'No concentration column yet. Set one column to “Concentration”.',
  noY: 'No reading column yet. Set at least one column to “Reading”.',
  needTwoX: 'A line needs at least two different concentrations.',
  missingX: (row: number) => `Row ${row} has readings but no concentration.`,
  missingY: (row: number) => `Row ${row} has a concentration but no readings.`,
  cell: (row: number, col: number) => `Row ${row}, column ${col}`,
  readingCell: (n: number) => n > 0 ? `Reading ${n}` : 'This cell',
  badText: (where: string, value: string) => `${where}: “${value}” isn't a number. Enter a number or clear the cell.`,
  badError: (where: string, value: string) => `${where} contains “${value}”, a spreadsheet error. Check that cell's formula in the original sheet.`,
  badComma: (where: string, value: string) => `${where}: the comma in “${value}” could be a decimal or a thousands mark. Use a decimal point.`,
  badUnit: (where: string, value: string) => `${where}: “${value}” includes a unit. Keep the number only and put the unit next to the header.`,
  duplicateX: (x: string, count: number) => `Concentration ${x} appears in ${count} rows. Are they replicates of the same standard?`,
  missingReading: 'You entered an answer but no reading.',
  volumeMissing: 'Enter both the final volume and the volume taken.',
  volumeInvalid: 'Both volumes must be greater than 0.',
  factorBelowOne: "The dilution factor can't be below 1. Use 1 if you didn't dilute. Check whether the two volumes are swapped.",
  flat: "The slope is 0, so readings don't change with concentration and the concentration can't be calculated. Check the standard readings.",
  direction: (slope: string) =>
    `The slope is ${slope}, so absorbance falls as concentration rises. Check whether these are transmittance values or the two columns are swapped.`,
  unitMix: (sample: string, reading: string, max: string) =>
    `${sample}: the reading ${reading} is more than 10 times the highest standard reading, ${max}. Check for mixed mAU and AU, or a misplaced decimal point.`,
  outlier: (index: number, x: string, mean: string, predicted: string) =>
    `Point ${index} (concentration ${x}) sits off the line through the other points. It reads ${mean}; the others suggest about ${predicted}. Check the reading or how it was prepared.`,
  scatter: (x: string, sd: string, others: string) =>
    `The replicates at concentration ${x} are widely spread: SD ${sd}, against ${others} for the other groups combined. Check for a copying error.`,
  above: (sample: string, conc: string, limit: string) =>
    `${sample}: the measured concentration ${conc} is above the highest standard, ${limit}. This is extrapolated and for reference only. Dilute and measure again, or add a higher standard.`,
  below: (sample: string, conc: string, limit: string) =>
    `${sample}: the measured concentration ${conc} is below the lowest standard, ${limit}. This is extrapolated and for reference only. Add a lower standard.`,
  negative: (sample: string, conc: string) => `${sample}: the concentration comes out negative (${conc}). Check the blank and the reading.`,
  nearZero: (sample: string, conc: string) => `${sample}: ${conc} can't be told apart from 0. It is too low for this curve to resolve.`,
  flagExtrapolated: 'Extrapolated, for reference only',
  flagNegative: 'Negative; check the blank and reading',
  flagNearZero: "Can't be told apart from 0",
  noErrorTwo: 'With only two concentrations, no error can be calculated',
  noErrorUnreliable: 'Too few standards, or too much scatter, for a reliable error',
  noErrorScatter: 'The standards fall exactly on a line, so no error can be calculated',
  errorScope: 'Covers the curve and readings only, not pipetting, volumetric or weighing errors',
  mNotMultiplied: "The dilution factor hasn't been applied",
  mDivided: 'Divided by the dilution factor instead of multiplying',
  mVolumeSum: 'The dilution volumes were added wrongly; the factor is final volume ÷ volume taken',
  mNoIntercept: "The intercept wasn't subtracted, or only the standards were blank-corrected",
  mInterceptSign: 'The intercept has the wrong sign',
  mSampleBlank: 'Only the sample was blank-corrected, not the standards',
  mForcedOrigin: 'The line was forced through the origin',
  mNotOrigin: "The line wasn't forced through the origin",
  mSwapped: 'The reading was used as x, or the two columns are swapped',
  mUnit: 'The unit is off by a factor of 1000',
  match: 'Agrees with the calculated result',
  alsoOrigin: 'It also fits a line forced through the origin, so check which fit you used.',
  alsoNotOrigin: 'It also fits a line with an intercept, so check which fit you used.',
  also: (mistake: string) => `It also fits this case: “${mistake}”. Check that step.`,
  mistakesOne: "This doesn't match the calculated result. Possible cause:",
  mistakesMany: "This doesn't match the calculated result. Each of these would give your number:",
  unrecognized: "Couldn't identify the mistake",
  askSteps: (names: string) => `Fill in your own ${names} to compare each step.`,
  firstMismatch: (step: string) => `The first step that doesn't match is the ${step}`,
  givenExpected: (given: string, expected: string) => `You entered ${given}; the calculation gives ${expected}.`,
  finalMismatch: 'The difference is in the last step',
  finalNoDilution: 'The difference is in solving for concentration',
  finalCheck: (names: string) => `Your ${names} match the calculation. Check the dilution factor and unit conversion.`,
  finalCheckNoDilution: (names: string) => `Your ${names} match the calculation. Check the reading and formula you used.`,
  stepSlope: 'slope',
  stepIntercept: 'intercept',
  stepDiluted: 'measured concentration',
  stepFinal: 'final result',
  list: (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(''),
  qUnclear: "Couldn't tell which column is concentration and which is the reading. Please choose.",
  qSampleIds: 'One column looks like sample numbers. It is set to Ignore for now; please confirm.',
  qMeanSd: "The headers mention a mean or SD. An SD can't be used as a reading, so it is set to Ignore for now; please confirm.",
  qMixedUnits: 'Some readings include units, or the columns use different units. Check that they belong together.',
  qDecimalComma: 'Some numbers contain a comma. If it is a decimal mark, keep the option below checked.',
  summary: (groups: number, readings: string) => `${groups} concentrations · ${readings} · fitted to group means`,
  each: (n: number) => n === 1 ? '1 reading each' : `${n} readings each`,
  range: (a: number, b: number) => `${a}–${b} readings each`,
  twoGroups: "With only two concentrations the line always passes through both points, so the fit can't be judged and R² is hidden.",
})

export function issueText(issue: Issue): string {
  const t = text()
  switch (issue.code) {
    case 'no-data': return t.noData
    case 'no-x-column': return t.noX
    case 'no-y-column': return t.noY
    case 'need-two-x': return t.needTwoX
    case 'missing-x': return t.missingX(issue.rowNumber)
    case 'missing-y': return t.missingY(issue.rowNumber)
    case 'duplicate-x': return t.duplicateX(raw(issue.x), issue.rows.length)
    case 'missing-reading': return t.missingReading
    case 'volume-missing': return t.volumeMissing
    case 'volume-invalid': return t.volumeInvalid
    case 'factor-below-one': return t.factorBelowOne
    case 'flat': return t.flat
    case 'bad-number': {
      const where = issue.ref.table === 'standard'
        ? t.cell(issue.rowNumber, issue.colNumber)
        : t.readingCell(issue.ref.field === 'reading' ? issue.colNumber : 0)
      if (issue.reason === 'error-value') return t.badError(where, issue.raw)
      if (issue.reason === 'decimal-comma') return t.badComma(where, issue.raw)
      if (issue.reason === 'with-unit') return t.badUnit(where, issue.raw)
      return t.badText(where, issue.raw)
    }
  }
}

/** unit 是浓度单位，可为空。 */
export function checkText(check: Check, unit: string): string {
  const t = text()
  switch (check.kind) {
    case 'direction': return t.direction(sig(check.slope, 3))
    case 'unit-mix': return t.unitMix(check.sample, raw(check.reading), raw(check.maxReading))
    case 'outlier':
      return t.outlier(check.index, withUnit(raw(check.x), unit), sig(check.mean, 3), sig(check.predicted, 3))
    case 'scatter': return t.scatter(withUnit(raw(check.x), unit), sig(check.sd, 2), sig(check.othersSd, 2))
    case 'extrapolated':
      return check.side === 'above'
        ? t.above(check.sample, withUnit(sig(check.conc, 3), unit), withUnit(raw(check.xMax), unit))
        : t.below(check.sample, withUnit(sig(check.conc, 3), unit), withUnit(raw(check.xMin), unit))
    case 'negative': return t.negative(check.sample, withUnit(sig(check.conc, 3), unit))
    case 'near-zero': return t.nearZero(check.sample, measureText(check.conc, check.error, unit))
  }
}

/** 结果表「状态」列和计算步骤用的短句。 */
export function flagText(flag: ResultFlag): string {
  const t = text()
  if (flag === 'extrapolated') return t.flagExtrapolated
  return flag === 'negative' ? t.flagNegative : t.flagNearZero
}

export function noErrorText(reason: NoErrorReason): string {
  const t = text()
  if (reason === 'two-points') return t.noErrorTwo
  return reason === 'unreliable' ? t.noErrorUnreliable : t.noErrorScatter
}

/** 误差旁固定的说明。 */
export function errorScope(): string {
  return text().errorScope
}

export function mistakeText(kind: MistakeMatch['kind']): string {
  const t = text()
  switch (kind) {
    case 'not-multiplied': return t.mNotMultiplied
    case 'divided': return t.mDivided
    case 'volume-sum': return t.mVolumeSum
    case 'no-intercept': return t.mNoIntercept
    case 'intercept-sign': return t.mInterceptSign
    case 'sample-blank-only': return t.mSampleBlank
    case 'forced-origin': return t.mForcedOrigin
    case 'not-origin': return t.mNotOrigin
    case 'swapped': return t.mSwapped
    case 'unit-1000': return t.mUnit
  }
}

export function stepName(step: StepName): string {
  const t = text()
  return { slope: t.stepSlope, intercept: t.stepIntercept, diluted: t.stepDiluted, final: t.stepFinal }[step]
}

/** 答案核对：第一项是结论，其余是补充。没填答案时为空。 */
export function answerText(review: AnswerReview): string[] {
  const t = text()
  switch (review.state) {
    case 'none': return []
    case 'invalid': return [issueText(review.issue)]
    case 'match': {
      if (!review.also) return [t.match]
      const { kind } = review.also
      const also = kind === 'forced-origin' ? t.alsoOrigin
        : kind === 'not-origin' ? t.alsoNotOrigin : t.also(mistakeText(kind))
      return [t.match, also]
    }
    case 'mistakes':
      return [
        review.matches.length > 1 ? t.mistakesMany : t.mistakesOne,
        ...review.matches.map(match => `${mistakeText(match.kind)}　${match.formula}`),
      ]
    case 'unrecognized': {
      const step = review.steps.find(item => item.step === review.firstMismatch)
      const lines: string[] = []
      if (review.firstMismatch !== 'final' && step && step.given !== null) {
        lines.push(t.firstMismatch(stepName(step.step)), t.givenExpected(raw(step.given), sig(step.expected, 4)))
      } else if (!review.missing.length) {
        const names = t.list(review.steps.filter(item => item.state === 'ok').map(item => stepName(item.step)))
        const diluted = review.steps.some(item => item.step === 'diluted')
        lines.push(...(diluted ? [t.finalMismatch, t.finalCheck(names)] : [t.finalNoDilution, t.finalCheckNoDilution(names)]))
      } else {
        lines.push(t.unrecognized)
      }
      // 前面还有没填的步骤时，问题也可能出在那里。
      if (review.missing.length) lines.push(t.askSteps(t.list(review.missing.map(stepName))))
      return lines
    }
  }
}

export function pasteQuestionText(question: PasteQuestion): string {
  const t = text()
  return {
    unclear: t.qUnclear, 'sample-ids': t.qSampleIds, 'mean-sd': t.qMeanSd,
    'mixed-units': t.qMixedUnits, 'decimal-comma': t.qDecimalComma,
  }[question]
}

/** 「5 个浓度 · 每组 3 次读数 · 按浓度均值拟合」 */
export function summaryText(curve: Curve): string {
  const t = text()
  const counts = curve.groups.map(group => group.readings.length)
  const min = Math.min(...counts)
  const max = Math.max(...counts)
  return t.summary(curve.groups.length, min === max ? t.each(min) : t.range(min, max))
}

export function twoGroupsText(): string {
  return text().twoGroups
}

/** 数字范围，例如「0.00–2.00」，两端小数位一致。 */
export function rangeText(min: number, max: number): string {
  const decimals = Math.max(0, 2 - Math.floor(Math.log10(Math.max(Math.abs(min), Math.abs(max), 1e-300))))
  if (decimals > 5) return `${raw(min)}–${raw(max)}`
  return `${fixed(min, decimals)}–${fixed(max, decimals)}`
}
