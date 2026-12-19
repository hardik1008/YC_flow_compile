import { useEffect, useState } from "react";
import { groups, pageById, pages } from "./data";

const routeId = () =>
  window.location.pathname.split("/").filter(Boolean).at(-1) ??
  "call-analytics";

export const App = () => {
  const [activeId, setActiveId] = useState(routeId());
  const active = pageById(activeId);

  useEffect(() => {
    document.title = `${active.title} · Northstar Voice`;
  }, [active.title]);

  useEffect(() => {
    const onPop = () => setActiveId(routeId());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = (id: string) => {
    window.history.pushState({}, "", `/workspace/${id}`);
    setActiveId(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="workspace">
      <aside>
        <div className="company">
          <div className="company-mark">N</div>
          <div>
            <strong>Northstar Voice</strong>
            <span>Synthetic workspace</span>
          </div>
        </div>
        {groups.map((group) => (
          <nav key={group}>
            <span className="nav-label">{group}</span>
            {pages
              .filter((page) => page.group === group)
              .map((page) => (
                <button
                  key={page.id}
                  className={page.id === active.id ? "selected" : ""}
                  onClick={() => navigate(page.id)}
                >
                  {page.label}
                </button>
              ))}
          </nav>
        ))}
        <div className="synthetic-note">
          <span>Demo data</span>
          <p>No real customer or company information appears here.</p>
        </div>
      </aside>

      <main>
        <header className="page-header">
          <div>
            <span className="eyebrow">{active.eyebrow}</span>
            <h1>{active.title}</h1>
            <p>{active.description}</p>
          </div>
          <div className="participants">
            {(active.messages ?? []).map((message) => (
              <span
                key={message.author}
                style={{ background: message.color }}
                title={message.author}
              >
                {message.initials}
              </span>
            ))}
          </div>
        </header>

        {active.messages ? (
          <section className="conversation" aria-label={active.title}>
            <div className="date-rule">
              <span>July 2026</span>
            </div>
            {active.messages.map((message) => (
              <article className="message" key={`${active.id}-${message.author}`}>
                <div
                  className="avatar"
                  style={{ background: message.color }}
                  aria-hidden="true"
                >
                  {message.initials}
                </div>
                <div>
                  <div className="message-meta">
                    <strong>{message.author}</strong>
                    <span>{message.role}</span>
                    <time>{message.date}</time>
                  </div>
                  <p>{message.text}</p>
                </div>
              </article>
            ))}
          </section>
        ) : (
          <article className="document">
            {active.sections?.map((section, index) => (
              <section key={section.heading}>
                <span className="section-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h2>{section.heading}</h2>
                  <p>{section.body}</p>
                  {section.items ? (
                    <ul>
                      {section.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            ))}
          </article>
        )}
      </main>
    </div>
  );
};
