//! The program of the File browser. `open` reads `{"input": <path>}` and prints one line of JSON
//! about that folder or file. For a text file the text follows the line. `part` reads
//! `{"input": {"path": <path>, "offset": <byte>}}` and prints `{"size", "next"}`, then the base64 of
//! one part of the file from that byte on. `find` reads `{"input": <name>}` and prints `{"path"}`, the
//! file that a [[name]] in a Markdown file means, or null. `search` reads `{"input": <query>}` and prints
//! `{"hits", "searched", "stopped"}`: the names and the lines of the project that contain the query, without
//! regard to case.
//!
//! It only reads. Every step opens one name inside an open folder and follows no link, so it stays
//! in the project folder.

use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    fs::File,
    io::{self, Read, Seek, SeekFrom, Write},
    path::Path,
};
use sw8_platform::folder::{Folder, Info, Kind};

/// Bytes of a text, or of the entries of a folder. The daemon takes at most 1 MiB of output, and the
/// JSON around them fits in the rest.
const MOST: usize = (1 << 20) - (4 << 10);
/// Bytes of one part of a file, whose base64 is `MOST` long.
const PART: usize = MOST / 4 * 3;

fn main() {
    let action = std::env::args().nth(1);
    let mut stdin = String::new();
    let read = io::stdin().read_to_string(&mut stdin).map_err(|e| format!("the input: {e}"));
    let request = read.and_then(|_| {
        serde_json::from_str::<Value>(&stdin).map_err(|e| format!("the input is not JSON: {e}"))
    });
    let root = Path::new(".");
    let out = request.and_then(|request| match action.as_deref() {
        Some("part") => part(&request["input"]).and_then(|(path, offset)| read_part(root, path, offset)),
        Some("search") => path(&request["input"]).and_then(|query| search(root, &query)),
        Some("tree") => path(&request["input"]).and_then(|folder| tree(root, &folder)),
        Some("find") => path(&request["input"])
            .and_then(|name| find(root, &name))
            .map(|path| json!({ "path": path }).to_string()),
        _ => path(&request["input"]).and_then(|path| open(root, &path)),
    });
    // An expected problem is an answer for the user, not a failed action.
    let out = out.unwrap_or_else(|message| json!({ "kind": "error", "message": message }).to_string());
    if io::stdout().write_all(out.as_bytes()).is_err() {
        std::process::exit(1);
    }
}

/// The panel sends a string, `sw8shop addon run files open WORDS...` a list of words, and `null` is
/// the project folder.
fn path(input: &Value) -> Result<String, String> {
    let words = match input {
        Value::Null => return Ok(String::new()),
        Value::String(path) => return Ok(path.clone()),
        Value::Array(words) => words.iter().map(Value::as_str).collect::<Option<Vec<_>>>(),
        _ => None,
    };
    words.map(|words| words.join(" ")).ok_or_else(|| "the input must be a path in the project".into())
}

fn part(input: &Value) -> Result<(&str, u64), String> {
    match (input["path"].as_str(), input["offset"].as_u64()) {
        (Some(path), Some(offset)) => Ok((path, offset)),
        _ => Err("the input must be a path in the project and an offset".into()),
    }
}

/// The open folder that holds the last name of `path`, and that name. The project folder has none.
fn reach<'a>(root: &Path, path: &'a str) -> Result<(Folder, Option<&'a str>), String> {
    let mut names: Vec<&str> = if path.is_empty() { vec![] } else { path.split('/').collect() };
    let mut folder = Folder::open(root).map_err(|e| format!("the project folder: {e}"))?;
    let name = names.pop();
    for name in names {
        folder = folder.folder(name).map_err(|e| failed(path, e))?;
    }
    Ok((folder, name))
}

fn failed(path: &str, e: io::Error) -> String {
    match e.kind() {
        io::ErrorKind::NotFound => format!("{path} does not exist"),
        io::ErrorKind::NotADirectory => format!("{path} leads through a link or a file"),
        io::ErrorKind::PermissionDenied => format!("no permission to read {path}"),
        _ => format!("{path}: {e}"),
    }
}

