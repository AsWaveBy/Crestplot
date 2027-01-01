// 全部共享类型。单元格始终保存用户输入的原文，数字只在计算时解析。

export type Lang = 'zh' | 'en'

// ---------- 工作表（会保存到草稿和备份） ----------

export type ColumnRole = 'x' | 'y' | 'ignore'

export interface StandardColumn {
  id: string
  /** 表头原文，可为空 */
  header: string
  role: ColumnRole
}

export interface StandardRow {
  id: string
  /** 与 columns 一一对应的原文 */
  cells: string[]
  /** 用户手动排除，原值保留 */
  excluded: boolean
}

export interface StandardTable {
  columns: StandardColumn[]
  rows: StandardRow[]
}

/** 名称为空表示使用当前语言的默认名称（浓度、吸光度）；单位为空表示用户还没填。 */
export interface Labels {
  xName: string
  xUnit: string
  yName: string
  yUnit: string
}

export interface Dilution {
  mode: 'factor' | 'volumes'
  /** 稀释倍数原文，空白当 1 */
  factor: string
  /** 定容体积原文 */
  final: string
  /** 取样体积原文，和定容体积同一单位 */
  aliquot: string
}

export interface UnknownRow {
  id: string
  name: string
  /** 读数原文，至少一项，空字符串表示没填 */
  readings: string[]
  dilution: Dilution
  /** 我算的结果 */
  answer: string
  /** 我算的测定液浓度，只在认不出错法时用 */
  dilutedAnswer: string
}

export interface FitOptions {
  subtractBlank: boolean
  throughOrigin: boolean
}

export interface ChartOptions {
  style: 'report'
  /** 毫米 */
  width: number
  height: number
  /** pt */
  fontSize: number
  /** 坐标轴标题，空白时用「名称 (单位)」 */
  xTitle: string
  yTitle: string
  /** 坐标范围原文，空白时自动 */
  xMin: string
  xMax: string
  yMin: string
  yMax: string
  errorBars: boolean
  showEquation: boolean
  showUnknowns: boolean
  /** 方程框左上角在绘图区里的比例位置（0–1，y 向下），null 表示自动 */
  equation: { x: number; y: number } | null
}

export interface Sheet {
  /** sample 是合成示例，不会写进个人草稿 */
  kind: 'sample' | 'personal'
  standards: StandardTable
  labels: Labels
  /** 用户确认过属于同一组的重复浓度 */
  mergedX: number[]
  unknowns: UnknownRow[]
  /** 学生自己的拟合结果原文，只在认不出错法时用 */
  student: { slope: string; intercept: string }
  fit: FitOptions
  chart: ChartOptions
}

// ---------- 位置和问题 ----------

export type UnknownField = 'name' | 'reading' | 'factor' | 'final' | 'aliquot' | 'answer' | 'dilutedAnswer'

export type CellRef =
  | { table: 'standard'; row: string; column: string }
  /** index 只用于 reading：第几次读数，从 0 开始 */
  | { table: 'unknown'; row: string; field: UnknownField; index?: number }

export type BadNumber = 'text' | 'error-value' | 'decimal-comma' | 'with-unit'

/** 每种问题只带文案需要的参数，文字由 i18n/findings.ts 生成。 */
export type Issue =
  | { code: 'no-data' }
  | { code: 'no-x-column' }
  | { code: 'no-y-column' }
  | { code: 'need-two-x' }
  | { code: 'missing-x' | 'missing-y'; ref: CellRef; rowNumber: number; colNumber: number }
  /** rowNumber、colNumber 从 1 开始；未知样的 colNumber 是第几次读数，其他字段为 0 */
  | { code: 'bad-number'; reason: BadNumber; raw: string; ref: CellRef; rowNumber: number; colNumber: number }
  | { code: 'duplicate-x'; x: number; rows: string[]; ref: CellRef }
  // 以下只影响单个未知样
  | { code: 'missing-reading' | 'volume-missing' | 'volume-invalid' | 'factor-below-one'; ref: CellRef }
  | { code: 'flat' }

// ---------- 计算结果（全部未舍入） ----------

