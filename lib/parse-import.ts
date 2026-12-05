import type { Registration } from "./model";

const fields = ["company_name", "domain", "contact_name", "email", "phone"] as const;
const aliases: Record<string, (typeof fields)[number]> = {
  company: "company_name", company_name: "company_name",
  domain: "domain", website: "domain", website_domain: "domain",
  contact: "contact_name", contact_name: "contact_name",
  email: "email", email_address: "email", phone: "phone", phone_number: "phone",
};

export async function parseImport(file: File) {
  if (file.size === 0 || file.size > 2_000_000) throw new Error("Choose a non-empty file under 2 MB.");
  const ext = file.name.split(".").at(-1)?.toLowerCase();
  let sheet: unknown[][];
  if (ext === "csv") {
    const { parse } = await import("csv-parse/browser/esm/sync");
    sheet = parse(await file.text(), { bom: true, relax_column_count_less: true, max_record_size: 4096 });
  } else if (ext === "xlsx") {
    const { readSheet } = await import("read-excel-file/browser");
    sheet = await readSheet(file, 1);
  } else {
    throw new Error("Choose a CSV or Excel (.xlsx) file.");
  }
  const [header, ...data] = sheet;
  const columns = (header ?? []).map((cell) => aliases[String(cell ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_")]);
  if (!columns.includes("company_name")) throw new Error("Add a Company name header to the first row.");
  if (fields.some((field) => columns.filter((column) => column === field).length > 1)) {
    throw new Error("Use each column header only once.");
  }
  const rows = data.map((cells, index) => ({
    line: index + 2,
    data: Object.fromEntries(fields.map((field) => [
      field, String(cells[columns.indexOf(field)] ?? "").trim(),
    ])) as Registration,
  })).filter(({ data }) => Object.values(data).some(Boolean));
  if (rows.length === 0 || rows.length > 500) throw new Error("Add between 1 and 500 populated rows.");
  return rows;
}