fn open(root: &Path, path: &str) -> Result<String, String> {
    let failed = |e| failed(path, e);
    let (folder, name) = reach(root, path)?;
    let Some(name) = name else { return list(&folder).map_err(failed) };
    let info = folder.info(name).map_err(failed)?;
    match info.kind {
        Kind::Folder => list(&folder.folder(name).map_err(failed)?).map_err(failed),
        Kind::File => file(folder.file(name).map_err(failed)?).map_err(failed),
        Kind::Link => {
            let target = folder.target(name).map_err(failed)?;
            Ok(json!({ "kind": "link", "target": target, "modified": info.modified }).to_string())
        }
        Kind::Other => Ok(json!({ "kind": "other", "modified": info.modified }).to_string()),
    }
}

/// The file `name`, else `name.md`, nearest to the project folder. The system compares the names, so
/// case and the two forms of an umlaut count as in its other apps. A hidden folder and a folder of
/// packages or of a cache are left out: they can hold so many folders that the search does not end in time.
fn find(root: &Path, name: &str) -> Result<Option<String>, String> {
    let names = [name.to_owned(), format!("{name}.md")];
    let mut folders = VecDeque::from([String::new()]);
    while let Some(path) = folders.pop_front() {
        let below = |name: &str| if path.is_empty() { name.to_owned() } else { format!("{path}/{name}") };
        for path in names.iter().map(|name| below(name)) {
            let found = reach(root, &path).is_ok_and(|(folder, name)| {
                name.is_some_and(|name| folder.info(name).is_ok_and(|info| info.kind == Kind::File))
            });
            if found {
                return Ok(Some(path));
            }
        }
        // A folder that went away or that nobody may read holds nothing for the user.
        let Ok(entries) =
            reach(root, &below("")).and_then(|(folder, _)| folder.entries().map_err(|e| failed(&path, e)))
        else {
            continue;
        };
        if entries.iter().any(|(name, _)| name == "CACHEDIR.TAG") {
            continue;
        }
        let mut inside: Vec<_> = entries
            .into_iter()
            .filter(|(name, info)| {
                info.kind == Kind::Folder && !name.starts_with('.') && name != "node_modules"
            })
            .map(|(name, _)| below(&name))
            .collect();
        inside.sort();
        folders.extend(inside);
    }
    Ok(None)
}

/// Limits of a search. Without them a project with many or big files would not answer in time, and an
/// answer must fit the daemon's 1 MiB of output.
const SEARCH_MATCHES: usize = 200;
const SEARCH_FILES: usize = 5000;
/// Bytes of text that a search reads in all.
const SEARCH_BYTES: u64 = 256 << 20;
/// Characters of a matching line in the answer.
const SEARCH_LINE: usize = 160;
/// Folders that a search skips in a project that is no git repository, besides hidden ones. They hold so many
/// files that they would use up the budget of the search.
const SKIPPED: [&str; 2] = ["node_modules", "target"];
/// The answer of an action is at most 1 MiB, and a path can be long: so a listing for a download stops at this
/// many files, and at this depth of folders, and says so.
const TREE_FILES: usize = 3000;
const TREE_DEPTH: usize = 32;

struct Hit {
    path: String,
    name: bool,
    lines: Vec<Value>,
}

