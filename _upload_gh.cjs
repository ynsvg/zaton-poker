const fs = require('fs');
const path = require('path');

const token = process.env.GH;
const owner = process.env.GH_OWNER;
const repo = process.env.GH_REPO;
const vis = process.env.GH_VIS || 'public';
const root = process.env.SRC;
const api = 'https://api.github.com';
const headers = {
  'Authorization': 'Bearer ' + token,
  'Accept': 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'Content-Type': 'application/json',
  'User-Agent': 'zaton-upload'
};

async function gh(method, url, body) {
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const txt = await res.text();
  let json; try { json = JSON.parse(txt); } catch { json = txt; }
  if (!res.ok) {
    const msg = json && json.message ? json.message : txt;
    throw new Error(`${method} ${url} -> ${res.status}: ${msg}`);
  }
  return json;
}

function walk(dir, base='') {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? base + '/' + ent.name : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (['node_modules', '.git', 'tools'].includes(ent.name)) continue;
      out.push(...walk(full, rel));
    } else {
      if (['.env', '_tmp_slow.py'].includes(ent.name)) continue;
      if (ent.name.startsWith('tunnel') && ent.name.endsWith('.log')) continue;
      out.push(rel);
    }
  }
  return out;
}

async function main() {
  // create repo if missing
  let repoInfo;
  try {
    repoInfo = await gh('GET', `${api}/repos/${owner}/${repo}`);
    console.log('repo exists:', repoInfo.full_name);
  } catch (e) {
    if (!String(e.message).includes('404')) throw e;
    console.log('creating repo...');
    repoInfo = await gh('POST', `${api}/user/repos`, {
      name: repo,
      description: 'Zaton Poker — техасский холдем с друзьями (Telegram Mini App)',
      private: vis === 'private',
      auto_init: false,
      has_issues: true,
      has_projects: false,
      has_wiki: false,
    });
    console.log('created:', repoInfo.full_name);
  }

  const files = walk(root).sort();
  console.log('files:', files.length);

  // create blobs
  const blobs = [];
  for (const rel of files) {
    const full = path.join(root, rel);
    const buf = fs.readFileSync(full);
    const content = buf.toString('base64');
    const blob = await gh('POST', `${api}/repos/${owner}/${repo}/git/blobs`, { content, encoding: 'base64' });
    blobs.push({ path: rel, mode: '100644', type: 'blob', sha: blob.sha });
    console.log('blob', rel);
  }

  const tree = await gh('POST', `${api}/repos/${owner}/${repo}/git/trees`, { tree: blobs });
  console.log('tree:', tree.sha);

  // parent commit if exists
  let parents = [];
  try {
    const ref = await gh('GET', `${api}/repos/${owner}/${repo}/git/ref/heads/main`);
    parents = [ref.object.sha];
    console.log('parent:', parents[0]);
  } catch (e) {
    console.log('no existing main ref, creating initial commit');
  }

  const commit = await gh('POST', `${api}/repos/${owner}/${repo}/git/commits`, {
    message: 'Initial commit: Zaton Poker (Telegram Mini App)',
    tree: tree.sha,
    parents,
  });
  console.log('commit:', commit.sha);

  try {
    await gh('PATCH', `${api}/repos/${owner}/${repo}/git/refs/heads/main`, { sha: commit.sha, force: true });
    console.log('updated ref main');
  } catch (e) {
    await gh('POST', `${api}/repos/${owner}/${repo}/git/refs`, { ref: 'refs/heads/main', sha: commit.sha });
    console.log('created ref main');
  }

  console.log('DONE https://github.com/' + owner + '/' + repo);
}

main().catch(e => { console.error(e.stack || e.message); process.exit(1); });
