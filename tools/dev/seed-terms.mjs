// `node tools/dev/seed-terms.mjs`: more terms and courses for the local copy, so choosing a term
// and course (Add an exam, the pickers) can be tried with more than one of each. It only adds:
// a term or course that already exists by name is left alone. `pnpm local` must be running.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { appOrigin, credentialsFile, serverUrl } from "./env.mjs";

// The pharmacy demo account is the one with courses and questions; it is used when it exists.
const pharmacy = join(dirname(credentialsFile), "pharmacy-credentials.json");
const credentials = JSON.parse(
  readFileSync(existsSync(pharmacy) ? pharmacy : credentialsFile, "utf8"),
);
let cookie = "";
async function call(method, path, body) {
  const response = await fetch(`${serverUrl}/api${path}`, {
    method,
    headers: {
      Origin: appOrigin,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = response.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((line) => line.split(";")[0]).join("; ");
  const json = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(`${method} ${path} -> ${response.status} ${json.error?.message ?? ""}`);
  return json;
}
await call("POST", "/auth/login", credentials);

const kids = async (id) =>
  (await call("GET", `/nodes?${id ? `parentId=${id}&` : ""}limit=200`)).items;
const ensure = async (parentId, kind, name, extra = {}) =>
  (await kids(parentId)).find((n) => n.kind === kind && n.name === name) ??
  (await call("POST", "/nodes", { parentId, kind, name, ...extra })).node;

const PLAN = {
  "Spring 2027": {
    "Pharmacology III": [
      "PHAR 7440",
      ["Antiarrhythmics", "Anticoagulants", "Lipid-lowering drugs", "Diuretics"],
    ],
    "Pharmacotherapy II": ["PHAR 7410", ["Diabetes", "Thyroid disorders", "Asthma and COPD"]],
    "KU clinic": ["PHAR 7490", ["Osteoporosis", "Hepatitis C"]],
  },
  "Summer 2027": {
    "Pharmacy law": ["PHAR 7520", ["Controlled substances", "Prescription requirements"]],
  },
  "Spring 2026": {
    "Pharmacology I": [
      "PHAR 7240",
      ["Pharmacokinetics", "Receptors and dose response", "Drug metabolism"],
    ],
    "Medicinal chemistry": ["PHAR 7210", ["Functional groups", "Acid-base chemistry"]],
  },
};

const START = {
  "Spring 2027": "2027-01-19",
  "Summer 2027": "2027-06-01",
  "Spring 2026": "2026-01-20",
};

for (const [termName, courses] of Object.entries(PLAN)) {
  const term = await ensure(null, "term", termName);
  for (const [courseName, [code, lectures]] of Object.entries(courses)) {
    const course = await ensure(term.id, "course", courseName, { course: { code } });
    const section = (await kids(course.id)).find((s) => s.section === "lectures");
    let number = 0;
    for (const name of lectures) {
      number++;
      // One a week from the term's first Monday-ish, so the dates look like a real schedule.
      const date = new Date(Date.parse(START[termName]) + (number - 1) * 7 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      await ensure(section.id, "lecture", name, { lecture: { number, date } });
    }
    console.log(`${termName} / ${courseName}: ${lectures.length} lectures`);
  }
}
