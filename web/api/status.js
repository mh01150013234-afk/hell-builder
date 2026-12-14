const { gh, OWNER } = require('./_gh');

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
      out.message = 'البناء فشل — شوف اللوج';
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(out);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