export interface Point {
  x: number
  y: number
}

export interface LineFit {
  /** 是否强制过原点 */
  origin: boolean
  slope: number
  /** 过原点时固定为 0 */
  intercept: number
  /** 参与拟合的浓度组数 */
  n: number
  xMean: number
  yMean: number
  /** 带截距时为 Σ(X − X̄)²，过原点时为 ΣX² */
  spread: number
  /** 带截距时为 Σ(X − X̄)(Y − Ȳ)，过原点时为 ΣXY */
  cross: number
  /** 过原点、只有两组或 Y 全相同时为 null */
  r2: number | null
  /** 残差标准差 s，自由度为 0 时为 null */
  residualSd: number | null
  /** 带截距为 n − 2，过原点为 n − 1 */
  df: number
  /** 斜率为 0，无法反算 */
  flat: boolean
}

export interface Group {
  x: number
  /** 组成这一组的行 id */
  rows: string[]
  /** 未扣空白的原始读数和它们的位置，一一对应 */
  readings: number[]
  refs: CellRef[]
  /** 未扣空白的均值 */
  mean: number
  /** 样本标准差，只有一次读数时为 null */
  sd: number | null
}

export interface Curve {
  /** 参与拟合的浓度组，按 X 从小到大 */
  groups: Group[]
  /** 当前设置下的拟合，用（均值 − subtracted） */
  fit: LineFit
  /** 未扣空白的带截距拟合，只用于错法对照 */
  rawFit: LineFit
  /** 未扣空白的过原点拟合，只用于错法对照 */
  rawOriginFit: LineFit
  /** 未扣空白、X 与 Y 对调的拟合（X = 斜率·Y + 截距），只用于错法对照 */
  swappedFit: LineFit | null
  /** X = 0 组的均值，没有空白组时为 null。不代表已经扣除 */
  blank: number | null
  /** 实际从每个读数里减掉的值，没开扣空白时为 0 */
  subtracted: number
  xMin: number
  xMax: number
  /** 参与拟合的原始读数里的最大值 */
  maxReading: number
  /** 各组合并 SD，没有平行样时为 null */
  readingSd: number | null
}

export type NoErrorReason = 'two-points' | 'unreliable' | 'no-scatter'
export type ResultFlag = 'extrapolated' | 'negative' | 'near-zero'

export interface UnknownOk {
  status: 'ok'
  id: string
  name: string
  readings: number[]
  /** 未扣空白的读数均值 */
  mean: number
  /** 测定液浓度 */
  conc: number
  /** 测定液 95% 误差，不给时为 null */
  error: number | null
  noError: NoErrorReason | null
  factor: number
  /** 用两个体积算倍数时才有 */
  volumes: { final: number; aliquot: number } | null
  /** 原液浓度 = conc × factor */
  stock: number
  stockError: number | null
  flags: ResultFlag[]
}

export type UnknownResult =
  | UnknownOk
  | { status: 'error'; id: string; name: string; issue: Issue }
  /** 这一行没填读数和答案 */
  | { status: 'empty'; id: string }
  /** 标准样有问题，全部停用 */
  | { status: 'blocked'; id: string }

export type Check =
  | { kind: 'direction'; slope: number; ref: CellRef }
  | { kind: 'unit-mix'; sample: string; reading: number; maxReading: number; ref: CellRef }
  /** index 是按浓度从小到大的第几个点，从 1 开始；mean、predicted 都是原始读数的量 */
  | { kind: 'outlier'; index: number; x: number; mean: number; predicted: number; p: number; ref: CellRef }
  | { kind: 'scatter'; index: number; x: number; sd: number; othersSd: number; ref: CellRef }
  | { kind: 'extrapolated'; sample: string; conc: number; xMin: number; xMax: number; side: 'below' | 'above'; ref: CellRef }
  | { kind: 'negative'; sample: string; conc: number; ref: CellRef }
  | { kind: 'near-zero'; sample: string; conc: number; error: number; ref: CellRef }

