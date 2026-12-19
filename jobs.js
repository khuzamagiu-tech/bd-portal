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
  <h2>Monthly report</h2>
  <p><input type="month" id="month"><button id="csv">Download CSV</button></p>
  <div class="scroll" id="report"></div>
  <h2>Applications in this month</h2><div class="scroll" id="apps"></div>
  <div id="detail"></div>
</section>`);

let rows = [], reportRows = [], page = 0, loadId = 0, admin = false;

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
  const view = $("profileFilter").value ? rows.filter((r) => r.candidate === $("profileFilter").value) : rows;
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
      return [new Date(r.created_at).toLocaleString(), r.company_name, r.job_title ?? "", r.candidate ?? "", who(r),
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
      .select("id, company_name, job_title, candidate, created_at, email_sent_at, lead_at, profiles(email)")
      .or(wanted).order("id", { ascending: false }).range(offset, offset + 999);
    if (id !== loadId) return;
    if (error) return ($("jobsMsg").textContent = error.message);
    all.push(...data);
    if (data.length < 1000) break;
  }
  rows = all;
  const keep = $("profileFilter").value;
  $("profileFilter").replaceChildren(new Option("All profiles", ""),
    ...[...new Set(all.map((r) => r.candidate).filter(Boolean))].sort().map((n) => new Option(n, n)));
  $("profileFilter").value = [...$("profileFilter").options].some((o) => o.value === keep) ? keep : "";
  $("jobsMsg").textContent = "";
  render();
}

let searchTimer;
async function searchJobs() {
  const term = $("jobSearch").value.trim();
  if (!term) return $("found").replaceChildren();
  const { data, error } = await db.from("leads")
    .select("id, company_name, job_title, candidate, created_at, profiles(email)")
    .ilike("company_name", "%" + term + "%").order("id", { ascending: false }).limit(50);
  if (error) return ($("jobsMsg").textContent = error.message);
  if (!data.length) return ($("found").textContent = "No saved application matches that name.");
  $("found").replaceChildren(table(["Date and time", "Company", "Job", "Profile", "BD", "Record", ...(admin ? ["Delete"] : [])],
    data.map((r) => {
      const view = document.createElement("button");
      view.textContent = "View";
      view.onclick = () => showRecord(r);
      return [new Date(r.created_at).toLocaleString(), r.company_name, r.job_title ?? "", r.candidate ?? "", who(r), view,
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
