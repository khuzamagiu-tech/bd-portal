// Jobs page: KPIs, monthly report and saved applications. Uses db and $ from app.js.
document.head.insertAdjacentHTML("beforeend", `<style>
#jobsPage .scroll{overflow-x:auto}
#jobsPage table{width:100%;border-collapse:collapse;background:var(--card);margin-bottom:1.5rem}
#jobsPage th,#jobsPage td{border:1px solid var(--line);padding:.5rem;text-align:left}
#jobsPage input[type=month]{width:auto;margin-right:.5rem}
#jobsPage pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
</style>`);
$("home").insertAdjacentHTML("beforeend", `
<section id="jobsPage" hidden>
  <p id="jobsMsg" role="status"></p>
  <h2>Activity</h2><div class="scroll" id="kpi"></div>
  <p><input type="search" id="jobSearch" placeholder="Search a job by company name" aria-label="Search by company name"></p>
  <div class="scroll" id="found"></div>
  <p><label for="profileFilter">Profile </label><select id="profileFilter"><option value="">All profiles</option></select></p>
  <h2>Jobs added to Pre Lead</h2><div class="scroll" id="added"></div>
  <h2>Jobs added: pick dates</h2>
  <p><label for="addFrom">From </label><input type="date" id="addFrom"> <label for="addTo">To </label><input type="date" id="addTo">
  <select id="addBd" aria-label="BD person"><option value="">All BDs</option></select>
  <button id="addRun" type="button">Show</button> <button id="addCsv" type="button">Download CSV</button></p>
  <div class="scroll" id="addSummary"></div><div class="scroll" id="addList"></div>
  <h2>Monthly report</h2>
  <p><input type="month" id="month"><button id="csv">Download CSV</button></p>
  <div class="scroll" id="report"></div>
  <h2>Applications in this month</h2><div class="scroll" id="apps"></div>
  <div id="detail"></div>
</section>`);

let rows = [], reportRows = [], page = 0, loadId = 0, admin = false;

const profileName = (r) => r.candidates?.name ?? r.candidate ?? "";

let addedRows = [];
async function runAdded() {
  const from = $("addFrom").value, to = $("addTo").value;
  if (!from || !to || from > to) return ($("jobsMsg").textContent = "Choose a start date and an end date (start first).");
  $("jobsMsg").textContent = "";
  const start = new Date(from + "T00:00:00"), end = new Date(to + "T00:00:00");
  end.setDate(end.getDate() + 1);
  const found = [];
  for (let offset = 0; ; offset += 1000) {
    let q = db.from("pre_leads").select("id, company_name, status, created_at, owner_id, contacts, profiles(email)")
      .gte("created_at", start.toISOString()).lt("created_at", end.toISOString())
      .order("id", { ascending: false }).range(offset, offset + 999);
    if ($("addBd").value) q = q.eq("owner_id", $("addBd").value);
    const { data, error } = await q;
    if (error) return ($("jobsMsg").textContent = error.message);
    found.push(...data);
    if (data.length < 1000) break;
  }
  addedRows = found;
  const byBd = new Map();
  found.forEach((r) => {
    const o = byBd.get(who(r)) || { total: 0, approved: 0, withContacts: 0 };
    o.total++;
    if (r.status === "Approved") o.approved++;
    if ((r.contacts || []).length) o.withContacts++;
    byBd.set(who(r), o);
  });
  const rowsOut = [...byBd].sort((a, b) => b[1].total - a[1].total).map(([bd, o]) => [bd, o.total, o.approved, o.withContacts]);
  rowsOut.push(["All BDs", found.length, found.filter((r) => r.status === "Approved").length, found.filter((r) => (r.contacts || []).length).length]);
  $("addSummary").replaceChildren(table(["BD person", "Jobs added", "Approved", "With contacts"], rowsOut));
  $("addList").replaceChildren(found.length
    ? table(["Date and time", "Company", "BD", "Status", "Contacts"],
        found.slice(0, 300).map((r) => [new Date(r.created_at).toLocaleString(), r.company_name, who(r), r.status, (r.contacts || []).length]))
    : document.createTextNode("No jobs were added in these dates."));
  if (found.length > 300) $("jobsMsg").textContent = `Showing the newest 300 of ${found.length}. The CSV has all of them.`;
}
const today = new Date().toLocaleDateString("en-CA");
$("addTo").value = today;
$("addFrom").value = today.slice(0, 8) + "01";
$("addRun").onclick = runAdded;
$("addCsv").onclick = () => {
  if (!addedRows.length) return ($("jobsMsg").textContent = "Click Show first.");
  const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const text = [["Date and time", "Company", "BD", "Status", "Contacts"],
    ...addedRows.map((r) => [new Date(r.created_at).toLocaleString(), r.company_name, who(r), r.status, (r.contacts || []).length])]
    .map((r) => r.map(cell).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = `jobs-added-${$("addFrom").value}-to-${$("addTo").value}.csv`;
  a.click();
};

async function loadAdded() {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth(), d = n.getDate();
  const starts = [new Date(y, m, d), new Date(y, m, d - ((n.getDay() + 6) % 7)), new Date(y, m, 1)];
  const since = new Date(Math.min(...starts)).toISOString();
  const jobs = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from("pre_leads").select("owner_id, created_at")
      .gte("created_at", since).order("id").range(offset, offset + 999);
    if (error) return ($("jobsMsg").textContent = error.message);
    jobs.push(...data);
    if (data.length < 1000) break;
  }
  // The admin gets every account; a user gets only their own.
  const people = await db.from("profiles").select("id, email").order("email");
  if (people.error) return ($("jobsMsg").textContent = people.error.message);
  if ($("addBd").options.length < 2) people.data.forEach((p) => $("addBd").add(new Option(p.email, p.id)));
  $("added").replaceChildren(table(["BD person", "Today", "This week", "This month"],
    people.data.map((p) => [p.email, ...starts.map((from) =>
      jobs.filter((j) => j.owner_id === p.id && new Date(j.created_at) >= from).length)])));
}
const who = (r) => r.profiles?.email ?? "unknown";
const count = (list, field, from, to) =>
  list.filter((r) => r[field] && new Date(r[field]) >= from && new Date(r[field]) < to).length;