export type MistakeKind =
  | 'not-multiplied'
  | 'divided'
  | 'volume-sum'
  | 'no-intercept'
  | 'intercept-sign'
  | 'sample-blank-only'
  | 'forced-origin'
  | 'not-origin'
  | 'swapped'
  | 'unit-1000'

export interface MistakeMatch {
  kind: MistakeKind
  /** 这种错法会得到的数 */
  value: number
  /** 相对差，0.01 表示 1% */
  diff: number
  /** 代入数字的算式，不含文字，中英通用 */
  formula: string
}

export type StepName = 'slope' | 'intercept' | 'diluted' | 'final'

export interface StepCheck {
  step: StepName
  state: 'ok' | 'mismatch' | 'missing'
  expected: number
  given: number | null
}

export type AnswerReview =
  | { state: 'none' }
  | { state: 'invalid'; issue: Issue }
  | { state: 'match'; also: MistakeMatch | null }
  | { state: 'mistakes'; matches: MistakeMatch[] }
  | { state: 'unrecognized'; steps: StepCheck[]; firstMismatch: StepName; missing: StepName[] }

export interface Analysis {
  /** 标准样的问题；不为空时 curve 为 null */
  issues: Issue[]
  curve: Curve | null
  /** 开了扣空白但没有空白组，本次没有扣 */
  blankMissing: boolean
  /** 与 sheet.unknowns 同序 */
  unknowns: UnknownResult[]
  checks: Check[]
  /** 与 sheet.unknowns 同序 */
  answers: AnswerReview[]
}

// ---------- 粘贴 ----------

export type PasteQuestion = 'unclear' | 'sample-ids' | 'mean-sd' | 'mixed-units' | 'decimal-comma'

export interface PasteColumn {
  header: string
  role: ColumnRole
  unit: string
  examples: string[]
}

export interface PastePlan {
  /** 包含表头行的完整网格 */
  grid: string[][]
  hasHeader: boolean
  columns: PasteColumn[]
  /** 不为空时先让用户确认 */
  questions: PasteQuestion[]
  decimalComma: boolean
}

export interface PasteChoice {
  hasHeader: boolean
  roles: ColumnRole[]
  decimalComma: boolean
}

// ---------- 图和导出 ----------

export interface ChartImage {
  /** 完整独立的 SVG，可直接存成文件 */
  svg: string
  /** 毫米 */
  width: number
  height: number
  /** 以下单位都是 viewBox 的 pt */
  plot: { x: number; y: number; width: number; height: number }
  /** 坐标轴两端的数值，屏幕上追踪样品时用来换算位置 */
  range: { xMin: number; xMax: number; yMin: number; yMax: number }
  equation: { x: number; y: number; width: number; height: number } | null
}

export interface RichCopy {
  html: string
  plain: string
}

export interface StepsText extends RichCopy {
  /** a、b、R² 的推导，给方程旁的展开区 */
  detail: string[]
  /** 逐行文字，给界面显示 */
  lines: string[]
}

// ---------- 保存 ----------

export interface DraftRecord {
  sheet: Sheet
  /** 每保存一次加 1，用来发现多标签页冲突 */
  revision: number
  /** 毫秒时间戳 */
  savedAt: number
  /** 写入的标签页代号 */
  writer: string
}

export type SaveResult =
  | { ok: true; record: DraftRecord }
  | { ok: false; reason: 'conflict'; current: DraftRecord | null }
  | { ok: false; reason: 'quota' | 'failed' }

export type LoadResult =
  | { state: 'ok'; record: DraftRecord }
  | { state: 'empty' }
  | { state: 'damaged' | 'failed' }

export type SaveState =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved'; at: number }
  | { state: 'unsaved'; reason: 'quota' | 'failed' }
  | { state: 'conflict'; theirs: DraftRecord | null }

export interface BackupPreview {
  sheet: Sheet
  createdAt: string
}

export interface OfflineUI {
  /** 传函数，切换语言时重新取文字 */
  status(text: () => string): void
  /** 不传参数表示隐藏按钮 */
  retry(action?: () => void): void
  update(action?: () => void): void
  /** 有未保存的内容时返回 false */
  canRefresh(): boolean
}