/// The names and the lines of the project that contain `query`, without regard to case. The names come first.
/// A search that reaches a limit says which one.
fn search(root: &Path, query: &str) -> Result<String, String> {
    if query.is_empty() {
        return Err("the search needs a word".into());
    }
    let mut hits: Vec<Hit> = vec![];
    let (mut matches, mut searched, mut read) = (0, 0, 0u64);
    let mut stopped = None;
    for path in candidates(root) {
        if matches >= SEARCH_MATCHES {
            stopped = Some("matches");
            break;
        }
        if searched == SEARCH_FILES || read >= SEARCH_BYTES {
            stopped = Some("files");
            break;
        }
        let Some((file, info)) = open_file(root, &path) else { continue };
        searched += 1;
        let name = !matches_in(split_path(&path).1, query).is_empty();
        matches += usize::from(name);
        let mut lines = vec![];
        if let Some(text) = text_of(file, info.size) {
            read += info.size;
            for (number, line) in text.split('\n').enumerate() {
                if matches >= SEARCH_MATCHES {
                    break;
                }
                let at = matches_in(line, query);
                if !at.is_empty() {
                    matches += 1;
                    lines.push(line_hit(number + 1, line, &at));
                }
            }
        }
        if name || !lines.is_empty() {
            hits.push(Hit { path, name, lines });
        }
    }
    if matches >= SEARCH_MATCHES {
        stopped = Some("matches");
    }
    hits.sort_by(|a, b| (!a.name).cmp(&!b.name).then_with(|| split_path(&a.path).cmp(&split_path(&b.path))));
    let hits: Vec<Value> =
        hits.iter().map(|hit| json!({ "path": hit.path, "name": hit.name, "lines": hit.lines })).collect();
    Ok(json!({ "hits": hits, "searched": searched, "stopped": stopped }).to_string())
}

/// The files that a search reads, as paths from the project folder. In a git repository git lists them, so
/// its ignore rules hold. Otherwise they are the files of every folder that is not hidden nor in `SKIPPED`.
/// The folder .sw8shop is the program's own and never searched.
fn candidates(root: &Path) -> Vec<String> {
    git_files(root)
        .unwrap_or_else(|| walk(root))
        .into_iter()
        .filter(|path| path.split('/').next() != Some(".sw8shop"))
        .collect()
}

/// `git ls-files` run in the project. It may refresh git's own cache under `.git`, but it changes no file of the
/// project.
fn git_files(root: &Path) -> Option<Vec<String>> {
    // The folder can come from somebody else: git would run the program that its settings name, so those
    // settings are off, and the variables that point git at another repository are removed.
    let mut git = std::process::Command::new("git");
    // A console program started from a windowed one would open a console window; CREATE_NO_WINDOW stops that.
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut git, 0x0800_0000);
    git.current_dir(root).args(["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null"]).args([
        "ls-files",
        "-z",
        "--cached",
        "--others",
        "--exclude-standard",
    ]);
    for name in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"] {
        git.env_remove(name);
    }
    let out = git.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let names = out.stdout.split(|&byte| byte == 0).filter(|name| !name.is_empty());
    Some(names.filter_map(|name| String::from_utf8(name.to_vec()).ok()).collect())
}

fn walk(root: &Path) -> Vec<String> {
    let mut found = vec![];
    let mut folders = VecDeque::from([String::new()]);
    while let Some(dir) = folders.pop_front() {
        let Some(folder) = open_folder(root, &dir) else { continue };
        let Ok(entries) = folder.entries() else { continue };
        for (name, info) in entries {
            let path = if dir.is_empty() { name.clone() } else { format!("{dir}/{name}") };
            match info.kind {
                Kind::Folder if !name.starts_with('.') && !SKIPPED.contains(&name.as_str()) => {
                    folders.push_back(path)
                }
                Kind::File => found.push(path),
                _ => {}
            }
        }
    }
    found
}

