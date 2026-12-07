import dayjs from 'dayjs'
import { toast } from 'sonner'
import type { ReportSummaryResponse, TeacherReportsResponse } from '@/api/report-api'

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface ManagementReportPrintInput {
  generatedBy?: string
  stats: Array<{ label: string; value: number | string; sub?: string }>
  apiData?: ReportSummaryResponse
  filterSummary?: string[]
}

export function buildManagementReportHtml(input: ManagementReportPrintInput): string {
  const generatedAt = dayjs().format('MMM D, YYYY h:mm A')
  const logoSrc = typeof window !== 'undefined' ? `${window.location.origin}/dreamsky-logo.jpeg` : '/dreamsky-logo.jpeg'

  const leadsByMonth = input.apiData?.leadsByMonth ?? []
  const appsByMonth = input.apiData?.applicationsByMonth ?? []
  const convTrend = input.apiData?.conversionTrend ?? []
  const months = Array.from(
    new Set([
      ...leadsByMonth.map((m) => m.month),
      ...appsByMonth.map((m) => m.month),
      ...convTrend.map((m) => m.month),
    ])
  )

  const countries = input.apiData?.countryDistribution ?? []
  const sources = input.apiData?.sourceDistribution ?? []

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Analytics Report (${escapeHtml(dayjs().format('YYYY-MM-DD'))}) — DreamSky Education Consultancy</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #f8fafc; }
    .sheet { max-width: 900px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px 32px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 46px; height: 46px; border-radius: 8px; object-fit: cover; }
    .brand h1 { margin: 0; font-size: 17px; }
    .brand p { margin: 2px 0 0; font-size: 12px; color: #475569; }
    .meta { text-align: right; font-size: 12px; color: #475569; }
    .filters { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 18px; }
    .pill { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 999px; padding: 3px 10px; font-size: 11px; color: #334155; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; background: #f8fafc; }
    .kpi .k-label { font-size: 11px; text-transform: uppercase; color: #64748b; }
    .kpi .k-val { font-size: 22px; font-weight: 700; margin-top: 4px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: #334155; margin: 22px 0 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; font-size: 12px; }
    th { background: #f1f5f9; color: #475569; font-weight: 600; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
    .actions { max-width: 900px; margin: 0 auto 12px; display: flex; justify-content: flex-end; }
    .btn { padding: 8px 14px; border-radius: 6px; border: 0; background: #0f172a; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { border: 0; padding: 12px; }
      .actions { display: none; }
    }
  </style>
</head>
<body>
  <div class="actions">
    <button class="btn" onclick="window.print()">Print / Save PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <img src="${escapeHtml(logoSrc)}" alt="DreamSky Logo" onerror="this.style.display='none'" />
        <div>
          <h1>DREAM SKY EDUCATION CONSULTANCY</h1>
          <p>Consultancy Management &amp; Pipeline Report</p>
        </div>
      </div>
      <div class="meta">
        <div>Generated: ${escapeHtml(generatedAt)}</div>
        ${input.generatedBy ? `<div>Prepared By: ${escapeHtml(input.generatedBy)}</div>` : ''}
      </div>
    </div>

    ${
      input.filterSummary && input.filterSummary.length > 0
        ? `<div class="filters">${input.filterSummary.map((f) => `<span class="pill">${escapeHtml(f)}</span>`).join('')}</div>`
        : ''
    }

    <div class="kpi-grid">
      ${input.stats
        .map(
          (s) => `<div class="kpi">
            <div class="k-label">${escapeHtml(s.label)}</div>
            <div class="k-val">${escapeHtml(s.value)}</div>
          </div>`
        )
        .join('')}
    </div>

    ${
      months.length > 0
        ? `<h2>Monthly Pipeline Trend</h2>
        <table>
          <thead>
            <tr>
              <th>Month</th>
              <th class="num">New Leads</th>
              <th class="num">Applications Submitted</th>
              <th class="num">Conversion Rate</th>
            </tr>
          </thead>
          <tbody>
            ${months
              .map((m) => {
                const l = leadsByMonth.find((x) => x.month === m)?.leads ?? 0
                const a = appsByMonth.find((x) => x.month === m)?.applications ?? 0
                const c = convTrend.find((x) => x.month === m)?.rate ?? 0
                return `<tr><td>${escapeHtml(m)}</td><td class="num">${l}</td><td class="num">${a}</td><td class="num">${c}%</td></tr>`
              })
              .join('')}
          </tbody>
        </table>`
        : ''
    }

    <div class="two-col">
      <div>
        <h2>Destination Countries</h2>
        <table>
          <thead><tr><th>Country</th><th class="num">Students</th><th class="num">Applications</th></tr></thead>
          <tbody>
            ${
              countries.length > 0
                ? countries
                    .map((c) => `<tr><td>${escapeHtml(c.name)}</td><td class="num">${c.students}</td><td class="num">${c.applications}</td></tr>`)
                    .join('')
                : '<tr><td colspan="3">No country data</td></tr>'
            }
          </tbody>
        </table>
      </div>
      <div>
        <h2>Lead Sources</h2>
        <table>
          <thead><tr><th>Source</th><th class="num">Leads</th></tr></thead>
          <tbody>
            ${
              sources.length > 0
                ? sources
                    .map((s) => `<tr><td>${escapeHtml(s.source)}</td><td class="num">${s.count}</td></tr>`)
                    .join('')
                : '<tr><td colspan="2">No source data</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </div>
  </div>
</body>
</html>`
}

export function buildTeacherReportHtml(data: TeacherReportsResponse, teacherName?: string): string {
  const generatedAt = dayjs().format('MMM D, YYYY h:mm A')
  const stats = data.stats ?? { totalClasses: 0, totalStudents: 0, overallAttendance: 0, testsRecorded: 0 }
  const classes = data.perClassAttendance ?? []
  const tests = data.perStudentTestResults ?? []

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Class Attendance &amp; Test Report — DreamSky</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; padding: 24px; }
    .sheet { max-width: 840px; margin: 0 auto; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    .sub { font-size: 12px; color: #475569; margin-bottom: 16px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; }
    .kpi div:first-child { font-size: 11px; color: #64748b; }
    .kpi div:last-child { font-size: 20px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 18px; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px; text-align: left; }
    th { background: #f1f5f9; }
    @media print { .actions { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="actions" style="text-align:right;margin-bottom:10px;"><button onclick="window.print()">Print / Save PDF</button></div>
    <h1>DREAM SKY EDUCATION CONSULTANCY — Teacher Class Report</h1>
    <div class="sub">${teacherName ? `Instructor: ${escapeHtml(teacherName)} · ` : ''}Generated: ${escapeHtml(generatedAt)}</div>
    <div class="kpis">
      <div class="kpi"><div>Classes</div><div>${stats.totalClasses}</div></div>
      <div class="kpi"><div>Students</div><div>${stats.totalStudents}</div></div>
      <div class="kpi"><div>Attendance</div><div>${stats.overallAttendance}%</div></div>
      <div class="kpi"><div>Tests Recorded</div><div>${stats.testsRecorded}</div></div>
    </div>
    <h3>Attendance by Class</h3>
    <table>
      <thead><tr><th>Class</th><th>Overall Attendance</th></tr></thead>
      <tbody>${classes.map((c) => `<tr><td>${escapeHtml(c.className)}</td><td>${c.overallPct}%</td></tr>`).join('') || '<tr><td colspan="2">No classes</td></tr>'}</tbody>
    </table>
    <h3>Student Test Results</h3>
    <table>
      <thead><tr><th>Student</th><th>Class</th><th>Tests</th><th>Avg Score</th></tr></thead>
      <tbody>${tests.map((t) => `<tr><td>${escapeHtml(t.studentName)}</td><td>${escapeHtml(t.className)}</td><td>${t.testCount}</td><td>${t.avgScore ?? '—'}</td></tr>`).join('') || '<tr><td colspan="4">No test results</td></tr>'}</tbody>
    </table>
  </div>
</body>
</html>`
}

function openPrintWindow(html: string) {
  if (typeof window === 'undefined') return false
  const win = window.open('', '_blank', 'width=960,height=760')
  if (!win) {
    toast.error('Please allow pop-ups in your browser to print or save the PDF report.')
    return false
  }
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  setTimeout(() => {
    try {
      win.print()
    } catch {
      // User can use the on-sheet button
    }
  }, 250)
  return true
}

export function printManagementReport(input: ManagementReportPrintInput): boolean {
  return openPrintWindow(buildManagementReportHtml(input))
}

export function printTeacherReport(data: TeacherReportsResponse, teacherName?: string): boolean {
  return openPrintWindow(buildTeacherReportHtml(data, teacherName))
}
