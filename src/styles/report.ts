// 实验报告样式。单位 pt。取值由 part-3 使用，新增样式时照这个结构再写一个文件。

export interface ChartStyle {
  fontFamily: string
  ink: string
  paper: string
  /** 未知样投影 */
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
  fontFamily: 'Arial, "Helvetica Neue", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif',
  ink: '#000000',
  paper: '#FFFFFF',
  guide: '#6B6B6B',
  frame: 1,
  line: 1,
  errorBar: 0.75,
  errorCap: 5,
  pointDiameter: 5,
  majorTick: 5,
  minorTick: 3,
}
