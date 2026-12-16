// Prospect page. Uses db and $ from app.js, link() from prelead.js.
document.head.insertAdjacentHTML("beforeend", `<style>
#prospect li{list-style:none;border-top:1px solid var(--line);padding:1rem 0;display:flex;justify-content:space-between;gap:1rem;align-items:center}
#prospect ul{padding:0}
#jobDetail{background:var(--card);border-radius:6px;padding:1.5rem;overflow-wrap:anywhere}
#jobText{white-space:pre-wrap}
</style>`);

$("home").insertAdjacentHTML("beforeend", `
<section id="prospect" hidden>
  <h2>Prospect</h2>
  <p id="prospectMsg" role="status"></p>
  <ul id="prospectList"></ul>
  <div id="jobDetail" hidden>
    <h2 id="jobName"></h2>
    <p id="jobLinks"></p>
    <p id="jobText"></p>
  </div>
</section>`);

function openJob(job) {
  $("jobName").textContent = job.company_name;
  $("jobLinks").replaceChildren(link("Open job description", job.jd_link));
  if (job.website) $("jobLinks").append(link("Website", job.website));
  $("jobText").textContent = job.jd_text || "No job description text added yet.";
  const resume = document.createElement("button");
  resume.textContent = "Create resume";
  resume.addEventListener("click", () => {
    localStorage.setItem("portalJob", JSON.stringify({ company: job.company_name, jd: job.jd_text || "" }));
    window.open("resume.html", "_blank");
  });
  $("jobLinks").append(" ", resume);
  $("jobDetail").hidden = false;
  $("jobDetail").scrollIntoView();
}

async function loadProspects() {
  $("jobDetail").hidden = true;
  $("prospectList").replaceChildren();
  $("prospectMsg").textContent = "Loading...";
  const { data, error } = await db.rpc("prospect_jobs");
  if (error) return ($("prospectMsg").textContent = error.message);
  $("prospectMsg").textContent = data.length ? "" : "No approved jobs yet.";
  $("prospectList").replaceChildren(...data.map((job) => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = job.company_name;
    const apply = document.createElement("button");
    apply.textContent = "Apply";
    apply.addEventListener("click", () => openJob(job));
    li.append(name, apply);
    return li;
  }));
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

db.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    $("prospect").hidden = true;
    $("prospectList").replaceChildren();
    $("jobDetail").hidden = true;
  }
});
