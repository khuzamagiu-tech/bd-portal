// Pre Lead page. Uses db and $ from app.js.
const STATUSES = ["New", "Reviewing", "Approved", "Rejected"];

document.head.insertAdjacentHTML("beforeend", `<style>
#preLead textarea,#preLead select{width:100%;padding:.6rem;border-radius:6px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit}
#preLead form button{margin-top:1.25rem}
#preLead li{list-style:none;border-top:1px solid var(--line);padding:1rem 0;overflow-wrap:anywhere}
#preLead ul{padding:0}
#preLead a{color:var(--accent);margin-right:1rem}
#preLead li select{width:auto;display:block;margin-top:.5rem}
</style>`);

$("home").insertAdjacentHTML("beforeend", `
<section id="preLead" hidden>
  <h2>Add a job</h2>
  <form id="preForm">
    <label for="company">Company name</label><input id="company" required>
    <label for="website">Website link</label><input id="website" type="url" placeholder="https://">
    <label for="jd">Job description link</label><input id="jd" type="url" placeholder="https://" required>
    <label for="jdText">Job description text</label><textarea id="jdText" rows="6"></textarea>
    <fieldset><legend>Contacts (name, title, email)</legend><div id="contactHolder"></div></fieldset>
    <label for="jobTitle">Job title</label><input id="jobTitle" placeholder="For example: Senior Software Engineer">
    <label for="status">Status</label><select id="status"></select>
    <button id="saveBtn">Save job</button>
  </form>
  <p id="preMsg" role="status"></p>
  <h2>Saved jobs</h2>
  <ul id="preList"></ul>
</section>`);

STATUSES.forEach((s) => $("status").add(new Option(s)));
let formContacts = contactEditor([]);
$("contactHolder").append(formContacts.box);
const day = (value) => new Date(value).toLocaleString();

function link(text, url) {
  const a = document.createElement("a");
  a.textContent = text;
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

// Contact boxes: name, designation and email (up to 3 contacts).
function contactEditor(list) {
  const box = document.createElement("div"), rows = [];
  const more = document.createElement("button");
  more.type = "button";
  more.textContent = "Add another contact";
  const add = (c = {}) => {
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:.5rem;flex-wrap:wrap;margin:.25rem 0";
    const boxes = [["name", "Name"], ["title", "Title"], ["email", "Email"]].map(([key, label]) => {
      const input = document.createElement("input");
      input.placeholder = label;
      input.setAttribute("aria-label", "Contact " + label.toLowerCase());
      input.value = c[key] || "";
      input.style.cssText = "flex:1;min-width:9rem;width:auto";
      if (key === "email") input.type = "email";
      row.append(input);
      return input;
    });
    rows.push(boxes);
    box.insertBefore(row, more);
    more.hidden = rows.length >= 3;
  };
  box.append(more);
  more.addEventListener("click", () => add());
  (list && list.length ? list : [{}]).forEach(add);
  return {
    box,
    // Returns the contacts, or null if a row has no valid email.
    get() {
      const out = [];
      for (const [n, t, e] of rows) {
        const c = { name: n.value.trim(), title: t.value.trim(), email: e.value.trim().toLowerCase() };
        if (!c.name && !c.title && !c.email) continue;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return null;
        out.push(c);
      }
      return out;
    },
  };
}

async function isAdmin() {
  const { data } = await db.auth.getSession();
  if (!data.session) return false;
  const profile = await db.from("profiles").select("role").eq("id", data.session.user.id).single();
  return profile.data?.role === "admin";
}

// Delete button, shown to the admin only (the database also enforces this).
function deleteButton(table, id, name, reload) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = "Delete";
  b.addEventListener("click", async () => {
    if (!confirm(`Permanently delete ${name}?`)) return;
    const { data, error } = await db.from(table).delete().eq("id", id).select("id");
    if (error || !data.length) return alert(error?.message || "Not deleted. Only the admin can delete.");
    reload();
  });
  return b;
}

