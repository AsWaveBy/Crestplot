// 问题、检查提示和算错排查的文字。只说发现了什么、建议查哪里，不下「合格」之类的结论。
import type {
  AnswerReview, Check, Curve, Issue, MistakeMatch, NoErrorReason, PasteQuestion, ResultFlag, StepName,
} from '../contracts.ts'
import { fixed, measureText, raw, sig } from '../format.ts'
import { messages } from './core.ts'

/** 中文里样品名以字母或数字结尾时，后面空一格。 */
export const spaced = (name: string) => /[A-Za-z0-9]$/.test(name) ? `${name} ` : name

const withUnit = (value: string, unit: string) => unit ? `${value} ${unit}` : value

const text = messages({
  noData: '从 Excel 复制浓度和读数，粘贴到这里。',
  noX: '还没有浓度列，先指定一列。',
  noY: '还没有读数列，至少指定一列。',
  needTwoX: '至少要两个不同的浓度才能画线。',
  missingX: (row: number) => `第 ${row} 行有读数，没填浓度。`,
  missingY: (row: number) => `第 ${row} 行有浓度，没填读数。`,
  cell: (row: number, col: number) => `第 ${row} 行第 ${col} 列`,
  readingCell: (n: number) => n > 0 ? `第 ${n} 次读数` : '这一格',
  badText: (where: string, value: string) => `${where}的「${value}」不是数字。`,
  badError: (where: string, value: string) => `${where}是「${value}」，表格公式出错了，回原表检查。`,
  badComma: (where: string, value: string) => `${where}的「${value}」里有逗号，分不清是小数点还是千分位。改用小数点。`,
  badUnit: (where: string, value: string) => `${where}的「${value}」带了单位。只留数字，单位写在表头。`,
  duplicateX: (x: string, count: number) => `浓度 ${x} 出现在 ${count} 行，是同一组的平行读数吗？`,
  missingReading: '填了答案，没填读数。',
  volumeMissing: '定容体积和取样体积都要填。',
  volumeInvalid: '定容体积和取样体积都要大于 0。',
  factorBelowOne: '稀释倍数不能小于 1，没稀释填 1。两个体积是不是填反了？',
  flat: '斜率为 0，读数不随浓度变化，算不出浓度。检查标准样的读数。',
  direction: (slope: string) => `斜率是 ${slope}，吸光度随浓度升高反而下降。是不是填成了透光率，或者两列填反了？`,
  unitMix: (sample: string, reading: string, max: string) => `${spaced(sample)}的读数 ${reading} 超过最高标准读数 ${max} 的 10 倍。是不是混用了 mAU 和 AU，或者小数点错位？`,
  outlier: (index: number, x: string, mean: string, predicted: string) => `第 ${index} 个点（浓度 ${x}）偏离直线：读数 ${mean}，按其他点估计约 ${predicted}。检查读数或配制。`,
  scatter: (x: string, sd: string, others: string) => `浓度 ${x} 的平行读数太散：SD ${sd}，其他组合并后 ${others}。检查有没有抄错。`,
  above: (sample: string, conc: string, limit: string) => `${spaced(sample)}的测定液浓度 ${conc} 超过最高标准 ${limit}，属于外推，仅供参考。最好稀释后重测，或加更高的标准点。`,
  below: (sample: string, conc: string, limit: string) => `${spaced(sample)}的测定液浓度 ${conc} 低于最低标准 ${limit}，属于外推，仅供参考。最好加更低的标准点。`,
  negative: (sample: string, conc: string) => `${spaced(sample)}的浓度是负数（${conc}）。检查空白和读数。`,
  nearZero: (sample: string, conc: string) => `${spaced(sample)}的浓度 ${conc} 太低，和 0 分不开。`,
  // 写在样品自己那一行里，不再重复样品名
  aboveHere: (limit: string) => `测定液浓度超过最高标准 ${limit}，属于外推，仅供参考。最好稀释后重测，或加更高的标准点。`,
  belowHere: (limit: string) => `测定液浓度低于最低标准 ${limit}，属于外推，仅供参考。最好加更低的标准点。`,
  negativeHere: '浓度是负数。检查空白和读数。',
  nearZeroHere: '浓度太低，和 0 分不开。',
  unitMixHere: (reading: string, max: string) => `读数 ${reading} 超过最高标准读数 ${max} 的 10 倍。是不是混用了 mAU 和 AU，或者小数点错位？`,
  flagExtrapolated: '外推，仅供参考',
  flagNegative: '浓度为负，检查空白和读数',
  flagNearZero: '与 0 分不开',
  noErrorTwo: '只有两个浓度，算不出误差',
  noErrorUnreliable: '标准点太少或太散，误差不可靠，未显示',
  noErrorScatter: '标准点完全在一条直线上，算不出误差',
  errorScope: '只含标准曲线和读数的误差，不含移液、定容和称量',
  mNotMultiplied: '没乘稀释倍数',
  mDivided: '稀释倍数用反了，应该乘',
  mVolumeSum: '稀释体积加错了，倍数 = 定容体积 ÷ 取样体积',
  mNoIntercept: '没减截距，或只给标准扣了空白',
  mInterceptSign: '截距的正负号反了',
  mSampleBlank: '只给样品扣了空白，标准没扣',
  mForcedOrigin: '拟合时强制过了原点',
  mNotOrigin: '拟合时没有过原点',
  mSwapped: '读数代到了 x 的位置，或两列填反',
  mUnit: '单位差了 1000 倍',
  cause: (name: string, what: string) => `${spaced(name)}${what}`,
  cNotMultiplied: '可能没乘稀释倍数',
  cDivided: '可能把稀释倍数用反了',
  cVolumeSum: '可能把稀释体积加错了',
  cNoIntercept: '可能没减截距',
  cInterceptSign: '可能把截距的正负号弄反了',
  cSampleBlank: '可能只给样品扣了空白',
  cForcedOrigin: '可能强制过了原点',
  cNotOrigin: '可能没有过原点',
  cSwapped: '可能把读数代到了 x 的位置',
  cUnit: '的单位可能差了 1000 倍',
  match: (given: string) => `你算的 ${given} 对得上`,
  alsoOrigin: '强制过原点也能算出这个数，确认一下拟合方式。',
  alsoNotOrigin: '不强制过原点也能算出这个数，确认一下拟合方式。',
  also: (mistake: string) => `另外，「${mistake}」也能算出这个数，确认一下这一步。`,
  mistakesOne: (mistake: string) => `可能是${mistake}`,
  mistakesNote: (given: string) => `你算的 ${given} 对不上`,
  mistakesMany: (n: number, given: string) => `你算的 ${given} 对不上，有 ${n} 种可能`,
  unrecognized: (given: string) => `你算的 ${given} 对不上，没找到原因`,
  askSteps: (names: string) => `填上你的${names}，可以逐项对比。`,
  firstMismatch: (step: string) => `第一个对不上的是${step}`,
  givenExpected: (given: string, expected: string) => `你填 ${given}，这里算出 ${expected}。`,
  finalMismatch: '问题在最后一步',
  finalNoDilution: '问题在反算浓度这一步',
  finalCheck: (names: string) => `${names}都对得上，检查稀释倍数和单位换算。`,
  finalCheckNoDilution: (names: string) => `${names}都对得上，检查代入的读数和公式。`,
  stepSlope: '斜率',
  stepIntercept: '截距',
  stepDiluted: '测定液浓度',
  stepFinal: '最后结果',
  list: (names: string[]) => names.join('、'),
  qUnclear: '分不清哪列是浓度、哪列是读数，选一下。',
  qSampleIds: '有一列像样品编号，先设成了忽略，确认一下。',
  qMeanSd: '表头里有均值或 SD。SD 不能当读数，先设成了忽略，确认一下。',
  qMixedUnits: '读数带了单位，或者几列单位不一样，确认能放在一起用。',
  qDecimalComma: '数字里有逗号。是小数点的话，保持下面的勾选。',
  summary: (groups: number, readings: string) => `${groups} 个浓度 · ${readings} · 按浓度均值拟合`,
  each: (n: number) => n === 1 ? '每组 1 次读数' : `每组 ${n} 次读数`,
  range: (a: number, b: number) => `每组 ${a}–${b} 次读数`,
  twoGroups: '只有两个浓度，直线必过两点，R² 没有意义，不显示。',
}, {
  noData: 'Copy concentrations and readings in Excel, then paste them here.',
  noX: 'No concentration column. Choose one.',
  noY: 'No reading column. Choose at least one.',
  needTwoX: 'At least two different concentrations are needed.',
  missingX: (row: number) => `Row ${row} has a reading but no concentration.`,
  missingY: (row: number) => `Row ${row} has a concentration but no reading.`,
  cell: (row: number, col: number) => `Row ${row}, column ${col}`,
  readingCell: (n: number) => n > 0 ? `Reading ${n}` : 'This cell',
  badText: (where: string, value: string) => `${where}: “${value}” isn’t a number.`,
  badError: (where: string, value: string) => `${where} is “${value}”, a spreadsheet error. Check the original sheet.`,
  badComma: (where: string, value: string) => `${where}: the comma in “${value}” could be a decimal or a thousands mark. Use a decimal point.`,
  badUnit: (where: string, value: string) => `${where}: “${value}” includes a unit. Keep the number only; the unit goes in the header.`,
  duplicateX: (x: string, count: number) => `Concentration ${x} appears in ${count} rows. Are they replicates?`,
  missingReading: 'There’s an answer but no reading.',
  volumeMissing: 'Enter both volumes.',
  volumeInvalid: 'Both volumes must be greater than 0.',
  factorBelowOne: 'The dilution factor can’t be below 1. Use 1 if not diluted. Are the two volumes swapped?',
  flat: 'The slope is 0, so the concentration can’t be calculated. Check the standard readings.',
  direction: (slope: string) => `The slope is ${slope}: absorbance falls as concentration rises. Are these transmittance values, or are the columns swapped?`,
  unitMix: (sample: string, reading: string, max: string) => `${sample}: the reading ${reading} is over 10 times the highest standard, ${max}. Mixed mAU and AU, or a misplaced decimal point?`,
  outlier: (index: number, x: string, mean: string, predicted: string) => `Point ${index} (concentration ${x}) is off the line: it reads ${mean}, and the others suggest about ${predicted}. Check the reading or the preparation.`,
  scatter: (x: string, sd: string, others: string) => `Replicates at concentration ${x} are scattered: SD ${sd}, against ${others} for the other groups combined. Check for a copying error.`,
  above: (sample: string, conc: string, limit: string) => `${sample}: measured concentration ${conc} is above the highest standard, ${limit}. Extrapolated, for reference only. Dilute and measure again, or add a higher standard.`,
  below: (sample: string, conc: string, limit: string) => `${sample}: measured concentration ${conc} is below the lowest standard, ${limit}. Extrapolated, for reference only. Add a lower standard.`,
  negative: (sample: string, conc: string) => `${sample}: the concentration is negative (${conc}). Check the blank and the reading.`,
  nearZero: (sample: string, conc: string) => `${sample}: ${conc} is too low to tell apart from 0.`,
  aboveHere: (limit: string) => `Measured concentration is above the highest standard, ${limit}. Extrapolated, for reference only. Dilute and measure again, or add a higher standard.`,
  belowHere: (limit: string) => `Measured concentration is below the lowest standard, ${limit}. Extrapolated, for reference only. Add a lower standard.`,
  negativeHere: 'The concentration is negative. Check the blank and the reading.',
  nearZeroHere: 'Too low to tell apart from 0.',
  unitMixHere: (reading: string, max: string) => `The reading ${reading} is over 10 times the highest standard, ${max}. Mixed mAU and AU, or a misplaced decimal point?`,
  flagExtrapolated: 'Extrapolated, for reference only',
  flagNegative: 'Negative; check the blank and reading',
  flagNearZero: "Can’t be told apart from 0",
  noErrorTwo: 'With only two concentrations, no error can be calculated',
  noErrorUnreliable: 'Too few standards, or too much scatter, for a reliable error',
  noErrorScatter: 'The standards fall exactly on a line, so no error can be calculated',
  errorScope: 'Covers the curve and readings only, not pipetting, volumetric or weighing errors',
  mNotMultiplied: "The dilution factor hasn’t been applied",
  mDivided: 'Divided by the dilution factor instead of multiplying',
  mVolumeSum: 'The dilution volumes were added wrongly; the factor is final volume ÷ volume taken',
  mNoIntercept: "The intercept wasn’t subtracted, or only the standards were blank-corrected",
  mInterceptSign: 'The intercept has the wrong sign',
  mSampleBlank: 'Only the sample was blank-corrected, not the standards',
  mForcedOrigin: 'The line was forced through the origin',
  mNotOrigin: "The line wasn’t forced through the origin",
  mSwapped: 'The reading was used as x, or the two columns are swapped',
  mUnit: 'The unit is off by a factor of 1000',
  cause: (name: string, what: string) => `${name} ${what}`,
  cNotMultiplied: 'may be missing the dilution factor',
  cDivided: 'may be divided by the dilution factor',
  cVolumeSum: 'may use the wrong dilution volumes',
  cNoIntercept: 'may be missing the intercept',
  cInterceptSign: 'may have the intercept’s sign flipped',
  cSampleBlank: 'may have only the sample blank-corrected',
  cForcedOrigin: 'may use a line forced through the origin',
  cNotOrigin: 'may use a line not forced through the origin',
  cSwapped: 'may have x and y swapped',
  cUnit: 'may be off by a factor of 1000',
  match: (given: string) => `Your ${given} matches`,
  alsoOrigin: 'Forcing the line through the origin gives the same number. Check which fit you used.',
  alsoNotOrigin: 'Not forcing the line through the origin gives the same number. Check which fit you used.',
  also: (mistake: string) => `This mistake gives the same number: “${mistake}”. Check that step.`,
  mistakesOne: (mistake: string) => `Possible cause: ${mistake.charAt(0).toLowerCase()}${mistake.slice(1)}`,
  mistakesNote: (given: string) => `Your ${given} doesn’t match`,
  mistakesMany: (n: number, given: string) => `Your ${given} doesn’t match. ${n} possible causes`,
  unrecognized: (given: string) => `Your ${given} doesn’t match, cause not found`,
  askSteps: (names: string) => `Enter your ${names} to compare each step.`,
  firstMismatch: (step: string) => `The first step that doesn’t match is the ${step}`,
  givenExpected: (given: string, expected: string) => `You have ${given}; the calculation gives ${expected}.`,
  finalMismatch: 'The difference is in the last step',
  finalNoDilution: 'The difference is in solving for concentration',
  finalCheck: (names: string) => `Your ${names} match. Check the dilution factor and unit conversion.`,
  finalCheckNoDilution: (names: string) => `Your ${names} match. Check the reading and formula you used.`,
  stepSlope: 'slope',
  stepIntercept: 'intercept',
  stepDiluted: 'measured concentration',
  stepFinal: 'final result',
  list: (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(''),
  qUnclear: 'Which column is concentration, and which is the reading?',
  qSampleIds: 'One column looks like sample numbers. It’s set to Ignore; check that’s right.',
  qMeanSd: 'The headers mention a mean or SD. An SD isn’t a reading, so it’s set to Ignore; check that’s right.',
  qMixedUnits: 'Some readings include units, or the columns use different units. Check they belong together.',
  qDecimalComma: 'Some numbers contain a comma. If it’s a decimal mark, keep the box below checked.',
  summary: (groups: number, readings: string) => `${groups} concentrations · ${readings} · fitted to group means`,
  each: (n: number) => n === 1 ? '1 reading each' : `${n} readings each`,
  range: (a: number, b: number) => `${a}–${b} readings each`,
  twoGroups: 'With two concentrations the line always passes through both points, so R² means nothing and isn’t shown.',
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

/** 写在样品自己那一行里的提示。标准样的提示没有归属的样品，用 checkText。 */
export function sampleCheckText(check: Check, unit: string): string {
  const t = text()
  switch (check.kind) {
    case 'unit-mix': return t.unitMixHere(raw(check.reading), raw(check.maxReading))
    case 'extrapolated':
      return check.side === 'above' ? t.aboveHere(withUnit(raw(check.xMax), unit)) : t.belowHere(withUnit(raw(check.xMin), unit))
    case 'negative': return t.negativeHere
    case 'near-zero': return t.nearZeroHere
    default: return checkText(check, unit)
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

/** 只有一个样品对不上、也只对上一种错法时，标题直接说是哪一步。 */
export function causeTitle(name: string, kind: MistakeMatch['kind']): string {
  const t = text()
  const causes: Record<MistakeMatch['kind'], string> = {
    'not-multiplied': t.cNotMultiplied,
    divided: t.cDivided,
    'volume-sum': t.cVolumeSum,
    'no-intercept': t.cNoIntercept,
    'intercept-sign': t.cInterceptSign,
    'sample-blank-only': t.cSampleBlank,
    'forced-origin': t.cForcedOrigin,
    'not-origin': t.cNotOrigin,
    swapped: t.cSwapped,
    'unit-1000': t.cUnit,
  }
  return t.cause(name, causes[kind])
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

/** 答案核对：第一项是结论，其余是补充。没填答案时为空。given 是用户填的答案，带单位。 */
export function answerText(review: AnswerReview, given: string): string[] {
  const t = text()
  switch (review.state) {
    case 'none': return []
    case 'invalid': return [issueText(review.issue)]
    case 'match': {
      if (!review.also) return [t.match(given)]
      const { kind } = review.also
      const also = kind === 'forced-origin' ? t.alsoOrigin
        : kind === 'not-origin' ? t.alsoNotOrigin : t.also(mistakeText(kind))
      return [t.match(given), also]
    }
    case 'mistakes':
      // 算式由界面单独排版。
      return review.matches.length > 1
        ? [t.mistakesMany(review.matches.length, given)]
        : [t.mistakesNote(given), t.mistakesOne(mistakeText(review.matches[0].kind))]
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
        lines.push(t.unrecognized(given))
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