function table(head, body) {
  const t = document.createElement("table");
  [head, ...body].forEach((cells, i) => {
    const tr = t.insertRow();
    cells.forEach((value) => {
      const cell = document.createElement(i ? "td" : "th");
      cell.append(value);
      tr.append(cell);
    });
  });
  return t;
}

function render() {
  const pick = $("profileFilter").value;
  const view = pick ? rows.filter((r) => (pick === "none" ? !r.candidate_id : String(r.candidate_id) === pick)) : rows;
  const n = new Date(), y = n.getFullYear(), m = n.getMonth(), d = n.getDate();
  const monday = d - ((n.getDay() + 6) % 7), tomorrow = new Date(y, m, d + 1);
  const periods = [["Today", new Date(y, m, d)], ["This week", new Date(y, m, monday)], ["This month", new Date(y, m, 1)]];
  $("kpi").replaceChildren(table(["Period", "Applies", "Outreach emails", "Leads"],
    periods.map(([name, from]) => [name, ...["created_at", "email_sent_at", "lead_at"]
      .map((f) => count(view, f, from, tomorrow))])));

  const [yy, mm] = $("month").value.split("-").map(Number);
  const from = new Date(yy, mm - 1, 1), to = new Date(yy, mm, 1);
  reportRows = [...new Set(view.map(who))].map((person) => {
    const mine = view.filter((r) => who(r) === person);
    const [a, e, l] = ["created_at", "email_sent_at", "lead_at"].map((f) => count(mine, f, from, to));
    return [person, a, e, l, a ? Math.round((l / a) * 100) + "%" : "-"];
  });
  reportRows = reportRows.filter((r) => r[1] || r[2] || r[3]);
  $("report").replaceChildren(table(["BD person", "Applies", "Outreach emails", "Leads", "Leads per apply"], reportRows));

  const inMonth = view.filter((r) => count([r], "created_at", from, to));
  const pages = Math.max(1, Math.ceil(inMonth.length / 50));
  page = Math.min(page, pages - 1);
  const move = (text, step) => {
    const b = document.createElement("button");
    b.textContent = text;
    b.disabled = page + step < 0 || page + step >= pages;
    b.onclick = () => { page += step; render(); };
    return b;
  };
  const pager = document.createElement("p");
  pager.append(move("Previous", -1), ` Page ${page + 1} of ${pages} (${inMonth.length} applications) `, move("Next", 1));
  $("apps").replaceChildren(pager, table(["Date and time", "Company", "Job", "Profile", "BD", "Email sent", "Lead", "Record", ...(admin ? ["Delete"] : [])],
    inMonth.slice(page * 50, page * 50 + 50).map((r) => {
      const view = document.createElement("button");
      view.textContent = "View";
      view.onclick = () => showRecord(r);
      return [new Date(r.created_at).toLocaleString(), r.company_name, r.job_title ?? "", profileName(r), who(r),
        tick(r, "email_sent_at"), tick(r, "lead_at"), view,
        ...(admin ? [deleteButton("leads", r.id, r.company_name + " application", loadJobs)] : [])];
    })));
}

function tick(row, field) {
  const box = document.createElement("input");
  box.type = "checkbox";
  box.style.width = "auto";
  box.checked = !!row[field];
  box.setAttribute("aria-label", `${field === "lead_at" ? "Lead" : "Email sent"} for ${row.company_name}`);
  box.onchange = async () => {
    const value = box.checked ? new Date().toISOString() : null;
    const { error } = await db.from("leads").update({ [field]: value }).eq("id", row.id);
    if (error) $("jobsMsg").textContent = error.message;
    else row[field] = value;
    render();
  };
  return box;
}

