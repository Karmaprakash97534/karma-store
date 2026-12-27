import { useMemo, useState } from "react";
import "./GlobalOpportunities.css";

// Explicitly fictional development fixtures. Replace with sourced API records before production.
const DEMO_OPPORTUNITIES = [
  { id: "demo-qa-001", title: "Junior QA Analyst", company: "Demo employer — not a live vacancy", location: "India", mode: "Remote", level: "Fresher", skills: ["Manual testing", "SQL", "Test cases"], source: "Illustrative fixture", url: "", verifiedAt: "" },
  { id: "demo-java-002", title: "Java Developer Trainee", company: "Demo employer — not a live vacancy", location: "Hyderabad", mode: "Hybrid", level: "Fresher", skills: ["Java", "OOP", "REST APIs"], source: "Illustrative fixture", url: "", verifiedAt: "" },
  { id: "demo-support-003", title: "Technical Support Associate", company: "Demo employer — not a live vacancy", location: "India", mode: "On-site", level: "Entry-level", skills: ["Troubleshooting", "Communication"], source: "Illustrative fixture", url: "", verifiedAt: "" },
];

const FILTERS = {
  mode: ["All modes", "Remote", "Hybrid", "On-site"],
  level: ["All levels", "Fresher", "Entry-level", "Internship"],
};

export default function GlobalOpportunities() {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("All modes");
  const [level, setLevel] = useState("All levels");
  const [saved, setSaved] = useState([]);
  const [notice, setNotice] = useState("Prototype preview: all listings below are fictional examples, not active jobs.");

  const opportunities = useMemo(() => DEMO_OPPORTUNITIES.filter((item) => {
    const text = [item.title, item.location, item.level, ...item.skills].join(" ").toLowerCase();
    return (!query.trim() || text.includes(query.trim().toLowerCase()))
      && (mode === "All modes" || item.mode === mode)
      && (level === "All levels" || item.level === level);
  }), [query, mode, level]);

  function toggleSaved(id) {
    setSaved((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  return (
    <main className="karvio-opportunities">
      <header className="ko-topbar">
        <a className="ko-brand" href="/" aria-label="KARVIO home">KARVIO<span>.</span></a>
        <span className="ko-topbar-label">GLOBAL OPPORTUNITIES</span>
      </header>

      <section className="ko-hero">
        <p className="ko-eyebrow">CAREER TOOLS FOR YOUR NEXT STEP</p>
        <h1>Find your next <span>opportunity.</span></h1>
        <p>Explore roles, understand skill requirements and organise your job search in one place.</p>
        <div className="ko-trust-note" role="status">Listings are only marked live after a source and freshness check.</div>
      </section>

      <section className="ko-search-panel" aria-label="Search opportunities">
        <label className="ko-search-field">
          <span>Role, skill or keyword</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try Java, QA testing, SQL…" />
        </label>
        <label>
          <span>Work mode</span>
          <select value={mode} onChange={(event) => setMode(event.target.value)}>
            {FILTERS.mode.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>
          <span>Experience</span>
          <select value={level} onChange={(event) => setLevel(event.target.value)}>
            {FILTERS.level.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
      </section>

      <div className="ko-results-heading">
        <div><p className="ko-eyebrow">DISCOVER</p><h2>Opportunities for you</h2></div>
        <span>{opportunities.length} examples</span>
      </div>

      <p className="ko-demo-warning" role="note">{notice}</p>

      <section className="ko-list" aria-label="Opportunity results">
        {opportunities.length === 0 ? <div className="ko-empty">No matching examples. Try a different keyword or filter.</div> : opportunities.map((item) => (
          <article className="ko-card" key={item.id}>
            <div className="ko-card-main">
              <div className="ko-card-title"><h3>{item.title}</h3><span className="ko-demo-tag">DEMO ONLY</span></div>
              <p className="ko-company">{item.company}</p>
              <div className="ko-meta"><span>⌖ {item.location}</span><span>◷ {item.mode}</span><span>{item.level}</span></div>
              <div className="ko-skills">{item.skills.map((skill) => <span key={skill}>{skill}</span>)}</div>
              <p className="ko-source">Source: {item.source} · No application link supplied</p>
            </div>
            <button className={saved.includes(item.id) ? "ko-save is-saved" : "ko-save"} type="button" onClick={() => toggleSaved(item.id)} aria-pressed={saved.includes(item.id)}>
              {saved.includes(item.id) ? "Saved" : "Save example"}
            </button>
          </article>
        ))}
      </section>

      <section className="ko-tools">
        <div><p className="ko-eyebrow">PREPARE WITH CONFIDENCE</p><h2>Make every application stronger.</h2><p>Resume checklist, skill-gap guidance and interview practice are planned next. Suggestions will never be presented as a job guarantee.</p></div>
        <div className="ko-tool-grid"><article><span>01</span><strong>Resume builder</strong><small>Organise experience and projects.</small></article><article><span>02</span><strong>Skill-gap analyzer</strong><small>Compare your skills with a role.</small></article><article><span>03</span><strong>Application tracker</strong><small>Keep your next actions visible.</small></article></div>
      </section>
      <footer className="ko-footer">KARVIO Global Opportunities · Prototype · No live vacancies are represented here.</footer>
    </main>
  );
}
