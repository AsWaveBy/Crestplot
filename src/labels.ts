// 名称、单位和符号的默认值。名称为空时跟随界面语言，用户填过的不翻译。
import type { Labels, Sheet } from './contracts.ts'
import { messages } from './i18n/core.ts'

const text = messages({
  concentration: '浓度',
  absorbance: '吸光度',
  sample: (n: number) => `样品 ${n}`,
}, {
  concentration: 'Concentration',
  absorbance: 'Absorbance',
  sample: (n: number) => `Sample ${n}`,
})

export function xName(labels: Labels): string {
  return labels.xName.trim() || text().concentration
}

export function yName(labels: Labels): string {
  return labels.yName.trim() || text().absorbance
}

/** 信号名是不是吸光度。空白表示默认的吸光度。 */
export function isAbsorbance(name: string): boolean {
  const value = name.trim()
  return !value || /吸光|absorb/i.test(value) || /^abs\b\.?/i.test(value) || /^A(?:[_ ]?\d+)?$/.test(value)
}

/** 方程里的符号：吸光度用 A，其他信号用 y；浓度用 c，其他用 x。 */
export function symbols(labels: Labels): { x: string; y: string } {
  const x = labels.xName.trim()
  const isConcentration = !x || /浓度|conc/i.test(x) || /^c$/i.test(x)
  return { x: isConcentration ? 'c' : 'x', y: isAbsorbance(labels.yName) ? 'A' : 'y' }
}

/** 坐标轴标题：「浓度 (mg/L)」，没有单位时只写名称。 */
export function axisTitle(sheet: Sheet, axis: 'x' | 'y'): string {
  const custom = (axis === 'x' ? sheet.chart.xTitle : sheet.chart.yTitle).trim()
  if (custom) return custom
  const name = axis === 'x' ? xName(sheet.labels) : yName(sheet.labels)
  const unit = (axis === 'x' ? sheet.labels.xUnit : sheet.labels.yUnit).trim()
  return unit ? `${name} (${unit})` : name
}

/** 未知样没填名称时按位置起名。index 从 0 开始。 */
export function sampleName(name: string, index: number): string {
  return name.trim() || text().sample(index + 1)
}
