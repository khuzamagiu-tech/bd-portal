// Paste your two values from Supabase here.
const SUPABASE_URL = "https://supabase.com/dashboard/project/ocilhhdkgbpfpwdlhmcu/sql/975756ff-6dbc-4bf6-b101-32b77aba59a1";
const SUPABASE_KEY = "sb_publishable_d1Zp3QO6VJ2joZb2WMsrvQ_qN6sWYaa"

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);

function showLogin(message = "") {
  $("home").hidden = true;
  $("login").hidden = false;
  $("error").textContent = message;
}

async function showHome(user) {
  const { data: profile, error } = await db
    .from("profiles").select("full_name, role").eq("id", user.id).single();
  if (error) return showLogin("Could not load your profile: " + error.message);

  $("who").textContent =
    `${profile.full_name || user.email}, ${profile.role === "admin" ? "Admin" : "User"}`;
  $("panel").hidden = true;
  document.querySelectorAll("nav button").forEach((b) => b.setAttribute("aria-pressed", "false"));
  $("login").hidden = true;
  $("home").hidden = false;
}

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("loginBtn").disabled = true;
  $("error").textContent = "";
  const { data, error } = await db.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value,
  });
  $("loginBtn").disabled = false;
  if (error) return showLogin(error.message);
  $("password").value = "";
  showHome(data.user);
});

$("logout").addEventListener("click", async () => {
  await db.auth.signOut();
  showLogin();
});

document.querySelectorAll("nav button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("nav button")
      .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    $("panelTitle").textContent = button.dataset.page;
    $("panelText").textContent = "This page comes in the next step.";
    $("panel").hidden = false;
  });
});

// Stay logged in after a page refresh.
db.auth.getSession().then(({ data }) =>
  data.session ? showHome(data.session.user) : showLogin());