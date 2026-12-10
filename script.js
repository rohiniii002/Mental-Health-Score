// ===== Settings =====
const API_URL = "http://127.0.0.1:8000/predict";

// OPTIONAL: if you know the scale of your model's score (e.g. from your dataset),
// set it like { min: 1, max: 10 } to show a position bar under the score.
// Leave as null to show only the number returned by the model.
const SCORE_RANGE = null;

// ===== Element shortcuts =====
const $ = (id) => document.getElementById(id);
const form = $("form");

// ===== Toast notifications =====
function toast(msg, isError = false) {
  const t = document.createElement("div");
  t.className = "toast" + (isError ? " err" : "");
  t.textContent = msg;
  $("toasts").appendChild(t);
  setTimeout(() => t.remove(), 4500);
}

// ===== Theme toggle (only the theme choice is saved, never assessment data) =====
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("themeBtn").textContent = theme === "dark" ? "☀️" : "🌙";
}
applyTheme(localStorage.getItem("theme") || "light");
$("themeBtn").onclick = () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("theme", next);
  applyTheme(next);
};
$("menuBtn").onclick = () => $("navLinks").classList.toggle("open");
$("navLinks").onclick = () => $("navLinks").classList.remove("open");

// ===== Slider value labels =====
document.querySelectorAll("input[type=range]").forEach((r) => {
  const out = document.querySelector(`output[data-for="${r.name}"]`);
  const update = () => (out.textContent = r.value);
  r.addEventListener("input", update);
  update();
});

// ===== "Other country" text box =====
$("countrySel").onchange = (e) => {
  $("otherWrap").hidden = e.target.value !== "__other";
};

// ===== Validation (whole form, one page) =====
// Marks invalid fields and scrolls to the first one. Returns true if everything is valid.
function validateForm() {
  let first = null;
  form.querySelectorAll("input, select").forEach((el) => {
    el.classList.remove("invalid");
    if (el.offsetParent === null) return; // hidden field
    if (!el.checkValidity()) { el.classList.add("invalid"); first = first || el; }
  });
  if ($("countrySel").value === "__other" && !$("otherCountry").value.trim()) {
    $("otherCountry").classList.add("invalid"); first = first || $("otherCountry");
  }
  $("formError").textContent = first ? "Please fill in the highlighted fields with valid values." : "";
  if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
  return !first;
}

function resetForm() {
  form.reset(); $("otherWrap").hidden = true; $("formError").textContent = "";
  form.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));
  document.querySelectorAll("input[type=range]").forEach((r) => r.dispatchEvent(new Event("input")));
}
$("resetBtn").onclick = () => { resetForm(); toast("Form reset"); };

// ===== Build the JSON that matches the FastAPI StudentData model =====
// Note: Grouped_country is created by main.py itself, so it is NOT sent.
function buildPayload() {
  const f = new FormData(form);
  const country = f.get("CountrySel") === "__other" ? $("otherCountry").value.trim() : f.get("CountrySel");
  return {
    Age: parseInt(f.get("Age"), 10),
    Gender: f.get("Gender"),
    Country: country,
    Academic_Level: f.get("Academic_Level"),
    Most_Used_Platform: f.get("Most_Used_Platform"),
    Purpose_Of_Use: f.get("Purpose_Of_Use"),
    Avg_Daily_Usage_Hours: parseFloat(f.get("Avg_Daily_Usage_Hours")),
    Daily_Unlocks: parseInt(f.get("Daily_Unlocks"), 10),
    Study_Hours: parseFloat(f.get("Study_Hours")),
    Physical_Activity_Hours: parseFloat(f.get("Physical_Activity_Hours")),
    Sleep_Hours_Per_Night: parseFloat(f.get("Sleep_Hours_Per_Night")),
    Stress_Level: f.get("Stress_Level"),
  };
}

// ===== Submit: call the backend =====
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!validateForm()) return;
  const payload = buildPayload();

  $("formPanel").hidden = true;
  $("resultPanel").hidden = false;
  $("resultBody").hidden = true;
  $("loader").hidden = false;

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      // FastAPI sends validation problems as { detail: [ { loc, msg } ] }
      const err = await res.json().catch(() => ({}));
      const detail = Array.isArray(err.detail)
        ? err.detail.map((d) => `${d.loc.slice(1).join(".")}: ${d.msg}`).join("; ")
        : err.detail || `Server error (${res.status})`;
      throw new Error(detail);
    }
    const data = await res.json();
    // main.py names this field "prdicted_mental_health_score" (spelling as in the backend)
    const score = data.prdicted_mental_health_score ?? data.predicted_mental_health_score;
    if (typeof score !== "number") throw new Error("The API response did not contain a score.");
    showResult(score, payload);
    toast("Assessment complete");
  } catch (err) {
    const offline = err instanceof TypeError; // fetch fails with TypeError when the server is unreachable
    toast(offline ? "Cannot reach the API. Is FastAPI running on port 8000?" : err.message, true);
    $("resultPanel").hidden = true;
    $("formPanel").hidden = false;
    $("formError").textContent = offline
      ? "Could not connect to http://127.0.0.1:8000. Start the backend with: uvicorn main:app --reload"
      : "The API rejected the request: " + err.message;
  }
});

// ===== Show the result exactly as returned by the model =====
function showResult(score, p) {
  $("loader").hidden = true;
  $("resultBody").hidden = false;
  $("scoreValue").textContent = score;

  if (SCORE_RANGE) {
    const pct = ((score - SCORE_RANGE.min) / (SCORE_RANGE.max - SCORE_RANGE.min)) * 100;
    $("gaugeFill").style.width = Math.max(0, Math.min(100, pct)) + "%";
    $("gauge").hidden = false;
  }
  $("scoreText").textContent =
    `Based on the details you entered, the trained model predicted a mental health score of ${score}. ` +
    "This is an educational screening result, not a diagnosis. Use the wellness tips below as general guidance, " +
    "and talk to a counsellor or health professional if you are worried about how you feel.";

  // Simple bars built from the user's own inputs (real data only)
  const rows = [["Social media", p.Avg_Daily_Usage_Hours], ["Study", p.Study_Hours],
                ["Physical activity", p.Physical_Activity_Hours], ["Sleep", p.Sleep_Hours_Per_Night]];
  $("inputBars").innerHTML = rows.map(([label, h]) =>
    `<div class="bar-row"><span>${label}</span><div class="bar-track"><div style="width:${(h / 24) * 100}%"></div></div><span>${h}</span></div>`
  ).join("");
}

// ===== Retake =====
$("retakeBtn").onclick = () => {
  resetForm();
  $("gauge").hidden = true;
  $("resultPanel").hidden = true;
  $("formPanel").hidden = false;
  $("assessment").scrollIntoView();
};
