import{o as e,t}from"./dayjs.min-Bj96MwVa.js";import{R as n,c as r,l as i}from"./api-client-CuYhnEGl.js";import{n as a}from"./dist-B3Jsdn-J.js";import{t as o}from"./lock-DaYffXTl.js";import{t as s}from"./pen-BK5FR5fq.js";import{t as c}from"./plus-MDSgvGvb.js";import{t as l}from"./printer-Cyab2xUM.js";import{t as u}from"./trash-2-B2z74geg.js";import{o as d,t as f}from"./button-tpMeoN75.js";import{t as p}from"./badge-dD_Sq61u.js";import{Cn as m,Fn as h,Ln as g,Sn as _,Sr as v,Tn as y,Xn as ee,Zn as te,bn as ne,cn as b,dn as x,ln as S,mt as C,o as w,sn as re,tr as T,un as E,wn as D,xn as O,yn as k}from"./index-DFO-5MXz.js";import{t as A}from"./country-currency-D0H52RoO.js";import{t as ie}from"./page-header-a9gnFUjs.js";import{t as j}from"./empty-state-DLofKN9c.js";import{a as M,i as N,n as P,r as F,t as I}from"./quotation-builder-dialog-BDZ_stql.js";var L=r(`lock-open`,[[`rect`,{width:`18`,height:`11`,x:`3`,y:`11`,rx:`2`,ry:`2`,key:`1w4ew1`}],[`path`,{d:`M7 11V7a5 5 0 0 1 9.9-1`,key:`1mm8w8`}]]),R=e(n(),1),z=e(t(),1);function B(e){return String(e??``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`).replace(/'/g,`&#39;`)}function V(e){return`NPR ${new Intl.NumberFormat(`en-US`,{maximumFractionDigits:0}).format(Math.round(e))}`}function H(e){let t=e.items||[],n=t.length>=3,r=t.some(e=>typeof e.estNprEquivalent==`number`&&e.estNprEquivalent>0),i=e.createdBy?`${e.createdBy.firstName||``} ${e.createdBy.lastName||``}`.trim():`Counseling Team`,a=e.createdBy?.email||``,o=(0,z.default)(e.createdAt).format(`MMM D, YYYY`),s=e.validUntil?(0,z.default)(e.validUntil).format(`MMM D, YYYY`):`Subject to university revision`,c=t.map((e,t)=>{let n=C({code:e.countryCode,name:e.countryName}),r=e.durationMonths?`${e.durationMonths} mos`:``,i=[e.courseLevel?e.courseLevel.replace(/_/g,` `):``,r].filter(Boolean).join(` · `);return`
        <th>
          <div class="opt-tag">Option ${t+1}</div>
          <div class="uni-name">${B(n)} ${B(e.universityName)}</div>
          <div class="course-name">${B(e.courseName)}</div>
          <div class="course-meta">${B(e.countryName)}${i?` · ${B(i)}`:``}</div>
          <div class="curr-pill">Currency: ${B(e.currency)}</div>
        </th>
      `}).join(``),l=(e,t)=>A(e,{currency:t}),u=(e,n,r=``)=>`
    <tr class="${r}">
      <td class="row-label">${B(e)}</td>
      ${t.map(e=>`<td class="num">${n(e)}</td>`).join(``)}
    </tr>
  `,d=e.fxRates?Object.entries(e.fxRates).map(([e,t])=>`1 ${B(e)} = NPR ${B(t)}`):[],f=e.isLocked?`Locked Snapshot Quotation (locked on ${(0,z.default)(e.lockedAt||e.updatedAt).format(`MMM D, YYYY`)}). Figures represent the fee structure frozen at issuance.`:`Live-Synced Quotation. Tuition fees are linked directly to current Dream Sky course records and remain subject to official university offer letters.`;return`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Quotation ${B(e.quoteNumber)} — ${B(e.studentName)}</title>
  <style>
    @page { size: A4 ${n?`landscape`:`portrait`}; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 0; padding: 20px; background: #f8fafc; }
    .sheet { max-width: ${n?`1040px`:`760px`}; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px 28px; box-shadow: 0 4px 20px rgba(15,23,42,0.06); }
    .toolbar { max-width: ${n?`1040px`:`760px`}; margin: 0 auto 12px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { background: #1d4ed8; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .btn-secondary { background: #fff; color: #334155; border: 1px solid #cbd5e1; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 16px; gap: 16px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; border: 1px solid #e2e8f0; }
    .brand h1 { margin: 0; font-size: 18px; letter-spacing: -0.01em; color: #0f172a; }
    .brand p { margin: 2px 0 0; font-size: 11px; color: #475569; }
    .quote-meta { text-align: right; font-size: 11px; color: #475569; line-height: 1.5; }
    .quote-meta .qnum { font-size: 14px; font-weight: 700; color: #1d4ed8; font-family: monospace; }
    .student-box { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 16px; font-size: 11px; }
    .student-box span { display: block; color: #64748b; text-transform: uppercase; font-size: 9px; font-weight: 700; letter-spacing: 0.04em; }
    .student-box strong { font-size: 12px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; vertical-align: top; }
    thead th { background: #0f172a; color: #fff; text-align: left; }
    thead th:first-child { width: 190px; background: #1e293b; }
    .opt-tag { font-size: 9px; text-transform: uppercase; letter-spacing: 0.06em; color: #93c5fd; font-weight: 700; margin-bottom: 2px; }
    .uni-name { font-size: 13px; font-weight: 700; }
    .course-name { font-size: 11px; color: #e2e8f0; margin-top: 2px; }
    .course-meta { font-size: 10px; color: #cbd5e1; margin-top: 3px; }
    .curr-pill { display: inline-block; margin-top: 5px; background: rgba(255,255,255,0.14); padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; }
    .row-label { font-weight: 600; color: #334155; background: #f8fafc; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .sub-note { display: block; font-size: 10px; color: #64748b; font-weight: 400; margin-top: 1px; }
    .discount { color: #059669; font-weight: 600; }
    .subtotal td { background: #f1f5f9; font-weight: 700; }
    .grand-total td { background: #eff6ff; font-size: 13px; font-weight: 800; color: #1e3a8a; border-top: 2px solid #1d4ed8; }
    .npr-row td { background: #ecfdf5; font-size: 12px; font-weight: 700; color: #065f46; }
    .notes-box { margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: #fffbeb; border: 1px solid #fde68a; font-size: 11px; color: #78350f; }
    .footer { margin-top: 18px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; font-size: 10px; color: #64748b; gap: 16px; }
    .sig { text-align: right; }
    .sig strong { display: block; color: #0f172a; font-size: 11px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { border: none; box-shadow: none; padding: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn btn-secondary" onclick="window.close()">Close</button>
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="sheet">
    <div class="header">
      <div class="brand">
        <img src="/dreamsky-logo.jpeg" alt="DreamSky Logo" onerror="this.style.display='none'" />
        <div>
          <h1>Dream Sky Education Consultancy</h1>
          <p>Study Abroad Cost Estimate &amp; Side-by-Side Course Comparison</p>
        </div>
      </div>
      <div class="quote-meta">
        <div class="qnum">${B(e.quoteNumber)}</div>
        <div>Issued: ${B(o)}</div>
        <div>Valid Until: ${B(s)}</div>
        <div>Mode: ${e.isLocked?`Locked Snapshot`:`Live Fee Sync`}</div>
      </div>
    </div>

    <div class="student-box">
      <div><span>Prepared For</span><strong>${B(e.studentName)}</strong></div>
      <div><span>Quotation Title</span><strong>${B(e.title)}</strong></div>
      <div><span>Intended Intake</span><strong>${B(e.intake||e.student?.intendedIntake||`Upcoming`)}</strong></div>
      <div><span>Options Compared</span><strong>${t.length} Course${t.length===1?``:`s`}</strong></div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Cost Component</th>
          ${c}
        </tr>
      </thead>
      <tbody>
        ${u(`Gross Tuition Fee`,t=>`${B(l(t.effectiveTuitionFee,t.currency))}<span class="sub-note">${t.isLiveSynced?`Live course fee`:e.isLocked?`Locked snapshot`:`Custom override`}</span>`)}
        ${u(`Scholarship / Discount`,e=>e.scholarshipAmount>0?`<span class="discount">-${B(l(e.scholarshipAmount,e.currency))}</span>${e.scholarshipLabel?`<span class="sub-note">${B(e.scholarshipLabel)}</span>`:``}`:`—`)}
        ${u(`Net Tuition Fee`,e=>B(l(e.netTuition,e.currency)),`subtotal`)}
        ${u(`Estimated Living Expenses`,e=>e.livingExpenses>0?B(l(e.livingExpenses,e.currency)):`—`)}
        ${u(`Application Fee`,e=>e.applicationFee>0?B(l(e.applicationFee,e.currency)):`—`)}
        ${u(`Visa Application Fee`,e=>e.visaFee>0?B(l(e.visaFee,e.currency)):`—`)}
        ${u(`Health Insurance (OSHC / IHS)`,e=>e.insuranceFee>0?B(l(e.insuranceFee,e.currency)):`—`)}
        ${u(`Other Fees`,e=>e.otherFees>0?`${B(l(e.otherFees,e.currency))}${e.otherFeesLabel?`<span class="sub-note">${B(e.otherFeesLabel)}</span>`:``}`:`—`)}
        ${u(`Total Estimated Cost`,e=>B(l(e.totalEstimatedCost,e.currency)),`grand-total`)}
        ${r?u(`Est. NPR Equivalent`,e=>typeof e.estNprEquivalent==`number`?`${B(V(e.estNprEquivalent))}${e.fxRateToNpr&&e.currency!==`NPR`?`<span class="sub-note">@ 1 ${B(e.currency)} = NPR ${B(e.fxRateToNpr)}</span>`:``}`:`—`,`npr-row`):``}
      </tbody>
    </table>

    ${e.notes?`<div class="notes-box"><strong>Counselor Notes:</strong> ${B(e.notes)}</div>`:``}

    <div class="footer">
      <div>
        <div>${B(f)}</div>
        ${d.length>0?`<div style="margin-top:3px;">Reference FX Rates used: ${d.join(` · `)}</div>`:``}
      </div>
      <div class="sig">
        <strong>Prepared by ${B(i)}</strong>
        ${a?`<div>${B(a)}</div>`:``}
        <div>Dream Sky Education Consultancy</div>
      </div>
    </div>
  </div>
</body>
</html>`}function U(e){let t=H(e),n=window.open(``,`_blank`,`width=1120,height=820`);return n?(n.document.open(),n.document.write(t),n.document.close(),!0):!1}var W=i(),G={DRAFT:{label:`Draft`,variant:`slate`},SHARED:{label:`Shared`,variant:`info`},LOCKED:{label:`Locked`,variant:`warning`},ACCEPTED:{label:`Accepted`,variant:`success`},ARCHIVED:{label:`Archived`,variant:`slate`}};function K(){let e=h(g(e=>e.currentUser.role),`quotations.manage`),[t,n]=(0,R.useState)(``),[r,i]=(0,R.useState)(`all`),[B,V]=(0,R.useState)(!1),[H,K]=(0,R.useState)(null),[q,J]=(0,R.useState)(null),{data:ae,isLoading:oe,isError:se}=N({search:t.trim()||void 0,status:r===`all`?void 0:r}),Y=F(),X=M(),Z=P(),Q=ae?.quotations??[],$=(0,R.useMemo)(()=>({all:Q.length,live:Q.filter(e=>!e.isLocked).length,locked:Q.filter(e=>e.isLocked).length,accepted:Q.filter(e=>e.status===`ACCEPTED`).length}),[Q]),ce=t=>{if(t.isLocked||!e){U(t)||a.error(`Pop-up blocked — please allow pop-ups to print/save PDF.`);return}J(t)};return(0,W.jsxs)(`div`,{className:`space-y-5`,children:[(0,W.jsx)(ie,{title:`Course Quotations`,description:`Dynamic multi-currency cost estimates live-linked to Courses & Applications. Compare up to 4 courses side-by-side and export parent-ready PDFs.`,actions:e?(0,W.jsxs)(f,{size:`sm`,onClick:()=>{K(null),V(!0)},children:[(0,W.jsx)(c,{className:`mr-1 size-4`}),` New Quotation`]}):void 0}),(0,W.jsx)(`div`,{className:`grid grid-cols-2 gap-3.5 sm:grid-cols-4`,children:[{key:`all`,label:`Total Quotations`,value:$.all},{key:`DRAFT`,label:`Live Synced`,value:$.live},{key:`LOCKED`,label:`Locked Snapshots`,value:$.locked},{key:`ACCEPTED`,label:`Accepted`,value:$.accepted}].map(e=>(0,W.jsxs)(`button`,{type:`button`,onClick:()=>i(e.key),className:d(`rounded-xl border border-border bg-card p-4 text-left transition hover:border-primary/50 hover:shadow-md cursor-pointer`,r===e.key&&`ring-2 ring-primary border-primary bg-primary/[0.03]`),children:[(0,W.jsx)(`p`,{className:`text-xs font-medium text-muted-foreground`,children:e.label}),(0,W.jsx)(`p`,{className:`mt-1 text-2xl font-bold font-tabular`,children:e.value})]},e.key))}),(0,W.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2.5`,children:[(0,W.jsxs)(`div`,{className:`relative w-full sm:w-72`,children:[(0,W.jsx)(ee,{className:`absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground`}),(0,W.jsx)(k,{placeholder:`Search quote #, student, title...`,value:t,onChange:e=>n(e.target.value),className:`pl-8`})]}),(0,W.jsxs)(re,{value:r,onValueChange:i,children:[(0,W.jsx)(E,{className:`w-[160px]`,children:(0,W.jsx)(x,{placeholder:`Status`})}),(0,W.jsxs)(b,{children:[(0,W.jsx)(S,{value:`all`,children:`All Statuses`}),(0,W.jsx)(S,{value:`DRAFT`,children:`Draft`}),(0,W.jsx)(S,{value:`SHARED`,children:`Shared`}),(0,W.jsx)(S,{value:`LOCKED`,children:`Locked`}),(0,W.jsx)(S,{value:`ACCEPTED`,children:`Accepted`})]})]})]}),oe?(0,W.jsxs)(w,{className:`flex items-center justify-center py-14 text-sm text-muted-foreground gap-2`,children:[(0,W.jsx)(T,{className:`size-4 animate-spin`}),` Loading quotations...`]}):se?(0,W.jsx)(w,{className:`py-12 text-center text-sm text-destructive`,children:`Failed to load quotations.`}):Q.length===0?(0,W.jsx)(w,{className:`p-6`,children:(0,W.jsx)(j,{icon:v,title:`No quotations yet`,description:`Create a side-by-side multi-currency course cost comparison to share with students and parents.`,className:`py-10`})}):(0,W.jsx)(`div`,{className:`space-y-3`,children:Q.map(t=>{let n=G[t.status]??G.DRAFT;return(0,W.jsxs)(w,{className:`p-4 space-y-3 border-border/80 hover:border-primary/40 transition`,children:[(0,W.jsxs)(`div`,{className:`flex flex-col sm:flex-row sm:items-center justify-between gap-3`,children:[(0,W.jsxs)(`div`,{className:`min-w-0`,children:[(0,W.jsxs)(`div`,{className:`flex flex-wrap items-center gap-2`,children:[(0,W.jsx)(`span`,{className:`font-mono text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded`,children:t.quoteNumber}),(0,W.jsx)(`h3`,{className:`text-sm font-bold text-foreground truncate`,children:t.title}),(0,W.jsx)(p,{variant:n.variant,className:`text-[10px]`,children:n.label}),(0,W.jsxs)(p,{variant:t.isLocked?`warning`:`success`,className:`text-[10px] gap-1`,children:[t.isLocked?(0,W.jsx)(o,{className:`size-2.5`}):(0,W.jsx)(te,{className:`size-2.5`}),t.isLocked?`Locked Snapshot`:`Live Fee Sync`]})]}),(0,W.jsxs)(`p`,{className:`text-xs text-muted-foreground mt-1`,children:[`Student: `,(0,W.jsx)(`strong`,{className:`text-foreground`,children:t.studentName}),t.intake?` · Intake: ${t.intake}`:``,` · `,`Updated `,(0,z.default)(t.updatedAt).format(`MMM D, YYYY`)]})]}),(0,W.jsxs)(`div`,{className:`flex flex-wrap items-center gap-1.5 shrink-0`,children:[(0,W.jsxs)(f,{size:`sm`,variant:`outline`,className:`h-8 text-xs gap-1.5`,onClick:()=>ce(t),children:[(0,W.jsx)(l,{className:`size-3.5`}),` Print / PDF`]}),e&&!t.isLocked&&(0,W.jsxs)(f,{size:`sm`,variant:`ghost`,className:`h-8 px-2 text-xs gap-1`,onClick:()=>{K(t),V(!0)},children:[(0,W.jsx)(s,{className:`size-3.5`}),` Edit`]}),e&&(t.isLocked?(0,W.jsxs)(f,{size:`sm`,variant:`ghost`,className:`h-8 px-2 text-xs gap-1 text-amber-700 hover:bg-amber-50`,disabled:X.isPending,onClick:()=>X.mutate(t.id),title:`Unlock to edit and re-sync live course tuition fees`,children:[(0,W.jsx)(L,{className:`size-3.5`}),` Unlock`]}):(0,W.jsxs)(f,{size:`sm`,variant:`ghost`,className:`h-8 px-2 text-xs gap-1`,disabled:Y.isPending,onClick:()=>Y.mutate(t.id),title:`Lock current tuition fees as an immutable snapshot`,children:[(0,W.jsx)(o,{className:`size-3.5`}),` Lock`]})),e&&(0,W.jsx)(f,{size:`sm`,variant:`ghost`,className:`h-8 px-2 text-xs text-rose-600 hover:bg-rose-50`,disabled:Z.isPending,onClick:()=>{window.confirm(`Delete quotation ${t.quoteNumber}?`)&&Z.mutate(t.id)},children:(0,W.jsx)(u,{className:`size-3.5`})})]})]}),(0,W.jsx)(`div`,{className:`grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4`,children:t.items.map(e=>(0,W.jsxs)(`div`,{className:`rounded-lg border border-border/70 bg-muted/25 p-2.5 text-xs`,children:[(0,W.jsxs)(`p`,{className:`font-semibold text-foreground truncate`,children:[C({code:e.countryCode,name:e.countryName}),` `,e.universityName]}),(0,W.jsx)(`p`,{className:`text-[11px] text-muted-foreground truncate`,children:e.courseName}),(0,W.jsxs)(`div`,{className:`mt-1.5 flex items-baseline justify-between gap-2`,children:[(0,W.jsx)(`span`,{className:`font-bold font-tabular text-primary`,children:A(e.totalEstimatedCost,{currency:e.currency})}),e.estNprEquivalent!==null&&(0,W.jsxs)(`span`,{className:`text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 font-tabular`,children:[`≈ NPR `,new Intl.NumberFormat(`en-US`).format(e.estNprEquivalent)]})]})]},e.id))})]},t.id)})}),(0,W.jsx)(I,{open:B,onOpenChange:V,editingQuotation:H}),(0,W.jsx)(ne,{open:!!q,onOpenChange:e=>!e&&J(null),children:(0,W.jsxs)(O,{className:`max-w-md`,children:[(0,W.jsxs)(D,{children:[(0,W.jsxs)(y,{className:`flex items-center gap-2`,children:[(0,W.jsx)(o,{className:`size-4 text-primary`}),`Lock Quotation Snapshot Before Export?`]}),(0,W.jsx)(_,{children:`Lock this quotation snapshot so future course fee changes don't alter this quote? You can unlock it later at any time if you need to re-sync live fees.`})]}),(0,W.jsxs)(m,{className:`gap-2 sm:gap-2`,children:[(0,W.jsx)(f,{type:`button`,variant:`outline`,onClick:()=>{if(!q)return;let e=q;J(null),U(e)||a.error(`Pop-up blocked — please allow pop-ups to print/save PDF.`)},children:`Print Without Locking`}),(0,W.jsxs)(f,{type:`button`,disabled:Y.isPending,onClick:async()=>{if(!q)return;let e=await Y.mutateAsync(q.id);J(null),U(e)||a.error(`Pop-up blocked — please allow pop-ups to print/save PDF.`)},children:[Y.isPending&&(0,W.jsx)(T,{className:`mr-1.5 size-3.5 animate-spin`}),`Lock & Print PDF`]})]})]})})]})}export{K as default};