// Added by By Mel Ross (0.59.0). Unmess Posts built-in icons: 24 simple line icons drawn for this project (original
// work, no outside icon set; Apache-2.0 with the rest of the repository). They take the brand's accent color. Each has
// tags, so a slide's "visual" hint from Claude ("calendar", "phone screenshot", "money") can be matched to one.
(function (g) {
  const I = {
    calendar: ["calendar date schedule day week month deadline plan", '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>'],
    clock: ["clock time minutes hours fast quick timer", '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>'],
    checklist: ["checklist list steps tasks todo checks process", '<path d="M4 6.5l1.5 1.5L8.5 5M4 12.5l1.5 1.5 3-3M4 18.5l1.5 1.5 3-3M11.5 7h8.5M11.5 13h8.5M11.5 19h8.5"/>'],
    phone: ["phone mobile app screenshot instagram text message iphone", '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>'],
    laptop: ["laptop computer screen website software tool desktop", '<rect x="4.5" y="5" width="15" height="10.5" rx="1.5"/><path d="M2.5 19h19"/>'],
    chart: ["chart graph results data numbers analytics growth stats bar", '<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>'],
    trend: ["trend up growth increase more rising improve", '<path d="M3.5 16.5l5.5-5.5 4 4 7-7.5"/><path d="M15 7.5h5v5"/>'],
    money: ["money dollar price cost pay budget revenue sales coin cash", '<circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2c-.6-1-1.6-1.5-2.8-1.5-1.6 0-2.8.9-2.8 2.1 0 2.8 5.8 1.5 5.8 4.3 0 1.2-1.3 2.1-3 2.1-1.3 0-2.4-.6-3-1.6M12 6v1.7M12 16.2V18"/>'],
    idea: ["idea lightbulb tip insight think creative", '<path d="M9 17.5h6M10 20.5h4M12 3.5a5.5 5.5 0 0 0-3.2 10c.7.5 1.2 1.3 1.2 2.1v.4h4v-.4c0-.8.5-1.6 1.2-2.1a5.5 5.5 0 0 0-3.2-10z"/>'],
    target: ["target goal focus aim result outcome", '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'],
    chat: ["chat comment message reply dm conversation talk question", '<path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5v-3.5h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13h5"/>'],
    mail: ["mail email inbox newsletter send", '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6.5L20.5 7"/>'],
    people: ["people team clients customers audience community users", '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.4-3.2 2.6-5 5.5-5s5.1 1.8 5.5 5"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M15.5 14.2c2.6-.3 4.6 1.4 5 4.3"/>'],
    star: ["star favorite best review rating top", '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>'],
    heart: ["heart love care like favorite", '<path d="M12 19.5s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.4-7.5 10-7.5 10z"/>'],
    camera: ["camera photo video film reel record content", '<rect x="3" y="7" width="18" height="12.5" rx="2"/><path d="M8.5 7l1.5-2.5h4L15.5 7"/><circle cx="12" cy="13" r="3.5"/>'],
    pencil: ["pencil write edit draft script copy words", '<path d="M14.5 5.5l4 4L8 20H4v-4z"/><path d="M12.5 7.5l4 4"/>'],
    book: ["book learn guide read course lesson", '<path d="M4 5.5c2.7-1 5.3-1 8 .8 2.7-1.8 5.3-1.8 8-.8v13c-2.7-1-5.3-1-8 .8-2.7-1.8-5.3-1.8-8-.8z"/><path d="M12 6.3v13"/>'],
    search: ["search find look research google discover", '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>'],
    lock: ["lock secure private safe password privacy", '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14v2.5"/>'],
    gift: ["gift free bonus offer giveaway freebie", '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18M12 9v11M12 9c-1.5-3.5-5-4-5-1.5 0 1.5 3 1.5 5 1.5zM12 9c1.5-3.5 5-4 5-1.5 0 1.5-3 1.5-5 1.5z"/>'],
    sparkle: ["sparkle ai magic new automation shine", '<path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>'],
    folder: ["folder files documents organize system receipts", '<path d="M3.5 6.5a1 1 0 0 1 1-1h5l2 2.5h8a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/>'],
    link: ["link website url bio click", '<path d="M10 14a4 4 0 0 0 5.7.3l3-3a4 4 0 0 0-5.7-5.6l-1.3 1.3"/><path d="M14 10a4 4 0 0 0-5.7-.3l-3 3a4 4 0 0 0 5.7 5.6l1.3-1.3"/>']
  };
  const NAMES = Object.keys(I);
  function svg(name, color) {
    const d = I[name]; if (!d) return "";
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color || "currentColor"}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${name}">${d[1]}</svg>`;
  }
  const dataUri = (name, color) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg(name, color));
  // Best built-in icon for a visual hint ("phone screenshot" -> phone), or "" when nothing fits well.
  function match(hint) {
    const w = String(hint || "").toLowerCase().split(/[^a-z]+/).filter(x => x.length > 2); if (!w.length) return "";
    let best = "", score = 0;
    NAMES.forEach(n => { const tags = I[n][0].split(" "); const s = w.reduce((a, x) => a + (n === x ? 3 : tags.includes(x) ? 2 : tags.some(t => t.startsWith(x) || x.startsWith(t) && t.length > 3) ? 1 : 0), 0); if (s > score) { score = s; best = n; } });
    return score >= 2 ? best : "";
  }
  g.CI = { NAMES, svg, dataUri, match, tags: n => (I[n] || [""])[0] };
})(typeof window !== "undefined" ? window : globalThis);