/// The folder and the name of a path from the project folder. The folder is empty at the top.
/// The plain files under `folder` with their sizes, for a download. Links and special files are left out.
fn tree(root: &Path, folder: &str) -> Result<String, String> {
    let mut files = vec![];
    let mut stopped = None;
    let mut folders = VecDeque::from([(folder.to_owned(), 0)]);
    while let Some((dir, depth)) = folders.pop_front() {
        let Some(opened) = open_folder(root, &dir) else { continue };
        let Ok(entries) = opened.entries() else { continue };
        for (name, info) in entries {
            let path = if dir.is_empty() { name } else { format!("{dir}/{name}") };
            match info.kind {
                Kind::Folder if depth < TREE_DEPTH => folders.push_back((path, depth + 1)),
                Kind::Folder => stopped = Some("depth"),
                Kind::File if files.len() < TREE_FILES => {
                    files.push(json!({ "path": path, "size": info.size }))
                }
                Kind::File => stopped = Some("files"),
                _ => {}
            }
        }
    }
    Ok(json!({ "files": files, "stopped": stopped }).to_string())
}

fn split_path(path: &str) -> (&str, &str) {
    path.rsplit_once('/').unwrap_or(("", path))
}

fn open_folder(root: &Path, path: &str) -> Option<Folder> {
    let (folder, name) = reach(root, path).ok()?;
    match name {
        Some(name) => folder.folder(name).ok(),
        None => Some(folder),
    }
}

/// A file that a search can open. Its kind is checked first, so that a pipe is never opened.
fn open_file(root: &Path, path: &str) -> Option<(File, Info)> {
    let (folder, name) = reach(root, path).ok()?;
    let name = name?;
    if folder.info(name).ok()?.kind != Kind::File {
        return None;
    }
    folder.file(name).ok()
}

/// The text of a file that is small enough and holds no NUL byte and no other encoding than UTF-8. Any other
/// file is found by its name only.
fn text_of(file: File, size: u64) -> Option<String> {
    if size > MOST as u64 {
        return None;
    }
    let mut bytes = vec![];
    file.take(MOST as u64 + 1).read_to_end(&mut bytes).ok()?;
    if bytes.len() > MOST || bytes.contains(&0) {
        return None;
    }
    String::from_utf8(bytes).ok()
}

/// The matches of `query` in `text`, without regard to case, as char positions in `text`. They do not overlap.
fn matches_in(text: &str, query: &str) -> Vec<(usize, usize)> {
    if !text.to_lowercase().contains(&query.to_lowercase()) {
        return vec![];
    }
    let needle: Vec<char> = query.chars().flat_map(char::to_lowercase).collect();
    let folded: Vec<(char, usize)> =
        text.chars().enumerate().flat_map(|(at, c)| c.to_lowercase().map(move |lower| (lower, at))).collect();
    let mut found = vec![];
    let mut from = 0;
    while from + needle.len() <= folded.len() {
        let Some(at) = folded[from..]
            .windows(needle.len())
            .position(|window| window.iter().map(|&(c, _)| c).eq(needle.iter().copied()))
        else {
            break;
        };
        let at = from + at;
        found.push((folded[at].1, folded[at + needle.len() - 1].1 + 1));
        from = at + needle.len();
    }
    found
}

/// A matching line, cut to `SEARCH_LINE` characters that begin a little before its first match. `at` lists
/// all its matches inside that cut, as char positions in the cut.
fn line_hit(number: usize, line: &str, matches: &[(usize, usize)]) -> Value {
    let chars: Vec<char> = line.chars().collect();
    let from = matches[0].0.saturating_sub(40);
    let to = chars.len().min(from + SEARCH_LINE);
    let text: String = chars[from..to].iter().collect();
    let at: Vec<[usize; 2]> = matches
        .iter()
        .filter(|(start, _)| *start < to)
        .map(|&(start, end)| [start - from, end.min(to) - from])
        .collect();
    json!({ "number": number, "text": text, "at": at })
}

fn kind(kind: Kind) -> &'static str {
    match kind {
        Kind::Folder => "folder",
        Kind::File => "file",
        Kind::Link => "link",
        Kind::Other => "other",
    }
}

