// 实验报告图表样式。单位 pt，新增样式时照这个结构再写一个文件。

export interface ChartStyle {
  fontFamily: string
  ink: string
  paper: string
  /** 未知样投影辅助虚线 */
  guide: string
  frame: number
  line: number
  errorBar: number
  errorCap: number
  pointDiameter: number
  majorTick: number
  minorTick: number
}

export const reportStyle: ChartStyle = {
  fontFamily: 'Arial, "Helvetica Neue", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif',
  ink: '#000000',
  paper: '#FFFFFF',
  guide: '#595959',
  frame: 0.95,
  line: 1.15,
  errorBar: 0.75,
  errorCap: 4.8,
  pointDiameter: 5,
  majorTick: 4.8,
  minorTick: 2.8,
}
