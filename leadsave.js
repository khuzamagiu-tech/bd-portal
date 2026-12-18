// Adds a "Create Lead" button to the resume builder.
(() => {
  const val = (id) => document.getElementById(id)?.value.trim() || null;
  const button = document.createElement("button");
  button.textContent = "Create Lead (save to portal)";
  button.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:99;box-shadow:0 2px 10px #0006";
  document.body.append(button);

  // Profile list: only the profiles assigned to you.
  const picker = document.createElement("select");
  picker.setAttribute("aria-label", "Assigned profile");
  picker.style.cssText = "position:fixed;right:16px;bottom:70px;z-index:99;width:auto";
  (async () => {
    const code = await (await fetch("app.js", { cache: "no-store" })).text();
    const get = (n) => code.match(new RegExp(n + '\\s*=\\s*"([^"]+)"'))[1];
    const client = supabase.createClient(get("SUPABASE_URL"), get("SUPABASE_KEY"));
    const { data } = await client.from("candidates").select("name, details").order("name");
    if (!data?.length) return;
    picker.add(new Option("Choose a profile", ""));
    data.forEach((p) => picker.add(new Option(p.name, p.details)));
    document.body.append(picker);
  })();
  picker.addEventListener("change", () => {
    const me = document.getElementById("me");
    if (!picker.value) return;
    me.value = picker.value;
    me.dispatchEvent(new Event("input"));
  });

  button.addEventListener("click", async () => {
    const company = val("lead_co") || prompt("Company name?")?.trim(), resume = val("out");
    if (!company || !resume) return alert("Generate the resume and fill in the company name first.");
    button.disabled = true;
    try {
      // Read your Supabase details from app.js, so you only keep them in one place.
      const code = await (await fetch("app.js", { cache: "no-store" })).text();
      const get = (n) => code.match(new RegExp(n + '\\s*=\\s*"([^"]+)"'))[1];
      const client = supabase.createClient(get("SUPABASE_URL"), get("SUPABASE_KEY"));
      const { data } = await client.auth.getSession();
      if (!data.session) return alert("Log in to the portal first, then try again.");
      const last = await client.rpc("company_last_applied", { name: company });
      if (last.error) throw last.error;
      if (last.data && !confirm(`Already applied to ${company} on ${new Date(last.data).toLocaleString()}. Save again?`)) return;
      // Link the lead to the open prospect, so Prospect can show it as Applied.
      const open = (await client.from("prospect_open").select("job_id, company_name")
        .eq("user_id", data.session.user.id).maybeSingle()).data;
      const linked = open && open.company_name.trim().toLowerCase() === company.trim().toLowerCase();
      const { error } = await client.from("leads").insert({
        company_name: company, job_id: linked ? open.job_id : null, job_title: val("lead_job"),
        candidate: picker.value ? picker.selectedOptions[0].text : (typeof candName === "function" ? candName() || null : null),
        jd_text: val("jd"), resume_text: resume,
        cover_letter: val("cl"), outreach_email: val("em"),
      });
      if (error) throw error;
      // Release the open prospect, tell the Prospect tab, and close this tab.
      await client.from("prospect_open").delete().eq("user_id", data.session.user.id);
      localStorage.setItem("leadSaved", String(Date.now()));
      window.close();
      setTimeout(() => { location.href = "./"; }, 400);  // if the tab could not close
    } catch (e) {
      alert("Not saved: " + e.message);
    } finally {
      button.disabled = false;
    }
  });
})();
