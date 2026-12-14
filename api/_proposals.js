// Review gate for module proposals.
//
// GET  -> the drafts waiting for a decision (and the decided ones).
// POST -> {id, action: "approve" | "reject"}. Approving is the only path from a
//         proposal into the catalog: it writes the module bundle into the
//         template repo and adds the catalog entry in one go. Rejecting keeps
//         the record and changes nothing else.
const { gh, putFile, readCatalog, writeCatalog, OWNER, TEMPLATE, CATALOG_REPO } = require('./_gh');
const { checkContract } = require('./_contract');

async function readProposal(id) {
  const file = await gh('/repos/' + OWNER + '/' + CATALOG_REPO + '/contents/proposals/' + id + '.json?ref=main');
  return { proposal: JSON.parse(Buffer.from(file.content || '', 'base64').toString('utf8')), sha: file.sha };
}

async function saveProposal(id, proposal) {
  await putFile(
    OWNER + '/' + CATALOG_REPO,
    'proposals/' + id + '.json',
    JSON.stringify(proposal, null, 2) + '\n',
    'Proposal ' + id + ': ' + proposal.status
  );
}

module.exports = async function (req, res) {
  try {
    if (req.method === 'GET') {
      let items = [];
      try {
        const list = await gh('/repos/' + OWNER + '/' + CATALOG_REPO + '/contents/proposals?ref=main');
        if (Array.isArray(list)) {
          for (const f of list) {
            if (!f.name.endsWith('.json')) continue;
            const file = await gh('/repos/' + OWNER + '/' + CATALOG_REPO + '/contents/proposals/' + f.name + '?ref=main');
            const p = JSON.parse(Buffer.from(file.content || '', 'base64').toString('utf8'));
            items.push({
              id: p.id,
              status: p.status,
              createdAt: p.createdAt,
              title: (p.feature || {}).title,
              repo: (p.source || {}).repo,
              url: (p.source || {}).url,
              canTake: p.canTake || [],
              cannotTake: p.cannotTake || []
            });
          }
        }
      } catch (e) {
        items = [];
      }
      items.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({ count: items.length, proposals: items });
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'GET or POST only' });
      return;
    }
    const body = req.body || {};
    const id = String(body.id || '').trim();
    const action = String(body.action || '').trim();
    if (!/^prop-[a-z0-9-]+$/.test(id) || (action !== 'approve' && action !== 'reject')) {
      res.status(400).json({ error: 'مقترح مش معروف' });
      return;
    }
    const { proposal } = await readProposal(id);
    if (proposal.status !== 'draft') {
      res.status(400).json({ error: 'المقترح ده اتقرر فيه خلاص: ' + proposal.status });
      return;
    }

    if (action === 'reject') {
      proposal.status = 'rejected';
      proposal.decidedAt = new Date().toISOString();
      await saveProposal(id, proposal);
      res.status(200).json({ id: id, status: 'rejected' });
      return;
    }

    // approve: bundle + catalog entry, then re-run the contract on the result
    const catalog = await readCatalog();
    const entry = Object.assign({}, proposal.module, { bundle: true, proposedFrom: proposal.source });
    const problems = checkContract([{ id: entry.id }], { modules: catalog.modules.concat([entry]) }).problems;
    if (problems.length) {
      res.status(400).json({ error: problems.join(' / '), contract: true });
      return;
    }
    await putFile(OWNER + '/' + TEMPLATE, 'modules/' + entry.id + '/meta.json',
      JSON.stringify(Object.assign({}, proposal.module, {
        source: {
          libraries: (proposal.module.dependencies || []).map(function (d) {
            return { coordinate: d.group + ':' + d.artifact };
          }),
          apis: [],
          files: ['modules/' + entry.id + '/screen.js'],
          repo: proposal.source
        }
      }), null, 2) + '\n', 'Module bundle: ' + entry.id);
    await putFile(OWNER + '/' + TEMPLATE, 'modules/' + entry.id + '/screen.js',
      proposal.screen || '', 'Module screen: ' + entry.id);
    await writeCatalog(catalog.modules.concat([entry]), catalog.sha, 'Approve proposal: ' + entry.title);

    proposal.status = 'approved';
    proposal.decidedAt = new Date().toISOString();
    await saveProposal(id, proposal);
    res.status(200).json({ id: id, status: 'approved', module: entry.id });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
