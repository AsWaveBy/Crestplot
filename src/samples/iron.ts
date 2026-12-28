// 原创合成示例：邻二氮菲分光光度法测铁，510 nm，1 cm 比色皿。
// Fe(phen)₃²⁺ 的摩尔吸光系数约 1.11×10⁴ L·mol⁻¹·cm⁻¹，折合约 0.199 L·mg⁻¹，和这里的斜率 0.2 相符。
import type { Sheet, UnknownRow } from '../contracts.ts'
import { messages } from '../i18n/core.ts'
import { defaultChart, defaultFit } from '../data/sheet.ts'

const text = messages({ water: (n: number) => `水样 ${n}` }, { water: (n: number) => `Water ${n}` })

const standards = [
  ['0.00', '0.018', '0.020', '0.022'],
  ['0.50', '0.120', '0.122', '0.124'],
  ['1.00', '0.214', '0.216', '0.218'],
  ['1.50', '0.320', '0.322', '0.324'],
  ['2.00', '0.418', '0.420', '0.422'],
]

function water(n: number, reading: string, answer: string): UnknownRow {
  return {
    id: `sample-u${n}`,
    name: text().water(n),
    readings: [reading],
    dilution: { mode: 'volumes', factor: '', final: '25', aliquot: '5' },
    answer,
    dilutedAnswer: '',
  }
}

/** 第一个水样故意忘了乘稀释倍数，打开就能看到算错排查的样子。 */
export function ironSample(): Sheet {
  return {
    kind: 'sample',
    standards: {
      columns: ['x', 'y1', 'y2', 'y3'].map(id => ({ id: `sample-${id}`, header: '', role: id === 'x' ? 'x' : 'y' })),
      rows: standards.map((cells, i) => ({ id: `sample-r${i + 1}`, cells: [...cells], excluded: false })),
    },
    labels: { xName: '', xUnit: 'mg/L', yName: '', yUnit: '' },
    mergedX: [],
    unknowns: [water(1, '0.368', '1.74'), water(2, '0.290', '6.75')],
    student: { slope: '', intercept: '' },
    fit: defaultFit(),
    chart: defaultChart(),
  }
}
