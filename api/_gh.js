const OWNER = process.env.GITHUB_OWNER || 'mh01150013234-afk';
const TOKEN = process.env.GITHUB_TOKEN || '';
const TEMPLATE = process.env.TEMPLATE_REPO || 'hell-app-template';
const CATALOG_REPO = process.env.CATALOG_REPO || 'hell-builder';
const CATALOG_PATH = 'catalog.json';

async function gh(path, opts = {}) {
  if (!TOKEN) throw new Error('السيرفر مش متظبط: توكن جيت هاب ناقص');
  const res = await fetch('https://api.github.com' + path, {
    ...opts,
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'hell-builder',
      ...(opts.headers || {})
    }
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error('GitHub ' + res.status + ': ' + ((data && data.message) || res.statusText));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function readCatalog() {
  try {
    const file = await gh('/repos/' + OWNER + '/' + CATALOG_REPO + '/contents/' + CATALOG_PATH + '?ref=main');
    const json = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
    return { modules: json.modules || [], sha: file.sha };
  } catch (e) {
    if (e.status === 404) return { modules: [], sha: null };
    throw e;
  }
}

async function writeCatalog(modules, sha, message) {
  const body = {
    message: message || 'Update catalog',
    content: Buffer.from(JSON.stringify({ modules: modules }, null, 2)).toString('base64'),
    branch: 'main'
  };
  if (sha) body.sha = sha;
  return gh('/repos/' + OWNER + '/' + CATALOG_REPO + '/contents/' + CATALOG_PATH, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
}

async function putFile(repo, path, content, message) {
  let sha = null;
  try {
    const existing = await gh('/repos/' + repo + '/contents/' + path + '?ref=main');
    sha = existing.sha;
  } catch (e) {
    sha = null;
  }
  const body = {
    message: message || ('Update ' + path),
    content: Buffer.from(content, 'utf8').toString('base64'),
    branch: 'main'
  };
  if (sha) body.sha = sha;
  return gh('/repos/' + repo + '/contents/' + path, { method: 'PUT', body: JSON.stringify(body) });
}

function sleep(ms) {
  return new Promise(function (r) { setTimeout(r, ms); });
}

module.exports = { gh, readCatalog, writeCatalog, putFile, sleep, OWNER, TEMPLATE, CATALOG_REPO, CATALOG_PATH };
