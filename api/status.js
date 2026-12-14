const { gh, OWNER } = require('./_gh');
const { loadKey } = require('./_signing');


function explainFailure(repo, run) {
  return (async function () {
    let log = '';
    try {
      const jobs = await gh('/repos/' + repo + '/actions/runs/' + run.id + '/jobs');
      const job = (jobs.jobs || []).find(function (j) { return j.conclusion === 'failure'; }) || (jobs.jobs || [])[0];
      if (job) {
        const logs = await fetch(job.logs_url, {
          headers: {
            Authorization: 'Bearer ' + process.env.GITHUB_TOKEN,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'hell-builder'
          }
        });
        if (logs.ok) log = await logs.text();
      }
    } catch (e) {
      log = '';
    }
    if (/Received status code 429|Too Many Requests/.test(log)) {
      return 'سيرفرات مكتبات أندرويد كانت مزنوقة وقت البناء (429). جرّب تبني تاني بعد شوية — الكود سليم.';
    }
    if (/مفتاح التوقيع مش موجود/.test(log)) {
      return 'مفتاح توقيع التطبيق مش موجود، والبناء اتوقف بدل ما يطلع نسخة مش قابلة للتحديث.';
    }
    if (/SDK location not found|ANDROID_HOME/.test(log)) {
      return 'بيئة البناء على السيرفر مش لاقية أدوات أندرويد. جرّب تاني، ولو اتكرر ده عيب عندي مش عندك.';
    }
    if (/^e: |error: |Compilation error|Unresolved reference/m.test(log)) {
      return 'فيه خطأ في الكود وقت الترجمة. اللوج فيه التفاصيل، والبناء مطلعش APK.';
    }
    if (/OutOfMemoryError|Java heap space/.test(log)) {
      return 'البناء استهلك ذاكرة أكتر من المتاح على السيرفر. جرّب تبني تاني.';
    }
    return 'البناء فشل. اللوج على جيت هاب فيه التفاصيل.';
  })();
}

module.exports = async function (req, res) {
  const repo = String(req.query.repo || '');
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo) || !repo.startsWith(OWNER + '/')) {
    res.status(400).json({ error: 'repo غير صحيح' });
    return;
  }
  try {
    const runs = await gh('/repos/' + repo + '/actions/runs?per_page=1');
    const run = (runs.workflow_runs || [])[0];
    if (!run) {
      res.status(200).json({ state: 'queued', message: 'مستني البناء يبدأ' });
      return;
    }
    let state = 'running';
    if (run.status === 'completed') state = run.conclusion === 'success' ? 'success' : 'failed';
    const out = {
      state: state,
      logUrl: run.html_url,
      runNumber: run.run_number,
      startedAt: run.run_started_at,
      conclusion: run.conclusion
    };
    try {
      const key = await loadKey(repo.split('/')[1]);
      if (key) out.signingFingerprint = key.fingerprint;
    } catch (e) {}
    if (state === 'success') {
      try {
        const rel = await gh('/repos/' + repo + '/releases/latest');
        const asset = (rel.assets || [])[0];
        if (asset) {
          out.apkUrl = asset.browser_download_url;
          out.apkSize = asset.size;
          out.releaseName = rel.tag_name;
        } else {
          out.message = 'البناء نجح بس مفيش ملف APK في الريلز';
        }
      } catch (e) {
        out.message = 'البناء نجح بس مش لاقي الريلز';
      }
    } else if (state === 'failed') {
      out.message = await explainFailure(repo, run);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(out);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
