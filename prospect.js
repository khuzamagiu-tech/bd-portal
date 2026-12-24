// Prospect page: one open job at a time. Uses db, $ and link() from other scripts.
(() => {
document.head.insertAdjacentHTML("beforeend", `<style>
#prospect li{list-style:none;border-top:1px solid var(--line);padding:1rem 0;display:flex;justify-content:space-between;gap:1rem;align-items:center}
#prospect ul{padding:0}
#jobDetail{background:var(--card);border-radius:6px;padding:1.5rem;overflow-wrap:anywhere}
#jobText{white-space:pre-wrap}
#prospect button:disabled{opacity:.45;cursor:not-allowed}
</style>`);

$("home").insertAdjacentHTML("beforeend", `
<section id="prospect" hidden>
  <h2>Prospect</h2>
  <p id="prospectMsg" role="status"></p>
  <ul id="prospectList"></ul>
  <div id="jobDetail" hidden>
    <h2 id="jobName"></h2>
    <p id="jobAdded"></p>
    <p id="jobApplied"></p>
    <p id="jobLinks"></p>
    <p id="jobText"></p>
  </div>
</section>`);

let jobsList = [], openRow = null, appliedBy = new Map(), assigned = 0;
const when = (list) => (list || []).map((a) => `Applied with ${a.name} on ${new Date(a.at).toLocaleString()}` + (a.mailed ? `. Outreach email sent ${new Date(a.mailed).toLocaleString()}` : ""));

async function myId() {
  return (await db.auth.getSession()).data.session?.user.id;
}

function showDetail(job) {
  $("jobName").textContent = job.company_name;
  $("jobAdded").textContent = job.added_by ? `Added by ${job.added_by} on ${new Date(job.added_at).toLocaleString()}` : "";
  $("jobApplied").textContent = when(appliedBy.get(job.id)).join(". ");
  $("jobLinks").replaceChildren(link("Open job description", job.jd_link));
  if (job.website) $("jobLinks").append(link("Website", job.website));
  const resume = document.createElement("button");
  resume.textContent = "Create resume";
  resume.addEventListener("click", () => {
    localStorage.setItem("portalJob", JSON.stringify({ company: job.company_name, jd: job.jd_text || "" }));
    window.open("resume.html", "job-" + job.id);  // the tab name carries the job
  });
  const close = document.createElement("button");
  close.textContent = "Close this prospect";
  close.addEventListener("click", closeJob);
  $("jobLinks").append(" ", resume, " ", close);
  $("jobText").textContent = job.jd_text || "No job description text added yet.";
  $("jobDetail").hidden = false;
}

async function openJob(job) {
  const { error } = await db.from("prospect_open").insert({ job_id: job.id, company_name: job.company_name });
  if (error && error.code !== "23505") return ($("prospectMsg").textContent = error.message);
  if (error) {
    // Already one open: fine if it is this job, otherwise ask to close it first.
    const current = await db.from("prospect_open").select("*").eq("user_id", await myId()).maybeSingle();
    openRow = current.data;
    if (openRow?.job_id !== job.id) {
      alert(`Close ${openRow?.company_name} first, then open another prospect.`);
      return render();
    }
  } else {
    openRow = { job_id: job.id, company_name: job.company_name };
  }
  render();
}

async function closeJob() {
  const { error } = await db.from("prospect_open").delete().eq("user_id", await myId());
  if (error) return ($("prospectMsg").textContent = error.message);
  openRow = null;
  render();
}

function render() {
  const mine = jobsList.find((j) => j.id === openRow?.job_id);
  if (mine) showDetail(mine); else $("jobDetail").hidden = true;
  $("prospectMsg").replaceChildren();
  if (openRow && !mine) {
    // Its 15 hours are over, but it is still open until closed.
    const close = document.createElement("button");
    close.textContent = "Close";
    close.addEventListener("click", closeJob);
    $("prospectMsg").append(`${openRow.company_name} is still open, but it has left the list. `, close);
  } else if (!jobsList.length) {
    $("prospectMsg").textContent = "No approved jobs yet.";
  } else if (openRow) {
    $("prospectMsg").textContent = `${openRow.company_name} is open. Close it to open another job.`;
  }
  $("prospectList").replaceChildren(...jobsList.map((job) => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = job.company_name;
    const apply = document.createElement("button");
    const dates = appliedBy.get(job.id) || [];
    const done = dates.length > 0 && dates.length >= Math.max(assigned, 1);
    apply.textContent = openRow?.job_id === job.id ? "Open" : done ? "Applied" : dates.length ? `Applied ${dates.length}/${Math.max(assigned, 1)}` : "Apply";
    apply.disabled = !!openRow && openRow.job_id !== job.id;
    apply.addEventListener("click", () => openJob(job));
    const info = document.createElement("div");
    info.append(name);
    if (job.added_by) {
      const by = document.createElement("div");
      by.style.cssText = "font-size:.85rem;color:var(--soft)";
      by.textContent = `Added by ${job.added_by}`;
      info.append(by);
    }
    when(dates).forEach((line) => {
      const small = document.createElement("div");
      small.style.cssText = "font-size:.85rem;color:var(--soft)";
      small.textContent = line;
      info.append(small);
    });
    li.append(info, apply);
    return li;
  }));
}

async function loadProspects() {
  try { await loadProspectsNow(); }
  catch (e) { $("prospectMsg").textContent = "Error (v2): " + e.message; console.error(e); }
}

const step = (text) => ($("prospectMsg").textContent = "Loading (v3): " + text);
const limit = (promise, name) => Promise.race([promise,
  new Promise((_, no) => setTimeout(() => no(new Error(name + " did not answer in 10 seconds")), 10000))]);

async function loadProspectsNow() {
  $("jobDetail").hidden = true;
  step("1 of 3, checking login");
  const id = await limit(myId(), "Login check");
  step("2 of 3, loading jobs");
  const jobs = await limit(db.rpc("prospect_jobs"), "Job list");
  if (jobs.error) return ($("prospectMsg").textContent = "Job list error: " + jobs.error.message);
  step("3 of 3, checking your open job");
  const open = await limit(db.from("prospect_open").select("*").eq("user_id", id).maybeSingle(), "Open job check");
  if (open.error) return ($("prospectMsg").textContent = "Open job error: " + open.error.message);
  const ids = jobs.data.map((j) => j.id);
  const [done, mine] = ids.length ? await Promise.all([
    limit(db.rpc("prospect_applied", { p_job_ids: ids }), "Applied check"),
    limit(db.from("candidate_access").select("candidate_id").eq("user_id", id), "Profile check")]) : [{ data: [] }, { data: [] }];
  if (done.error) return ($("prospectMsg").textContent = "Applied check error: " + done.error.message);
  assigned = (mine.data || []).length;
  appliedBy = new Map();
  (done.data || []).forEach((a) => {
    if (!appliedBy.has(a.job_id)) appliedBy.set(a.job_id, []);
    appliedBy.get(a.job_id).push({ name: a.candidate_name, at: a.applied_at, mailed: a.emailed_at });
  });
  jobsList = jobs.data;
  openRow = open.data;
  render();
}

document.querySelectorAll("nav button").forEach((button) => {
  button.addEventListener("click", () => {
    const open = button.dataset.page === "Prospect";
    $("prospect").hidden = !open;
    if (open) {
      $("panel").hidden = true;
      loadProspects();
    }
  });
});

// The resume tab tells this tab when a lead has been saved.
window.addEventListener("storage", (e) => {
  if (e.key === "leadSaved" && !$("prospect").hidden) loadProspects();
});

db.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    $("prospect").hidden = true;
    $("prospectList").replaceChildren();
    $("jobDetail").hidden = true;
    jobsList = [];
    openRow = null;
  }
});
})();