/// The entries that do not fit in the answer are only counted.
fn list(folder: &Folder) -> io::Result<String> {
    let mut entries: Vec<Value> =
        folder.entries()?.into_iter().map(|(name, info)| entry(name, info)).collect();
    entries.sort_by_cached_key(|e| (e["kind"] != "folder", e["name"].as_str().map(str::to_lowercase)));
    let mut shown = vec![];
    let mut bytes = 0;
    for entry in &entries {
        bytes += entry.to_string().len() + 1;
        if bytes > MOST {
            break;
        }
        shown.push(entry);
    }
    let more = entries.len() - shown.len();
    Ok(json!({ "kind": "folder", "entries": shown, "more": more }).to_string())
}

/// A name that is not Unicode shows, but the panel cannot open it.
fn entry(name: String, info: Info) -> Value {
    let mut entry = json!({ "name": name, "kind": kind(info.kind), "modified": info.modified });
    if info.kind == Kind::File {
        entry["size"] = info.size.into();
    }
    entry
}

fn file((file, info): (File, Info)) -> io::Result<String> {
    let mut head = json!({ "kind": kind(info.kind), "size": info.size, "modified": info.modified });
    if info.kind != Kind::File {
        return Ok(head.to_string());
    }
    let mut bytes = vec![];
    file.take(MOST as u64 + 1).read_to_end(&mut bytes)?;
    if bytes.len() > MOST {
        head["large"] = true.into();
        return Ok(head.to_string());
    }
    Ok(match String::from_utf8(bytes) {
        Ok(text) if !text.contains('\0') => format!("{head}\n{text}"),
        _ => head.to_string(),
    })
}

fn read_part(root: &Path, path: &str, offset: u64) -> Result<String, String> {
    let failed = |e| failed(path, e);
    let (folder, name) = reach(root, path)?;
    let name = name.ok_or("the project folder is not a file")?;
    let (mut file, info) = folder.file(name).map_err(failed)?;
    if info.kind != Kind::File {
        return Err(format!("{path} is not a file"));
    }
    file.seek(SeekFrom::Start(offset)).map_err(failed)?;
    let mut bytes = vec![];
    file.take(PART as u64).read_to_end(&mut bytes).map_err(failed)?;
    let head = json!({ "size": info.size, "next": offset + bytes.len() as u64 });
    Ok(format!("{head}\n{}", base64(&bytes)))
}

