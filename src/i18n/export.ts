// 画图导出、结果表和计算步骤的中英文案。
import { messages } from './core.ts'

export const exportText = messages({
  // 结果表表头
  colSample: '样品',
  colReading: (unit: string) => unit ? `读数 (${unit})` : '读数',
  colMeasured: (unit: string) => unit ? `测定液浓度 (${unit})` : '测定液浓度',
  colError: (unit: string) => unit ? `95% 误差 (${unit})` : '95% 误差',
  colFactor: '稀释倍数',
  colStock: (unit: string) => unit ? `原液浓度 (${unit})` : '原液浓度',
  colStockError: (unit: string) => unit ? `原液 95% 误差 (${unit})` : '原液 95% 误差',
  colStatus: '状态',
  meanOf: (mean: string, count: number) => `${mean}（${count} 次均值）`,
  flagJoin: '；',
  tableNote: (scope: string) => `注：${scope}。`,

  // 计算步骤
  stepCurve: '标准曲线',
  fitRange: (range: string) => `拟合范围 ${range}`,
  fixedOrigin: '固定截距为 0',
  blankSubtracted: (blank: string) => `扣除空白 B = ${blank}（标准和样品都减过一次）`,
  excludedPoints: (list: string) => `已排除浓度：${list}`,
  listJoin: '、',
  sampleHeading: (name: string) => name,
  sampleHeadingMulti: (name: string, count: number, mean: string) => `${name}（${count} 次读数均值 ${mean}）`,
  stepMeasured: '测定液浓度',
  stepStock: '原液浓度',
  error95: (value: string) => `95% 误差 ± ${value}`,
  writtenAs: (text: string) => `写作 ${text}`,
  sampleNotes: (flags: string) => `提示：${flags}`,
  stepsFooter: (scope: string) => `注：计算过程用未舍入的数，只在显示时舍入。${scope}。`,

  // 方程推导详情
  detailSummary: (n: number, xEq: string, xMean: string, yEq: string, yMean: string) =>
    `n = ${n}，X̄ ${xEq} ${xMean}，Ȳ ${yEq} ${yMean}`,
  detailSummaryOrigin: (n: number, xEq: string, xMean: string, yEq: string, yMean: string) =>
    `n = ${n}，X̄ ${xEq} ${xMean}，Ȳ ${yEq} ${yMean}（固定截距为 0）`,
  detailSums: (xxEq: string, sxx: string, xyEq: string, sxy: string) =>
    `Sxx = Σ(Xᵢ − X̄)² ${xxEq} ${sxx}，Sxy = Σ(Xᵢ − X̄)(Yᵢ − Ȳ) ${xyEq} ${sxy}`,
  detailSumsOrigin: (xxEq: string, sxx: string, xyEq: string, sxy: string) =>
    `ΣXᵢ² ${xxEq} ${sxx}，ΣXᵢYᵢ ${xyEq} ${sxy}`,
  detailSlope: (sxy: string, sxx: string, eq: string, slope: string) =>
    `a = Sxy ÷ Sxx = ${sxy} ÷ ${sxx} ${eq} ${slope}`,
  detailSlopeOrigin: (sxy: string, sxx: string, eq: string, slope: string) =>
    `a = ΣXᵢYᵢ ÷ ΣXᵢ² = ${sxy} ÷ ${sxx} ${eq} ${slope}`,
  detailIntercept: (yMean: string, slope: string, xMean: string, eq: string, intercept: string) =>
    `b = Ȳ − aX̄ = ${yMean} − ${slope} × ${xMean} ${eq} ${intercept}`,
  detailInterceptOrigin: 'b = 0（固定截距为 0）',
  detailR2: (yyEq: string, syy: string, r2Eq: string, r2: string) =>
    `Syy = Σ(Yᵢ − Ȳ)² ${yyEq} ${syy}，R² = Sxy² ÷ (Sxx × Syy) ${r2Eq} ${r2}`,
  detailOriginNoR2: '强制过原点时不显示普通 R²。',
  detailFlatR2: 'Y 全部相同，不显示 R²。',
}, {
  // Result table headers
  colSample: 'Sample',
  colReading: (unit: string) => unit ? `Reading (${unit})` : 'Reading',
  colMeasured: (unit: string) => unit ? `Measured conc. (${unit})` : 'Measured conc.',
  colError: (unit: string) => unit ? `95% error (${unit})` : '95% error',
  colFactor: 'Dilution',
  colStock: (unit: string) => unit ? `Original conc. (${unit})` : 'Original conc.',
  colStockError: (unit: string) => unit ? `Original 95% error (${unit})` : 'Original 95% error',
  colStatus: 'Status',
  meanOf: (mean: string, count: number) => `${mean} (mean of ${count})`,
  flagJoin: '; ',
  tableNote: (scope: string) => `Note: ${scope}.`,

  // Calculation steps
  stepCurve: 'Calibration curve',
  fitRange: (range: string) => `range ${range}`,
  fixedOrigin: 'fixed intercept at 0',
  blankSubtracted: (blank: string) => `blank B = ${blank} subtracted once from both standards and samples`,
  excludedPoints: (list: string) => `Excluded standards: ${list}`,
  listJoin: ', ',
  sampleHeading: (name: string) => name,
  sampleHeadingMulti: (name: string, count: number, mean: string) => `${name} (mean of ${count} readings: ${mean})`,
  stepMeasured: 'Measured concentration',
  stepStock: 'Original concentration',
  error95: (value: string) => `95% error ± ${value}`,
  writtenAs: (text: string) => `written as ${text}`,
  sampleNotes: (flags: string) => `Notes: ${flags}`,
  stepsFooter: (scope: string) => `Note: Calculations use unrounded values and round only for display. ${scope}.`,

  // Fit derivation detail
  detailSummary: (n: number, xEq: string, xMean: string, yEq: string, yMean: string) =>
    `n = ${n}, X̄ ${xEq} ${xMean}, Ȳ ${yEq} ${yMean}`,
  detailSummaryOrigin: (n: number, xEq: string, xMean: string, yEq: string, yMean: string) =>
    `n = ${n}, X̄ ${xEq} ${xMean}, Ȳ ${yEq} ${yMean} (fixed intercept at 0)`,
  detailSums: (xxEq: string, sxx: string, xyEq: string, sxy: string) =>
    `Sxx = Σ(Xᵢ − X̄)² ${xxEq} ${sxx}, Sxy = Σ(Xᵢ − X̄)(Yᵢ − Ȳ) ${xyEq} ${sxy}`,
  detailSumsOrigin: (xxEq: string, sxx: string, xyEq: string, sxy: string) =>
    `ΣXᵢ² ${xxEq} ${sxx}, ΣXᵢYᵢ ${xyEq} ${sxy}`,
  detailSlope: (sxy: string, sxx: string, eq: string, slope: string) =>
    `a = Sxy ÷ Sxx = ${sxy} ÷ ${sxx} ${eq} ${slope}`,
  detailSlopeOrigin: (sxy: string, sxx: string, eq: string, slope: string) =>
    `a = ΣXᵢYᵢ ÷ ΣXᵢ² = ${sxy} ÷ ${sxx} ${eq} ${slope}`,
  detailIntercept: (yMean: string, slope: string, xMean: string, eq: string, intercept: string) =>
    `b = Ȳ − aX̄ = ${yMean} − ${slope} × ${xMean} ${eq} ${intercept}`,
  detailInterceptOrigin: 'b = 0 (fixed intercept at 0)',
  detailR2: (yyEq: string, syy: string, r2Eq: string, r2: string) =>
    `Syy = Σ(Yᵢ − Ȳ)² ${yyEq} ${syy}, R² = Sxy² ÷ (Sxx × Syy) ${r2Eq} ${r2}`,
  detailOriginNoR2: 'Ordinary R² is hidden when forced through the origin.',
  detailFlatR2: 'All Y values are identical, so R² is hidden.',
})