async function showRecord(row) {
  const { data, error } = await db.from("leads")
    .select("jd_text, resume_text, cover_letter, outreach_email").eq("id", row.id).single();
  if (error) return ($("jobsMsg").textContent = error.message);
  const title = document.createElement("h2");
  title.textContent = row.company_name;
  $("detail").replaceChildren(title, ...[["Job description", data.jd_text], ["Resume", data.resume_text],
    ["Cover letter", data.cover_letter], ["Outreach email", data.outreach_email]].map(([label, text]) => {
    const box = document.createElement("details"), head = document.createElement("summary"),
      body = document.createElement("pre");
    head.textContent = label;
    body.textContent = text || "Not saved.";
    box.append(head, body);
    return box;
  }));
  $("detail").scrollIntoView();
}

async function loadJobs() {
  const id = ++loadId;
  admin = await isAdmin();
  loadAdded();
  const [yy, mm] = $("month").value.split("-").map(Number);
  const start = new Date(yy, mm - 1, 1).toISOString(), end = new Date(yy, mm, 1).toISOString();
  const n = new Date();
  // Earliest date needed for Today, This week and This month.
  const recent = new Date(Math.min(new Date(n.getFullYear(), n.getMonth(), 1),
    new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7)))).toISOString();
  const wanted = ["created_at", "email_sent_at", "lead_at"]
    .map((f) => `and(${f}.gte.${start},${f}.lt.${end}),${f}.gte.${recent}`).join(",");
  $("jobsMsg").textContent = "Loading...";
  $("detail").replaceChildren();
  const all = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from("leads")
      .select("id, company_name, job_title, candidate, candidate_id, candidates(name), created_at, email_sent_at, lead_at, profiles(email)")
      .or(wanted).order("id", { ascending: false }).range(offset, offset + 999);
    if (id !== loadId) return;
    if (error) return ($("jobsMsg").textContent = error.message);
    all.push(...data);
    if (data.length < 1000) break;
  }
  rows = all;
  const keep = $("profileFilter").value;
  const real = new Map(all.filter((r) => r.candidate_id).map((r) => [String(r.candidate_id), profileName(r)]));
  $("profileFilter").replaceChildren(new Option("All profiles", ""),
    ...[...real].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => new Option(name, id)),
    ...(all.some((r) => !r.candidate_id) ? [new Option("No profile saved", "none")] : []));
  $("profileFilter").value = [...$("profileFilter").options].some((o) => o.value === keep) ? keep : "";
  $("jobsMsg").textContent = "";
  render();
}

let searchTimer;
async function searchJobs() {
  const term = $("jobSearch").value.trim();
  if (!term) return $("found").replaceChildren();
  const { data, error } = await db.from("leads")
    .select("id, company_name, job_title, candidate, candidate_id, candidates(name), created_at, profiles(email)")
    .ilike("company_name", "%" + term + "%").order("id", { ascending: false }).limit(50);
  if (error) return ($("jobsMsg").textContent = error.message);
  if (!data.length) return ($("found").textContent = "No saved application matches that name.");
  $("found").replaceChildren(table(["Date and time", "Company", "Job", "Profile", "BD", "Record", ...(admin ? ["Delete"] : [])],
    data.map((r) => {
      const view = document.createElement("button");
      view.textContent = "View";
      view.onclick = () => showRecord(r);
      return [new Date(r.created_at).toLocaleString(), r.company_name, r.job_title ?? "", profileName(r), who(r), view,
        ...(admin ? [deleteButton("leads", r.id, r.company_name + " application", () => { searchJobs(); loadJobs(); })] : [])];
    })));
}
$("profileFilter").onchange = () => { page = 0; render(); };
$("jobSearch").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(searchJobs, 300); };

const now = new Date();
$("month").value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
$("month").onchange = () => { if ($("month").value) { page = 0; loadJobs(); } };
$("csv").onclick = () => {
  const text = [["BD person", "Applies", "Outreach emails", "Leads", "Leads per apply"], ...reportRows]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = `bd-report-${$("month").value}.csv`;
  a.click();
};
document.querySelectorAll("nav button").forEach((button) => {
  button.addEventListener("click", () => {
    const open = button.dataset.page === "Jobs";
    $("jobsPage").hidden = !open;
    if (open) { $("panel").hidden = true; loadJobs(); }
  });
});
db.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    $("jobsPage").hidden = true;
    rows = [];
    $("jobSearch").value = "";
    ["kpi", "added", "report", "apps", "detail", "found"].forEach((id) => $(id).replaceChildren());
  }
});