fn base64(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut text = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for group in bytes.chunks(3) {
        let bits =
            group.iter().enumerate().fold(0, |bits, (i, &byte)| bits | u32::from(byte) << (16 - 8 * i));
        for i in 0..4 {
            text.push(if i <= group.len() {
                DIGITS[((bits >> (18 - 6 * i)) & 63) as usize] as char
            } else {
                '='
            });
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// A link to a folder outside the project.
    #[cfg(unix)]
    const OUTSIDE: &str = "/etc";
    #[cfg(windows)]
    const OUTSIDE: &str = r"C:\Windows";

    #[cfg(unix)]
    fn link(at: &Path) {
        std::os::unix::fs::symlink(OUTSIDE, at).unwrap();
    }

    /// A junction, which needs no privilege, unlike a symlink.
    #[cfg(windows)]
    fn link(at: &Path) {
        let made =
            std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(at).arg(OUTSIDE).output();
        assert!(made.unwrap().status.success());
    }

    #[test]
    fn it_shows_the_project_and_nothing_outside() {
        let root = std::env::temp_dir().join(format!("sw8-files-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::write(root.join("src/main.rs"), "fn main() {}\n").unwrap();
        fs::write(root.join("logo.png"), b"\x89PNG\0\0").unwrap();
        fs::write(root.join("big.txt"), "a".repeat(MOST + 1)).unwrap();
        fs::write(root.join(".git/config"), "secret").unwrap();
        link(&root.join("etc"));
        let open = |path| open(&root, path);
        let head = |out: String| -> Value { serde_json::from_str(out.lines().next().unwrap()).unwrap() };

        let listed = head(open("").unwrap());
        let names: Vec<_> = listed["entries"].as_array().unwrap().iter().map(|e| e["name"].clone()).collect();
        assert_eq!(names, [".git", "src", "big.txt", "etc", "logo.png"]);
        assert_eq!(listed["entries"][4]["size"], 6);
        assert_eq!(open("src/main.rs").unwrap().split_once('\n').unwrap().1, "fn main() {}\n");
        assert!(!open("logo.png").unwrap().contains('\n'));
        let big = open("big.txt").unwrap();
        assert!(!big.contains('\n'));
        assert_eq!(head(big)["large"], true);
        assert_eq!(head(open("etc").unwrap())["target"], OUTSIDE);
        assert_eq!(head(open("src").unwrap())["entries"][0]["name"], "main.rs");
        assert_eq!(open(".git/config").unwrap().split_once('\n').unwrap().1, "secret");
        for refused in ["etc/hosts", "../x", "/etc", "src//main.rs", "src/./main.rs", "nothing"] {
            assert!(open(refused).is_err(), "{refused}");
        }
        #[cfg(windows)]
        {
            assert_eq!(open("SRC/Main.RS").unwrap().split_once('\n').unwrap().1, "fn main() {}\n");
            for refused in [r"src\main.rs", r"..\x", "C:", "CON", "nul.txt", "logo.png:x", "src."] {
                assert!(open(refused).is_err(), "{refused}");
            }
        }

        for folder in ["src/deep", "zoo", "cache/a", ".hidden"] {
            fs::create_dir_all(root.join(folder)).unwrap();
        }
        for file in [
            "src/deep/Plan.md",
            "zoo/Plan.md",
            "zoo/Größe.md",
            "cache/CACHEDIR.TAG",
            "cache/a/Lost.md",
            ".hidden/Lost.md",
        ] {
            fs::write(root.join(file), "").unwrap();
        }
        let find = |name| find(&root, name).unwrap();
        assert_eq!(find("Plan").as_deref(), Some("zoo/Plan.md"));
        assert_eq!(find("deep/Plan").as_deref(), Some("src/deep/Plan.md"));
        assert_eq!(find("main.rs").as_deref(), Some("src/main.rs"));
        assert_eq!(find("Größe").as_deref(), Some("zoo/Größe.md"));
        for lost in ["Lost", "deep", "etc/hosts", "../x", ""] {
            assert_eq!(find(lost), None, "{lost}");
        }

        assert_eq!(path(&json!(null)).unwrap(), "");
        assert_eq!(path(&json!("src/a b")).unwrap(), "src/a b");
        assert_eq!(path(&json!(["src/a", "b"])).unwrap(), "src/a b");
        assert!(path(&json!(1)).is_err());

        assert_eq!(
            ["", "f", "fo", "foo", "foob"].map(|s| base64(s.as_bytes())),
            ["", "Zg==", "Zm8=", "Zm9v", "Zm9vYg=="]
        );
        fs::write(root.join("src/photo.png"), vec![7; PART + 4]).unwrap();
        let read = |offset| {
            let out = read_part(&root, "src/photo.png", offset).unwrap();
            let (head, data) = out.split_once('\n').unwrap();
            (serde_json::from_str::<Value>(head).unwrap(), data.to_owned())
        };
        let (first, data) = read(0);
        assert_eq!((first, data.len()), (json!({ "size": PART + 4, "next": PART }), PART / 3 * 4));
        assert_eq!(read(PART as u64), (json!({ "size": PART + 4, "next": PART + 4 }), base64(&[7; 4])));
        assert_eq!(read(PART as u64 + 4).1, "");
        for refused in ["", "src", "etc", "etc/hosts", "../x"] {
            assert!(read_part(&root, refused, 0).is_err(), "{refused}");
        }
        assert_eq!(part(&json!({ "path": "a.png", "offset": 3 })).unwrap(), ("a.png", 3));
        assert!(part(&json!("a.png")).is_err());
        fs::remove_dir_all(&root).unwrap();
    }
}
