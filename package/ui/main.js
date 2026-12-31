// The File browser: a folder tree on the left, a preview of the chosen file on the right.
// It only reads. The client binds what mount() gets to the project and addon that opened this panel.
function mount(root, { runAction, renderMarkdown, partUrl, reveal, edit, picture, browse, download }) {
  const icon = (shape) =>
    `<svg width=18 height=18 viewBox="0 0 18 18" fill=none stroke=currentColor stroke-width=1.6>${shape}</svg>`;
  const toggle = `<button class=toggle>${icon('<rect x=1.8 y=2.8 width=14.4 height=12.4 rx=2.5 /><path d="M6.6 2.8v12.4" />')}</button>`;
  root.innerHTML = `<style>
    .files { display: grid; grid-template-columns: minmax(200px, 32%) minmax(0, 1fr); height: 100vh; }
    .files button { margin: 0; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: left; }
    .side { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line); }
    .bar { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 10px; border-bottom: 1px solid var(--line); }
    .title { flex: 1; font-weight: 600; }
    .files .refresh { padding: 3px 8px; border: 1px solid var(--edge); border-radius: var(--r-small); }
    .tree, .tree ul { margin: 0; padding: 0; list-style: none; }
    /* Below a long tree too, some empty space stays for the menu of the whole project. */
    .files .tree { flex: 1; padding: 4px 4px 32px 0; overflow: auto; }
    .search { position: relative; margin: 8px 8px 0; }
    .search input { box-sizing: border-box; width: 100%; height: 30px; padding: 0 30px 0 10px; border: 1px solid var(--edge); border-radius: var(--r-control); background: var(--field); color: var(--text); font: inherit; }
    .search .clear { position: absolute; top: 0; right: 0; display: grid; place-items: center; width: 30px; height: 30px; color: var(--muted); border-radius: var(--r-control); }
    .search .clear:hover { background: var(--hover); } .search .clear[hidden] { display: none; }
    @media (pointer: coarse) { .search input { height: 44px; padding-right: 44px; } .search .clear { width: 44px; height: 44px; } }
    .found { flex: 1; min-height: 0; overflow: auto; padding: 4px 8px 16px; }
    .notice div { padding: 4px 8px; color: var(--muted); } .notice.failed div { color: var(--state-blocked); }
    .hit { margin-top: 10px; }
    .hit .file, .hit .line, .hit .more { display: flex; gap: 6px; width: 100%; min-width: 0; padding: 3px 8px; border-radius: var(--r-small); text-align: left; }
    .hit .file:hover, .hit .line:hover, .hit .more:hover { background: var(--hover); }
    .hit .name { flex: none; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
    .hit .folder { align-self: center; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
    .hit .line { font: var(--size-small)/1.5 var(--mono); }
    .hit .number { flex: none; width: 3em; text-align: right; color: var(--muted); }
    .hit .text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: pre; }
    .hit .line.chosen { background: var(--tab); }
    .hit .more { color: var(--muted); }
    .hit mark { background: var(--tab); color: inherit; font-weight: 650; }
    .code .line-mark { position: absolute; left: 0; right: 0; background: var(--tab); pointer-events: none; }
    .markdown .block-mark { background: var(--tab); border-radius: var(--r-small); }
    .files li button { display: flex; gap: 4px; width: 100%; padding: 3px 8px; border-radius: var(--r-small); }
    li button:hover { background: var(--hover); } li button[aria-current=true] { background: var(--tab); }
    li button.menu-for { outline: 2px solid var(--edge); outline-offset: -2px; }
    .twisty { flex: none; width: 12px; text-align: center; opacity: .6; }
    .counting { flex: none; margin-left: auto; }
    [aria-expanded=true] > .twisty { transform: rotate(90deg); }
    .name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    small, .note { color: var(--muted); } .note { padding: 8px; }
    .preview { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
    .preview h2 { margin: 0; font-size: inherit; }
    .code { position: relative; flex: 1; display: grid; grid-template-columns: auto 1fr; align-content: start; overflow: auto; font: var(--size-small)/1.5 var(--mono); }
    .code pre { margin: 0; padding: 8px 12px; font: inherit; }
    .gutter { position: sticky; left: 0; background: var(--sheet); color: var(--muted); text-align: right; user-select: none; }
    .markdown { flex: 1; overflow: auto; padding: 8px 24px 24px; font-size: 14px; line-height: 1.55; overflow-wrap: anywhere; }
    .markdown > * { max-width: 760px; }
    .markdown h1, .markdown h2 { padding-bottom: 4px; border-bottom: 1px solid var(--line); }
    .markdown code { padding: 1px 4px; border-radius: 4px; background: var(--field); font: var(--size-small) var(--mono); }
    .markdown pre { padding: 10px 12px; border-radius: var(--r-small); background: var(--field); overflow: auto; }
    .markdown pre code { padding: 0; background: none; }
    .markdown blockquote { margin: 0 0 1em; padding: 0 12px; border-left: 3px solid var(--line); color: var(--muted); }
    .markdown li > p, .markdown .task p { margin: 0; }
    .markdown .task { display: flex; align-items: baseline; gap: 8px; margin-left: -20px; }
    .markdown .table { overflow-x: auto; }
    .markdown table { border-collapse: collapse; }
    .markdown th, .markdown td { padding: 4px 10px; border: 1px solid var(--line); }
    .markdown hr { border: 0; border-top: 1px solid var(--line); }
    .markdown .link { text-decoration: underline var(--edge); text-underline-offset: 3px; cursor: pointer; }
    .markdown .link:focus-visible { outline: 2px solid var(--here); }
    .markdown .link.web::after { content: "↗"; display: inline-block; margin-left: 2px; color: var(--muted); }
    .markdown .image { color: var(--muted); }
    .picture { flex: 1; display: flex; min-height: 0; padding: 16px; overflow: auto; }
    .picture img, .picture video { max-width: 100%; max-height: 100%; margin: auto; object-fit: contain; }
    .markdown img { max-width: 100%; max-height: 60vh; border-radius: var(--r-small); }
    img[role=button] { cursor: zoom-in; } img[role=button]:focus-visible { outline: 2px solid var(--here); outline-offset: 2px; }
    .picture video { border-radius: var(--r-small); }
    .picture audio { width: min(100%, 480px); margin: auto; }
    .pdf { flex: 1; display: flex; min-height: 0; }
    .pdf iframe { flex: 1; min-width: 0; border: 0; }
    .view { flex: none; display: flex; border: 1px solid var(--edge); border-radius: var(--r-small); overflow: hidden; }
    .view[hidden] { display: none; }
    .view button { height: 30px; padding: 0 10px; color: var(--muted); }
    .view button[aria-pressed=true] { background: var(--tab); color: var(--text); }
    @media (pointer: coarse) { .view button { height: 44px; } }
    .html { flex: 1; display: flex; flex-direction: column; min-height: 0; }
    .html > .note { flex: none; }
    .html iframe { flex: 1; min-height: 0; width: 100%; border: 0; background: #fff; }
    .picture, .pdf { position: relative; } .picture > .note, .pdf > .note { position: absolute; inset: 0 auto auto 0; }
    .pop { position: fixed; min-width: 180px; padding: 6px; border: 1px solid var(--edge); border-radius: var(--r-tile); background: var(--field); color: var(--text); }
    .files .pop button { display: flex; align-items: center; width: 100%; min-height: 32px; padding: 5px 10px; border-radius: var(--r-control); }
    .files .pop button:hover { background: var(--hover); }
    .files .toggle, .files .way { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--r-control); color: var(--muted); }
    .files .toggle:hover, .files .way:hover:enabled { background: var(--hover); }
    .files .toggle { margin-left: -6px; } .side .toggle { color: var(--here); }
    .way:disabled { opacity: .4; } .way[hidden] { display: none; }
    .lost { padding: 4px 10px; color: var(--state-blocked); font-size: 12px; overflow-wrap: anywhere; }
    .label { flex: 1; display: flex; align-items: center; gap: 8px; min-width: 0; }
    .files.hide-tree { grid-template-columns: minmax(0, 1fr); } .hide-tree .side, .files:not(.hide-tree) .preview .toggle { display: none; }
    /* A phone: one pane at a time, its bar at the bottom for the thumb. */
    @media (max-width: 600px) {
      .files { grid-template-columns: minmax(0, 1fr); } .side { border-right: 0; } .files:not(.hide-tree) .preview { display: none; }
      .bar { order: 1; min-height: 48px; border-top: 1px solid var(--line); border-bottom: 0; }
      .files .toggle, .files .way { width: 44px; height: 44px; } .files .toggle { margin-left: -10px; }
      .files li button { min-height: 40px; align-items: center; }
      .label { flex-direction: column; align-items: stretch; gap: 0; } .label .name { flex: none; }
    }
  </style>
  <div class=files>
    <div class=side>
      <div class=bar>${toggle}<span class=title>Project</span><button class=refresh>Refresh</button></div>
      <div class=search role=search>
        <input type=text placeholder="Search files" aria-label="Search files">
        <button type=button class=clear aria-label="Clear the search" hidden>${icon('<path d="M5 5l8 8M13 5l-8 8" />')}</button>
      </div>
      <ul class=tree></ul>
      <div class=found hidden><div class=notice role=status></div><div class=results></div></div>
    </div>
    <section class=preview><div class=bar>
      ${toggle}
      <button class="way back" aria-label=Back hidden>${icon('<path d="M11 4 6 9l5 5" />')}</button>
      <button class="way forward" aria-label=Forward hidden>${icon('<path d="m7 4 5 5-5 5" />')}</button>
      <div class=label></div>
      <div class=view hidden><button data-view=preview aria-pressed=true>Preview</button><button data-view=source aria-pressed=false>Source</button></div>
    </div><div class=note>Choose a file to preview it.</div></section>
    <div class=pop hidden></div>
  </div>`;
  const modes = root.querySelector(".view");
  const [files, tree, refresh, preview, fileBar, back, forward, label, menu] =
    [".files", ".tree", ".refresh", ".preview", ".preview .bar", ".back", ".forward", ".label", ".pop"].map((s) => root.querySelector(s));

  // Beside the file, the button hides the tree. On a phone one pane shows at a time: the tree until a file
  // is chosen, and the button switches.
  const narrow = matchMedia("(max-width: 600px)");
  const showTree = (shown) => {
    files.classList.toggle("hide-tree", !shown);
    for (const button of root.querySelectorAll(".toggle")) {
      button.title = button.ariaLabel = shown ? "Hide the folders" : "Show the folders";
    }
  };
  for (const button of root.querySelectorAll(".toggle")) button.onclick = () => showTree(files.classList.contains("hide-tree"));
  showTree(true);

  // An answer is a line of JSON, and the text of a file may follow.
  const open = (path) =>
    runAction("open", path).then((out) => {
      const end = out.indexOf("\n");
      const head = JSON.parse(end < 0 ? out : out.slice(0, end));
      if (head.kind === "error") throw new Error(head.message);
      if (end >= 0) head.content = out.slice(end + 1);
      return head;
    });
  // The web view shows these by itself. An SVG in an img element runs no script.
  const TYPES = { __proto__: null, // A file can have the name "constructor".
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
    avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon", heic: "image/heic", heif: "image/heif", tif: "image/tiff",
    tiff: "image/tiff", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", ogv: "video/ogg",
    pdf: "application/pdf", mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
    flac: "audio/flac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", weba: "audio/webm", aif: "audio/aiff",
    aiff: "audio/aiff", caf: "audio/x-caf",
  };
  const typeOf = (path) => TYPES[path.slice(path.lastIndexOf(".") + 1).toLowerCase()];
  const nameOf = (path) => path.slice(path.lastIndexOf("/") + 1);
  // The client reads a video or a sound part by part, but gives an img or a PDF frame the whole file,
  // and it holds at most 64 MiB of it.
  const WHOLE = 64 * 2 ** 20;

  const element = (tag, text, className) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (className) e.className = className;
    return e;
  };
  const size = (n) =>
    n < 1024 ? `${n} B` : n < 2 ** 20 ? `${(n / 1024).toFixed(1)} KB` : n < 2 ** 30 ? `${(n / 2 ** 20).toFixed(1)} MB` : `${(n / 2 ** 30).toFixed(1)} GB`;
  const note = (text, depth) => {
    const item = element("li", text, "note");
    item.style.paddingLeft = `${24 + depth * 16}px`;
    return item;
  };

  // The folders that the user opened, so that Refresh opens them again.
  const expanded = new Set();
  let chosen = null;
  let shownFile = 0;
  let current = null, htmlSource = false;

  const load = (ul, path, depth) => (ul.loaded = fill(ul, path, depth));
  // Only the answer to the latest call for a list shows.
  async function fill(ul, path, depth) {
    const mine = (ul.loads = (ul.loads ?? 0) + 1);
    ul.replaceChildren(note("Loading…", depth));
    let answer;
    try {
      answer = await open(path);
    } catch (error) {
      if (mine === ul.loads) ul.replaceChildren(note(error.message, depth));
      return;
    }
    if (mine !== ul.loads) return;
    const items = answer.entries.map((entry) => row(entry, path ? `${path}/${entry.name}` : entry.name, depth));
    if (!items.length) items.push(note("Empty folder", depth));
    if (answer.more) items.push(note(`and ${answer.more} more, too many to list`, depth));
    ul.replaceChildren(...items);
  }

  function row(entry, path, depth) {
    const folder = entry.kind === "folder";
    const button = element("button");
    button.style.paddingLeft = `${8 + depth * 16}px`;
    button.dataset.path = path;
    button.append(element("span", folder ? "›" : "", "twisty"), element("span", entry.name, "name"));
    const detail = entry.kind === "file" ? size(entry.size) : folder ? "" : entry.kind;
    if (detail) button.append(element("small", detail));
    const item = element("li");
    item.append(button);
    if (!folder) {
      button.setAttribute("aria-current", String(path === chosen));
      button.onclick = () => visit(path);
      return item;
    }
    const children = element("ul");
    item.append(children);
    const show = (open) => {
      button.setAttribute("aria-expanded", String(open));
      children.hidden = !open;
      if (open && !children.hasChildNodes()) load(children, path, depth + 1);
    };
    button.onclick = () => {
      const open = !expanded.has(path);
      if (open) expanded.add(path);
      else expanded.delete(path);
      show(open);
    };
    show(expanded.has(path));
    return item;
  }

  // Opens the folders above `path` in the tree and gives the path as the tree writes it: a link can
  // differ in case, or in the form of an umlaut.
  async function unfold(path) {
    const plain = (name) => name.normalize().toLowerCase();
    let ul = tree, button;
    for (const name of path.split("/")) {
      if (button?.ariaExpanded === "false") button.click();
      await ul.loaded;
      const rows = [...ul.children].map((item) => item.querySelector("button")).filter(Boolean);
      button = rows.find((row) => nameOf(row.dataset.path) === name)
        ?? rows.find((row) => plain(nameOf(row.dataset.path)) === plain(name));
      // A folder with too many files does not list them all.
      if (!button) return path;
      ul = button.nextElementSibling;
    }
    button.scrollIntoView({ block: "nearest" });
    return button.dataset.path;
  }

  // The files before and after this one, each with the place in its text.
  const past = [], next = [];
  const top = () => preview.lastElementChild.scrollTop;
  function drawWay() {
    for (const [button, files, name] of [[back, past, "Back"], [forward, next, "Forward"]]) {
      if (past.length) button.hidden = back.hidden = forward.hidden = false;
      button.disabled = !files.length;
      button.title = files.length ? `${name}: ${files.at(-1).path}` : name;
    }
  }
  function leave() {
    if (chosen === null) return;
    past.push({ path: chosen, top: top() });
    next.length = 0;
    drawWay();
  }
  function visit(path, place) {
    if (path !== chosen) leave();
    return showFile(path, place);
  }
  function step(from, to) {
    if (!from.length) return;
    to.push({ path: chosen, top: top() });
    const { path, top: place } = from.pop();
    drawWay();
    unfold(path);
    showFile(path, { top: place });
  }
  back.onclick = () => step(past, next);
  forward.onclick = () => step(next, past);
  addEventListener("keydown", (event) => {
    if (event.shiftKey) return;
    const command = (event.metaKey || event.ctrlKey) && !event.altKey;
    const alt = event.altKey && !event.metaKey && !event.ctrlKey;
    if (command && event.code === "BracketLeft" || alt && event.key === "ArrowLeft") step(past, next);
    else if (command && event.code === "BracketRight" || alt && event.key === "ArrowRight") step(next, past);
    else return;
    event.preventDefault();
  });

  function say(text) {
    root.querySelector(".lost")?.remove();
    if (!text) return;
    const line = element("div", text, "lost");
    line.setAttribute("role", "status");
    if (narrow.matches) showTree(false);
    fileBar.after(line);
  }

  // Keeps a place in the text while the pictures above it arrive, until the user moves.
  function hold(body, go) {
    go();
    const arrived = new MutationObserver(go);
    arrived.observe(body, { childList: true, subtree: true });
    for (const move of ["wheel", "pointerdown", "touchstart", "keydown"]) {
      body.addEventListener(move, () => arrived.disconnect(), { once: true, passive: true });
    }
  }
  function goToPart(body, path, part) {
    const heading = renderMarkdown.heading(body, part);
    if (!heading) return say(`No heading "${part}" in ${path}`);
    renderMarkdown.mark(heading);
    hold(body, () => heading.scrollIntoView());
  }

  const find = (name) => runAction("find", name).then((out) => JSON.parse(out).path);

  // The window asks, names the computer, and saves the files: the panel names what to save and gives no place.
  async function downloadPath(path) {
    say();
    const name = nameOf(path);
    let files;
    try {
      const file = await open(path);
      if (file.kind === "file") {
        files = [{ input: { path }, path: name, size: file.size }];
      } else if (file.kind === "folder") {
        const row = [...tree.querySelectorAll("button[data-path]")].find((button) => button.dataset.path === path);
        const counting = element("small", "Counting…", "counting");
        row?.append(counting);
        let listed;
        try {
          listed = JSON.parse(await runAction("tree", path));
        } finally {
          counting.remove();
        }
        if (listed.stopped) return say("This folder is too large to download in one go.");
        files = listed.files.map(({ path: at, size }) => ({
          input: { path: at },
          path: `${name}/${at.slice(path.length + 1)}`,
          size,
        }));
      } else {
        return say("Only a file or a folder can be downloaded.");
      }
      download({ name, files });
    } catch (error) {
      say(error.message);
    }
  }

  // A link of a Markdown file, or with `here` a file that another addon hands over: it shows in the
  // preview also when it is a picture.
  async function follow({ url, path, name, part, bad }, here) {
    say();
    // An older window opens no web address.
    if (url) return browse ? browse(url) : say(`Update sw8shop on this device to open ${url}`);
    if (bad) return say(`This link does not open here: ${bad}`);
    if (path === undefined && name === undefined) {
      leave();
      if (!part) return void (preview.lastElementChild.scrollTop = 0);
      return goToPart(preview.lastElementChild, chosen, part);
    }
    const mine = ++shownFile;
    let file;
    try {
      if (name) path = await find(name);
      for (const at of path ? [path, `${path}.md`] : []) {
        file = await open(at).catch(() => null);
        if (file) {
          path = at;
          break;
        }
      }
    } catch (error) {
      if (mine === shownFile) say(error.message);
      return;
    }
    if (mine !== shownFile) return;
    if (!file) return say(`Nothing found at ${name ?? path}`);
    path = await unfold(path);
    if (mine !== shownFile) return;
    if (file.kind === "folder") {
      showTree(true);
      const row = [...tree.querySelectorAll("button")].find((button) => button.dataset.path === path);
      if (row?.ariaExpanded === "false") row.click();
      return row?.focus();
    }
    const type = typeOf(path);
    if (!here && picture && type?.startsWith("image/")) {
      return picture({ url: partUrl("part", { path }, type), name: nameOf(path), path });
    }
    if (path === chosen && part) leave();
    visit(path, { part });
  }

  // `top` is a place in the text to go back to, `part` a heading of it.
  async function showFile(path, { top = 0, part, line, snippet } = {}) {
    const mine = ++shownFile;
    chosen = path;
    for (const button of tree.querySelectorAll("button")) {
      button.setAttribute("aria-current", String(button.dataset.path === path));
    }
    if (narrow.matches) showTree(false);
    label.replaceChildren(element("h2", path, "name"));
    preview.replaceChildren(fileBar, element("div", "Loading…", "note"));
    let file;
    try {
      file = await open(path);
    } catch (error) {
      if (mine === shownFile) preview.replaceChildren(fileBar, element("div", error.message, "note"));
      return;
    }
    if (mine !== shownFile) return;
    const details = [file.size === undefined ? null : size(file.size), `modified ${new Date(file.modified * 1000).toLocaleString()}`];
    label.append(element("small", details.filter(Boolean).join(" · ")));
    current = { path, file, text: file.content?.replace(/\n$/, ""), top, part, line, snippet };
    htmlSource = Boolean(line);
    drawBody(current);
  }

  // The body of the file shown: a viewer by its kind, else the note of the file.
  function drawBody({ path, file, text, top, part, line, snippet }) {
    const html = text !== undefined && /\.html?$/i.test(path);
    modes.hidden = !html;
    for (const button of modes.children) {
      button.setAttribute("aria-pressed", String((button.dataset.view === "source") === htmlSource));
    }
    const type = typeOf(path);
    let body;
    if (type && file.kind === "file" && file.size) {
      body = media(path, type, file.size);
    } else if (html && !htmlSource) {
      body = htmlPreview(path, text);
    } else if (text && /\.(md|markdown)$/i.test(path)) {
      body = element("div", undefined, "markdown");
      body.append(renderMarkdown(text, { path, image, link: follow }));
    } else if (text) {
      const numbers = text.split("\n").map((_, i) => i + 1).join("\n");
      body = element("div", undefined, "code");
      body.append(element("pre", numbers, "gutter"), element("pre", text));
    } else if (text === "") {
      body = element("div", "Empty file", "note");
    } else if (file.kind === "link") {
      body = element("div", `A link to ${file.target}. Links are not followed.`, "note");
    } else if (file.kind === "file") {
      const why = file.large ? "it is larger than 1 MB" : "it is not text";
      body = element("div", `No preview: ${why}.`, "note");
    } else {
      body = element("div", "A special file, such as a pipe or a socket. It is not opened.", "note");
    }
    preview.replaceChildren(fileBar, body);
    if (part && body.className === "markdown") goToPart(body, path, part);
    else if (line) markHit(body, line, snippet);
    else if (top) hold(body, () => (body.scrollTop = top));
  }

  for (const button of modes.children) {
    button.onclick = () => {
      htmlSource = button.dataset.view === "source";
      drawBody({ ...current, top: 0, part: undefined, line: undefined });
    };
  }

  // An HTML file is untrusted. Its frame has no origin of its own, and no script runs in it: the panel
  // policy blocks every network load and every script. Only the project's pictures and stylesheets come in.
  function htmlPreview(path, text) {
    const body = element("div", "Loading…", "note");
    htmlPage(path, text).then(({ html, scripts }) => {
      const frame = element("iframe");
      frame.title = path;
      frame.setAttribute("sandbox", "");
      frame.srcdoc = html;
      const notes = scripts ? [element("div", "This page has scripts. They do not run.", "note")] : [];
      body.className = "html";
      body.replaceChildren(...notes, frame);
    });
    return body;
  }

  async function htmlPage(path, text) {
    const page = new DOMParser().parseFromString(text, "text/html");
    const folder = dirOf(path);
    const scripts = page.querySelector("script") !== null;
    for (const style of page.querySelectorAll("style")) style.textContent = cssOf(folder, style.textContent);
    for (const link of page.querySelectorAll('link[rel~="stylesheet" i]')) {
      const style = page.createElement("style");
      link.replaceWith(style);
      const at = inProject(folder, link.getAttribute("href"));
      if (!at) continue;
      const sheet = await open(at).catch(() => null);
      style.textContent = cssOf(dirOf(at), sheet?.content ?? "");
    }
    for (const img of page.querySelectorAll("img[src]")) {
      const at = inProject(folder, img.getAttribute("src"));
      const type = at && typeOf(at);
      if (type?.startsWith("image/")) img.setAttribute("src", partUrl("part", { path: at }, type));
      else img.removeAttribute("src");
    }
    page.querySelectorAll("script, base, iframe, frame, frameset, object, embed, video, audio, source, track, picture, portal, template, meta[http-equiv]")
      .forEach((element) => element.remove());
    for (const element of page.querySelectorAll("*")) {
      for (const { name } of [...element.attributes]) {
        const attr = name.toLowerCase();
        if (attr.startsWith("on") || (LINK_ATTRS.has(attr) && !(attr === "src" && element.localName === "img"))) {
          element.removeAttribute(name);
        }
      }
      if (element.hasAttribute("style")) element.setAttribute("style", cssOf(folder, element.getAttribute("style")));
    }
    return { html: `<!doctype html>\n${page.documentElement.outerHTML}`, scripts };
  }

  // The attributes that name another file or a network address. None of them is followed.
  const LINK_ATTRS = new Set(["href", "xlink:href", "src", "srcset", "action", "formaction", "poster", "data", "background", "ping", "codebase", "lowsrc", "dynsrc"]);

  const dirOf = (path) => path.slice(0, path.lastIndexOf("/") + 1);

  // The project path that a reference names from a file of `folder`. Null when it leaves the project, names
  // a scheme or an absolute path, or is only a fragment.
  function inProject(folder, ref) {
    if (!ref || /\\|^[a-z][a-z\d+.-]*:|^\//i.test(ref)) return null;
    let clean;
    try {
      clean = decodeURIComponent(ref.split(/[?#]/)[0]);
    } catch {
      return null;
    }
    const names = [];
    for (const part of (folder + clean).split("/")) {
      if (part === "" || part === ".") continue;
      if (part !== "..") names.push(part);
      else if (names.length) names.pop();
      else return null;
    }
    return names.length ? names.join("/") : null;
  }

  // A stylesheet keeps no @import, a network load. Each url() names a picture of the project, or nothing.
  function cssOf(folder, css) {
    return css
      .replace(/@import\b[^;]*;?/gi, "")
      .replace(/url\(\s*(["']?)([^"')]*)\1\s*\)/gi, (_, _quote, ref) => {
        const at = inProject(folder, ref);
        const type = at && typeOf(at);
        return type?.startsWith("image/") ? `url("${partUrl("part", { path: at }, type)}")` : "none";
      });
  }

  // An older window has no viewer.
  function opensLarge(view, path) {
    if (!picture) return;
    const name = nameOf(path);
    Object.assign(view, { tabIndex: 0, role: "button", ariaLabel: `Open large: ${name}` });
    view.onclick = () => picture({ url: view.src, name, path });
    view.onkeydown = (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      view.click();
    };
  }

  // A picture inside a Markdown file, by its path or by the name of ![[name]]. An absolute path is outside
  // what this panel reads.
  function image(path, alt, name) {
    const type = typeOf(path ?? name);
    if (/^(\/|[a-z]:)/i.test(path ?? "") || !type?.startsWith("image/")) return null;
    const view = Object.assign(element("img"), { alt, title: alt });
    const show = (path) => {
      if (!path) return view.dispatchEvent(new Event("error"));
      view.src = partUrl("part", { path }, type);
      opensLarge(view, path);
    };
    if (path) show(path);
    else find(name).then(show, () => show());
    return view;
  }

  // The web view loads the file from the URL and shows it with its own controls.
  function media(path, type, bytes) {
    const what = type === "application/pdf" ? "PDF" : type.slice(0, type.indexOf("/"));
    const played = what === "video" || what === "audio";
    if (!played && bytes > WHOLE) return element("div", "No preview: it is larger than 64 MB.", "note");
    const view = element(what === "PDF" ? "iframe" : played ? what : "img");
    const loading = element("div", "Loading…", "note");
    const body = element("div", undefined, what === "PDF" ? "pdf" : "picture");
    view.title = view.alt = path;
    if (played) Object.assign(view, { controls: true, playsInline: true, preload: "metadata" });
    // Before it knows its size, a video draws an empty box that then jumps to its real size.
    view.style.visibility = "hidden";
    view.addEventListener(played ? "loadedmetadata" : "load", () => {
      loading.remove();
      view.style.visibility = "";
    });
    const why = what === "audio" ? "play this audio file" : `show this ${what}`;
    view.onerror = () => body.replaceWith(element("div", `No preview: the window cannot ${why}.`, "note"));
    view.src = partUrl("part", { path }, type);
    if (what === "image") opensLarge(view, path);
    body.append(loading, view);
    return body;
  }

  // A right click on a row, or on the empty space for the whole project, offers what this client can do
  // with files of this computer.
  let menuFor = null, menuPath = "";
  const closeMenu = () => {
    menu.hidden = true;
    menuFor?.classList.remove("menu-for");
    menuFor = null;
  };
  const offer = (title, act) => {
    const choice = element("button", title);
    choice.onclick = () => {
      closeMenu();
      act(menuPath);
    };
    menu.append(choice);
  };
  if (reveal) offer(reveal.title, reveal);
  if (edit) offer(edit.title, (path) => edit(path).then(() => say(), (error) => say(`VS Code did not open: ${error.message}`)));
  // Only a window that can save offers it. The window asks before anything is written.
  if (download) offer("Download", (path) => (path ? downloadPath(path) : say("Choose a file or a folder to download.")));
  if (menu.hasChildNodes()) {
    tree.addEventListener("contextmenu", (event) => {
      const row = event.target.closest("button[data-path]");
      if (!row && event.target !== tree) return;
      event.preventDefault();
      closeMenu();
      menuFor = row;
      menuPath = row?.dataset.path ?? "";
      row?.classList.add("menu-for");
      menu.hidden = false;
      const { width, height } = menu.getBoundingClientRect();
      const x = event.clientX + width > innerWidth ? event.clientX - width : event.clientX;
      const y = event.clientY + height > innerHeight ? event.clientY - height : event.clientY;
      menu.style.left = `${x}px`;
      menu.style.top = `${y}px`;
    });
    addEventListener("pointerdown", (event) => {
      if (!menu.contains(event.target)) closeMenu();
    });
    addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenu();
    });
    addEventListener("scroll", closeMenu, true);
  }

  refresh.onclick = () => {
    load(tree, "", 0);
    if (chosen) showFile(chosen, { top: top() });
  };
  // Search: while the field has text, the results take the place of the tree. A search reads the project, so
  // it starts when typing pauses.
  const field = root.querySelector(".search input"), clear = root.querySelector(".search .clear");
  const found = root.querySelector(".found"), notice = root.querySelector(".notice"), results = root.querySelector(".results");
  const SEARCH_PAUSE = 250, SEARCH_FROM = 2;
  let searching = 0, pause = 0, lastQuery = "", chosenLine = null;
  const showResults = (on) => {
    tree.hidden = on;
    found.hidden = !on;
  };
  function unmark() {
    preview.querySelectorAll(".line-mark").forEach((mark) => mark.remove());
    preview.querySelectorAll(".block-mark").forEach((block) => block.classList.remove("block-mark"));
  }
  function clearSearch() {
    field.value = "";
    clear.hidden = true;
    clearTimeout(pause);
    searching++;
    showResults(false);
    unmark();
    chosenLine?.classList.remove("chosen");
    chosenLine = null;
  }
  async function runSearch() {
    const query = field.value.trim();
    const mine = ++searching;
    lastQuery = query;
    showResults(true);
    notice.className = "notice";
    notice.replaceChildren(element("div", "Searching…"));
    results.replaceChildren();
    let answer;
    try {
      answer = JSON.parse(await runAction("search", query));
      if (answer.kind === "error") throw new Error(answer.message);
    } catch (error) {
      if (mine === searching) {
        notice.className = "notice failed";
        notice.replaceChildren(element("div", error.message));
      }
      return;
    }
    if (mine !== searching) return;
    const says = [];
    if (!answer.hits.length) says.push("Nothing found.");
    if (answer.stopped === "matches") says.push("Only the first 200 matches. Type more.");
    if (answer.stopped === "files") says.push(`Only the first ${answer.searched} files were searched.`);
    notice.replaceChildren(...says.map((text) => element("div", text)));
    results.replaceChildren(...answer.hits.map(hitBlock));
  }
  // A file of the results, with up to three of its lines and the rest behind "and N more".
  function hitBlock(hit) {
    const block = element("div", undefined, "hit");
    const slash = hit.path.lastIndexOf("/");
    const file = element("button", undefined, "file");
    file.append(element("span", hit.path.slice(slash + 1), "name"));
    if (slash > 0) file.append(element("span", hit.path.slice(0, slash), "folder"));
    file.onclick = () => openHit(hit.path, null, null);
    const rows = hit.lines.map((line) => lineButton(hit.path, line));
    block.append(file, ...rows.slice(0, 3));
    if (rows.length > 3) {
      const more = element("button", `and ${rows.length - 3} more`, "more");
      more.onclick = () => more.replaceWith(...rows.slice(3));
      block.append(more);
    }
    return block;
  }
  function lineButton(path, line) {
    const row = element("button", undefined, "line");
    const chars = Array.from(line.text);
    const text = element("span", undefined, "text");
    let last = 0;
    for (const [from, to] of line.at) {
      text.append(chars.slice(last, from).join(""), element("mark", chars.slice(from, to).join("")));
      last = to;
    }
    text.append(chars.slice(last).join(""));
    row.append(element("span", String(line.number), "number"), text);
    row.onclick = () => openHit(path, line, row);
    return row;
  }
  function openHit(path, line, row) {
    chosenLine?.classList.remove("chosen");
    chosenLine = row;
    row?.classList.add("chosen");
    visit(path, line ? { line: line.number, snippet: line.text } : {});
  }
  // Marks the line of a hit a third from the top: its line in a text file, else the block of a rendered page
  // that holds it, marked as a whole.
  function markHit(body, number, snippet) {
    unmark();
    if (body.className === "code") {
      const text = body.lastElementChild, style = getComputedStyle(text);
      const height = parseFloat(style.lineHeight), top = text.offsetTop + parseFloat(style.paddingTop) + (number - 1) * height;
      const mark = element("div", undefined, "line-mark");
      mark.style.top = `${top}px`;
      mark.style.height = `${height}px`;
      body.append(mark);
      body.scrollTop = Math.max(0, top - body.clientHeight / 3);
      return;
    }
    const words = (text) => text.replace(/\s+/g, " ").trim().toLowerCase();
    const plain = words(snippet.replace(/[*_`~[\]()<>#|]/g, ""));
    const blocks = [...body.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li, td, blockquote, pre")];
    const holding = (text) => blocks.filter((block) => words(block.textContent).includes(text));
    let matches = plain ? holding(plain) : [];
    if (!matches.length) matches = holding(words(lastQuery));
    const block = matches.find((candidate) => !matches.some((other) => other !== candidate && candidate.contains(other)));
    if (!block) return;
    block.classList.add("block-mark");
    body.scrollTop += block.getBoundingClientRect().top - body.getBoundingClientRect().top - body.clientHeight / 3;
  }
  field.addEventListener("input", () => {
    clear.hidden = !field.value;
    clearTimeout(pause);
    searching++;
    if (field.value.trim().length < SEARCH_FROM) return showResults(false);
    pause = setTimeout(runSearch, SEARCH_PAUSE);
  });
  field.addEventListener("keydown", (event) => {
    if (event.key === "Escape") clearSearch();
  });
  clear.onclick = () => {
    clearSearch();
    field.focus();
  };
  // Cmd+F, or Ctrl+F on Windows, puts the focus in the field.
  addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "f" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    event.preventDefault();
    field.focus();
    field.select();
  });
  load(tree, "", 0);
  // The client calls open for a path that another addon or an agent names. A folder can end with a slash.
  return { open: (path) => follow({ path: path.replace(/\/+$/, "") }, true) };
}
