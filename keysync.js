// Saves each person's Gemini key in their portal account and puts it back after any login,
// new browser or cleared browser data. Nobody has to paste it again.
(async () => {
  if (typeof supabase === "undefined") return;
  let client;
  try {
    const code = await (await fetch("app.js", { cache: "no-store" })).text();
    const get = (n) => code.match(new RegExp(n + '\\s*=\\s*"([^"]+)"'))[1];
    client = supabase.createClient(get("SUPABASE_URL"), get("SUPABASE_KEY"));
  } catch (e) { return; }

  const NAME = "gkey";
  const read = () => { try { return localStorage.getItem(NAME) || ""; } catch (e) { return ""; } };
  const show = (value) => ["key", "aiKey"].forEach((id) => {
    const box = document.getElementById(id);
    if (box && !box.value) box.value = value;
  });

  async function sync() {
    const { data } = await client.auth.getSession();
    const user = data.session?.user;
    if (!user) return;
    const row = await client.from("api_keys").select("gemini_key").eq("user_id", user.id).maybeSingle();
    const saved = row.data?.gemini_key || "", local = read();
    if (!local && saved) {
      try { localStorage.setItem(NAME, saved); } catch (e) {}
      show(saved);
    } else if (local && local !== saved) {
      await client.from("api_keys").upsert({ user_id: user.id, gemini_key: local, updated_at: new Date().toISOString() });
    }
  }

  // Whenever the key is saved in this browser (by the builder or the assistant), copy it to the account.
  let timer;
  const original = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    original.apply(this, arguments);
    if (this === localStorage && k === NAME) { clearTimeout(timer); timer = setTimeout(sync, 1500); }
  };

  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") { try { localStorage.removeItem(NAME); } catch (e) {} }  // not left on shared computers
    else setTimeout(sync, 0);
  });
})();