async function loadPreLeads() {
  const admin = await isAdmin();
  const { data, error } = await db.from("pre_leads")
    .select("*, profiles(email)").order("created_at", { ascending: false });
  if (error) return ($("preMsg").textContent = error.message);
  $("preList").replaceChildren(...data.map((job) => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = job.company_name;
    const info = document.createElement("div");
    info.textContent = `${job.job_title ? job.job_title + " | " : ""}Added ${day(job.created_at)} by ${job.profiles?.email ?? "unknown"}`;
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Status of " + job.company_name);
    STATUSES.forEach((s) => select.add(new Option(s)));
    select.value = job.status;
    select.addEventListener("change", async () => {
      const { error } = await db.from("pre_leads")
        .update({ status: select.value }).eq("id", job.id);
      if (error) select.value = job.status;
      else job.status = select.value;
      $("preMsg").textContent = error ? error.message : "Status updated.";
    });
    li.append(name, info, link("Job description", job.jd_link));
    if (job.website) li.append(link("Website", job.website));
    li.append(select);
    const title = document.createElement("input");
    title.placeholder = "Job title (used in emails). Click outside the box to save.";
    title.setAttribute("aria-label", "Job title of " + job.company_name);
    title.value = job.job_title ?? "";
    title.addEventListener("change", async () => {
      const { error } = await db.from("pre_leads").update({ job_title: title.value.trim() || null }).eq("id", job.id);
      $("preMsg").textContent = error ? error.message : "Job title saved.";
    });
    li.append(title);
    const text = document.createElement("textarea");
    text.rows = 3;
    text.placeholder = "Paste the job description, then click outside the box to save";
    text.setAttribute("aria-label", "Job description of " + job.company_name);
    text.value = job.jd_text ?? "";
    text.addEventListener("change", async () => {
      const { error } = await db.from("pre_leads")
        .update({ jd_text: text.value.trim() || null }).eq("id", job.id);
      $("preMsg").textContent = error ? error.message : "Description saved.";
      alert($("preMsg").textContent);
    });
    li.append(text);
    const editor = contactEditor(job.contacts);
    const saveContacts = document.createElement("button");
    saveContacts.type = "button";
    saveContacts.textContent = "Save contacts";
    saveContacts.addEventListener("click", async () => {
      const list = editor.get();
      if (!list) return alert("Each contact needs a valid email.");
      const { error } = await db.from("pre_leads").update({ contacts: list }).eq("id", job.id);
      alert(error ? error.message : "Contacts saved.");
    });
    li.append(editor.box, saveContacts);
    if (admin) li.append(deleteButton("pre_leads", job.id, job.company_name, loadPreLeads));
    return li;
  }));
  if (!data.length) $("preList").textContent = "No jobs yet. Add your first one with the form.";
}

$("preForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const contacts = formContacts.get();
  if (!contacts) return ($("preMsg").textContent = "Each contact needs a valid email in the Email box.");
  $("saveBtn").disabled = true;
  const name = $("company").value.trim();
  let { data: last, error } = await db.rpc("company_last_added", { name });
  if (!error && (!last || confirm(`${name} was already added on ${day(last)}. Save anyway?`))) {
    ({ error } = await db.from("pre_leads").insert({
      company_name: name,
      website: $("website").value.trim() || null,
      jd_link: $("jd").value.trim(),
      status: $("status").value,
      jd_text: $("jdText").value.trim() || null,
      job_title: $("jobTitle").value.trim() || null,
      contacts,
    }));
    if (!error) {
      $("preForm").reset();
      formContacts = contactEditor([]);
      $("contactHolder").replaceChildren(formContacts.box);
      $("preMsg").textContent = "Job saved.";
      await loadPreLeads();
    }
  }
  if (error) $("preMsg").textContent = error.message;
  $("saveBtn").disabled = false;
});

document.querySelectorAll("nav button").forEach((button) => {
  button.addEventListener("click", () => {
    const open = button.dataset.page === "Pre Lead";
    $("preLead").hidden = !open;
    if (open) {
      $("panel").hidden = true;
      $("preMsg").textContent = "";
      loadPreLeads();
    }
  });
});

db.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    $("preLead").hidden = true;
    $("preList").replaceChildren();
    $("preForm").reset();
  }
});
