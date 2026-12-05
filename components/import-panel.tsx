"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, UploadCloud } from "lucide-react";
import { accepted, type Call, type ImportRow } from "@/lib/model";
import { parseImport } from "@/lib/parse-import";

export function ImportPanel({ call }: { call: Call }) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [report, setReport] = useState<ImportRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const added = report.filter(({ result }) => accepted.has(result)).length;

  function choose(selected?: File) {
    setFile(selected);
    setReport([]);
    setError("");
  }

  async function upload() {
    if (!file) return;
    setBusy(true);
    setError("");
    setReport([]);
    try {
      const rows = await parseImport(file);
      const outcomes = await call<string[]>("import", { rows: rows.map(({ data }) => data) });
      setReport(rows.map(({ line, data }, index) => ({
        line, company: data.company_name, result: outcomes[index],
      })));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="section-page">
    <div className="page-heading">
      <div><h1>Bulk import</h1><p>Register up to 500 companies and contacts from a spreadsheet.</p></div>
      <a className="button secondary" download="relay-import-template.csv"
        href="data:text/csv;charset=utf-8,Company%20name%2CWebsite%20domain%2CContact%20name%2CEmail%20address%2CPhone%20number%0A">
        <Download size={17} /> CSV template
      </a>
    </div>
    <div className="panel upload-panel">
      <div className="upload-area" data-dragging={dragging} onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!busy) choose(event.dataTransfer.files[0]);
        }}>
        <span className="empty-icon">{file ? <FileSpreadsheet size={25} /> : <UploadCloud size={25} />}</span>
        <strong>{file ? file.name : "Drop your spreadsheet here"}</strong>
        <p>CSV or Excel (.xlsx), up to 2 MB</p>
        <button className="button secondary" disabled={busy} onClick={() => picker.current?.click()}>{file ? "Change file" : "Choose file"}</button>
        <input ref={picker} type="file" accept=".csv,.xlsx" hidden aria-label="Choose spreadsheet"
          onChange={(event) => { choose(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
      </div>
      <p className="help-copy">Use the first sheet and include a Company name column. Keep international phone numbers formatted as text. Duplicate and already handled records are reported by row.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="end-row"><button className="button primary" disabled={!file || busy} onClick={upload}>
        <UploadCloud size={17} />{busy ? "Checking records…" : "Import records"}
      </button></div>
    </div>
    {report.length > 0 && <div className="panel table-panel">
      <div className="panel-heading"><div><h2>Import results</h2><p>{added} saved · {report.length - added} skipped</p></div></div>
      <div className="table-scroll"><table>
        <thead><tr><th>Row</th><th>Company</th><th>Result</th></tr></thead>
        <tbody>{report.map((row) => <tr key={row.line}>
          <td>{row.line}</td><td className="company-cell">{row.company || "—"}</td>
          <td><span className={accepted.has(row.result) ? "availability available" : "stage-badge"}>{row.result}</span></td>
        </tr>)}</tbody>
      </table></div>
    </div>}
  </section>;
}
