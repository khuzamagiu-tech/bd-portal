// Outreach page. Uses db and $ from app.js.
(() => {
  document.head.insertAdjacentHTML("beforeend", `<style>
#home nav [data-page="Outreach"]{order:6}
#outPage{grid-column:1/-1;margin-top:1rem}
#outPage article{border:1px solid var(--line);border-radius:10px;padding:1rem;margin-top:1rem;overflow-wrap:anywhere}
#outPage textarea{width:100%;padding:.6rem;font:inherit}
#outPage button{margin:.5rem .5rem 0 0}
</style>`);
  document.querySelector("#home nav").insertAdjacentHTML("beforeend", `<button data-page="Outreach"><strong>Outreach</strong></button>`);
  $("home").insertAdjacentHTML("beforeend", `<section id="outPage" hidden><h2>Outreach</h2>
    <select id="outStatus" aria-label="Status"></select><p id="outMsg" role="status"></p><div id="outList"></div></section>`);
  ["Draft","Queued","Sending","Sent","Replied","Bounced","Finished","Stopped"].forEach((s) => $("outStatus").add(new Option(s)));
  const el = (tag, text = "") => Object.assign(document.createElement(tag), { textContent: text });

  async function load() {
    const { data, error, count } = await db.from("outreach").select("*", { count: "exact" })
      .eq("status", $("outStatus").value).order("id", { ascending: false }).limit(50);
    if (error) return ($("outMsg").textContent = error.message);
    const profiles = await db.from("candidates").select("id, name").order("name");
    if (profiles.error) return ($("outMsg").textContent = profiles.error.message);
    $("outMsg").textContent = `${count} in this list` + (count > 50 ? " (newest 50 shown)" : "");
    $("outList").replaceChildren(...data.map((row) => {
      const card = el("article"), subject = el("textarea"), body = el("textarea");
      subject.rows = 1; subject.value = row.subject;
      body.rows = 7; body.value = row.body;
      subject.readOnly = body.readOnly = row.status !== "Draft";
      const from = el("select");
      from.setAttribute("aria-label", "Send from profile");
      from.add(new Option("Send from: choose a profile", ""));
      profiles.data.forEach((p) => from.add(new Option("Send from: " + p.name, p.id)));
      from.value = row.candidate_id ?? "";
      from.disabled = row.status !== "Draft";
      card.append(el("strong", `${row.company_name}: ${row.contact_name || ""}, ${row.contact_title || ""}`),
        el("p", `${row.email} | follow-ups sent: ${row.step}`), from, subject, body);
      const action = (text, status) => {
        const b = el("button", text);
        b.onclick = async () => {
          if (status === "Queued" && body.value.includes("[Add ")) return alert("Replace the text in [brackets] first.");
          if (status === "Queued" && !from.value) return alert("Choose the profile to send from.");
          const change = row.status === "Draft" ? { status, subject: subject.value, body: body.value, candidate_id: from.value || null } : { status };
          const { error } = await db.from("outreach").update(change).eq("id", row.id).eq("status", row.status);
          if (error) return ($("outMsg").textContent = error.message);
          load();
        };
        card.append(b);
      };
      if (row.status === "Draft") action("Send", "Queued");
      if (["Draft", "Queued", "Sent"].includes(row.status)) action("Stop", "Stopped");
      return card;
    }));
  }
  $("outStatus").onchange = load;

  const buttons = document.querySelectorAll("#home nav button");
  buttons.forEach((b) => b.addEventListener("click", () => {
    const open = b.dataset.page === "Outreach";
    $("outPage").hidden = !open;
    if (!open) return;
    buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    ["panel", "preLead", "prospect", "jobsPage", "aiPage", "teamPage"].forEach((id) => $(id) && ($(id).hidden = true));
    load();
  }));
  db.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") { $("outPage").hidden = true; $("outList").replaceChildren(); }
  });
})();
