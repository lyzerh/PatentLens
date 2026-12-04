(() => {
  'use strict';

  const STORAGE_KEY = 'patentlens-pages-demo-v1';
  const claimA = 'A thermal assembly for an electronic device, comprising: a first cover comprising a first conductive layer, an insulating layer, and a second conductive layer; a second cover joined to an edge region of the first cover to define an internal cavity; a wick and a working fluid disposed in the internal cavity; and a conductive member electrically connecting the first conductive layer to the second cover.';
  const claimB = 'A heat-dissipation device, comprising: a housing; a support member disposed in the housing and defining a through opening; and a vapor chamber passing through the through opening, the vapor chamber comprising a first plate having a plurality of pillars and a first flange with a first width, a second plate having a recess and a second flange with a second width smaller than the first width, and a wick enclosed in a closed space between the first plate and the second plate.';

  const demoRecords = [
    {
      id: 'synthetic-thermal-001', publicationNumber: 'SYN-THERMAL-001',
      title: 'Layered thermal assembly with an insulated conductive bridge',
      applicant: 'Example Devices Research Ltd.',
      abstract: 'Synthetic example of a layered thermal assembly. The claim describes a cavity containing a wick and working fluid, plus an electrically conductive bridge between cover structures.',
      claim1: claimA, source: 'Synthetic example · authored for this demo',
      shortTitle: '带绝缘导电桥的均热组件',
      summary: '多层盖板围成含芯体与工作液的腔体，并通过导电件连接盖板结构。',
      tags: ['thermal assembly', 'layered cover', 'conductive bridge'],
      features: [
        { element: 'First cover and layer stack', limitation: 'The first cover includes two conductive layers with an insulating layer between them.', relation: 'The insulating layer is between the conductive layers.', evidence: 'a first cover comprising a first conductive layer, an insulating layer, and a second conductive layer' },
        { element: 'Second cover and cavity', limitation: 'The covers join at an edge region and define an internal cavity.', relation: 'The second cover is joined to the first cover at an edge region.', evidence: 'a second cover joined to an edge region of the first cover to define an internal cavity' },
        { element: 'Wick and working fluid', limitation: 'Both are disposed in the internal cavity.', relation: 'The wick and working fluid are located in the cavity.', evidence: 'a wick and a working fluid disposed in the internal cavity' },
        { element: 'Conductive member', limitation: 'The member electrically connects the first conductive layer to the second cover.', relation: 'The member electrically links the layer and cover.', evidence: 'a conductive member electrically connecting the first conductive layer to the second cover' },
      ],
    },
    {
      id: 'synthetic-thermal-002', publicationNumber: 'SYN-THERMAL-002',
      title: 'Vapor chamber routed through a support opening',
      applicant: 'Example Thermal Systems Inc.',
      abstract: 'Synthetic example of a device in which a support member has an opening traversed by a vapor chamber. The claim also specifies plate features, flange widths, and an enclosed wick.',
      claim1: claimB, source: 'Synthetic example · authored for this demo',
      shortTitle: '穿过支撑开口的均热板',
      summary: '均热板穿过支撑件开口；两板的凸柱、凹部、凸缘宽度及封闭芯体空间共同限定结构。',
      tags: ['vapor chamber', 'support opening', 'flange width'],
      features: [
        { element: 'Housing and support member', limitation: 'The support member is disposed in the housing and defines a through opening.', relation: 'The support member is inside the housing.', evidence: 'a support member disposed in the housing and defining a through opening' },
        { element: 'Vapor chamber placement', limitation: 'The vapor chamber passes through the support member opening.', relation: 'The vapor chamber extends through the opening.', evidence: 'a vapor chamber passing through the through opening' },
        { element: 'First plate', limitation: 'The first plate has multiple pillars and a first flange with a first width.', relation: 'Pillars are part of the first plate portion.', evidence: 'a first plate having a plurality of pillars and a first flange with a first width' },
        { element: 'Second plate and flange', limitation: 'The second flange width is smaller than the first flange width.', relation: 'The first and second flange widths are compared.', evidence: 'a second plate having a recess and a second flange with a second width smaller than the first width' },
        { element: 'Wick and closed space', limitation: 'The wick is enclosed in the space between the first and second plates.', relation: 'The plates define the closed space containing the wick.', evidence: 'a wick enclosed in a closed space between the first plate and the second plate' },
      ],
    },
  ];

  const words = {
    zh: {
      nav: ['工作台', '专利资料库', '技术解析', '技术检索', '专利比较', '研究集合'],
      viewNames: { workspace: '专利技术研究工作台', library: '专利资料库', features: 'Claim 1 技术解析', search: '技术检索', compare: '双专利比较', collections: '研究集合' },
      homeTitle: 'PatentLens 专利技术研究工作台', homeSub: '从专利资料整理，到 Claim 特征核查、技术检索、人工比较与研究导出。',
      demo: '浏览器演示 · Synthetic 合成专利 · 数据保存在当前浏览器，不会上传。此 Pages 演示不连接 PatentLens 服务端，也不运行 Rules、Grok 或 EPO 请求。',
      steps: ['资料库', '技术解析', '技术检索', '人工比较', '研究集合'],
      start: '开始使用演示', go: '打开', count: '篇示例专利', patents: '专利记录', collections: '研究集合', notes: '人工比较记录',
      homeLead: '这是可操作的浏览器演示。用合成 Claim 查看特征与原文证据，完成人工比较并导出集合。',
      noNetwork: '数据仅存于此浏览器；清除此浏览器存储会清除演示修改。请勿输入保密专利文本。',
      libraryTitle: '浏览与整理专利', libraryHelp: '示例记录和你在本演示中新建的记录均只保存在本机浏览器。',
      searchPlaceholder: '按公开号、标题、摘要、标签或 Claim 搜索', newRecord: '新增 Synthetic 记录', newRecordHelp: '用于试用本地演示，不会上传。公开号须以 SYN- 开头。',
      pub: '公开号', title: '正式标题（演示资料）', applicant: '申请人', abstract: '摘要', claim: 'Claim 1 原文', save: '保存', cancel: '取消', view: '查看详情', setA: '设为 A', setB: '设为 B', addCollection: '加入所选集合',
      internal: '内部研究资料（人工）', shortTitle: '内部技术名称', summary: '内部简介（最多 80 字）', tags: '技术标签（逗号分隔）', saveSummary: '保存人工资料', editNote: '演示中的人工整理内容；不代表专利事实已核验。', source: '资料来源', claimMissing: '没有 Claim 1；本演示不会自动解析此记录。',
      featureTitle: '查看预置结构化候选', featureHelp: '以下是随演示编写的 Synthetic 示例字段，不是在线运行的 Rules / Grok 结果。点击特征可在原文中定位对应片段。', selectPatent: '选择示例专利', object: '技术要素', limitation: '限定', relation: '关系', evidence: '原文证据（逐字）',
      searchTitle: '检索演示专利', searchHelp: '检索标题、摘要、Claim 原文及预置结构化字段。命中只表示文本候选，不表示技术语义确认。', noResults: '没有匹配的示例记录。', textHit: '原文文本命中', fieldHit: '结构化字段命中',
      compareTitle: '人工记录技术差异', compareHelp: '并排核对双方 Claim 1。差异备注和引文只作为人工研究记录，不自动判断等同、侵权或 FTO。', patentA: '专利 A', patentB: '专利 B', difference: '技术差异或待核查事项', quoteA: 'A 侧逐字引文', quoteB: 'B 侧逐字引文', collection: '保存至研究集合', chooseCollection: '请选择集合', choosePatent: '请选择专利', saveNote: '验证引文并保存', exactError: '两侧引文必须分别是所选 Claim 1 中连续、逐字出现的原文。', saved: '研究记录已保存在当前浏览器。',
      collectionsTitle: '整理与导出研究', collectionName: '集合名称', description: '研究说明（可选）', createCollection: '创建集合', noCollection: '尚无集合。创建集合后可从资料库加入专利。', rename: '重命名', delete: '删除集合', remove: '移除', exportMd: '下载 Markdown', exportJson: '下载 JSON', members: '集合成员', notesIn: '人工比较记录', emptyMembers: '暂无成员。可从资料库将专利加入当前集合。', addFromLibrary: '加入：', confirmDelete: '确定删除此演示集合？仅删除浏览器内演示组织数据。', duplicateName: '已有同名集合。', invalidName: '请输入 1–80 字的集合名称。',
      reset: '重置演示', resetConfirm: '将恢复两篇 Synthetic 示例并清除本浏览器中的演示集合和编辑。继续？', resetDone: '演示数据已重置。', savedLocally: '已保存在当前浏览器', empty: '无', notParsed: '未解析', manual: '人工填写', downloads: '导出文件',
      footer: '公开静态托管说明：GitHub Pages 不运行 PatentLens 的 Node 服务端。此交互演示只使用合成样本和浏览器本地存储；正式资料库、私有数据、EPO 导入及付费 AI 仍需受控的服务端环境。', close: '关闭',
    },
    en: {
      nav: ['Workspace', 'Patent library', 'Claim review', 'Feature search', 'Compare', 'Collections'],
      viewNames: { workspace: 'Patent research workspace', library: 'Patent library', features: 'Claim 1 feature review', search: 'Feature search', compare: 'Compare patents', collections: 'Research collections' },
      homeTitle: 'PatentLens Patent Research Workspace', homeSub: 'Organize patent records, review Claim features, search, compare manually, and export research.',
      demo: 'Browser demo · Synthetic patents · Data stays in this browser and is not uploaded. This Pages demo does not connect to the PatentLens server or run Rules, Grok, or EPO requests.',
      steps: ['Library', 'Claim review', 'Search', 'Manual comparison', 'Collections'],
      start: 'Start the demo', go: 'Open', count: 'sample patents', patents: 'Patent records', collections: 'Collections', notes: 'Manual comparison notes',
      homeLead: 'This is an interactive browser demo. Review synthetic claims and evidence, write a manual comparison, and export a collection.',
      noNetwork: 'Data is stored only in this browser; clearing browser storage removes demo edits. Do not enter confidential patent text.',
      libraryTitle: 'Browse and organize patents', libraryHelp: 'Seeded samples and records you create here remain in this browser only.',
      searchPlaceholder: 'Search publication number, title, abstract, tags, or Claim', newRecord: 'Add synthetic record', newRecordHelp: 'For local demo use only. Publication number must start with SYN-.',
      pub: 'Publication number', title: 'Formal title (demo record)', applicant: 'Applicant', abstract: 'Abstract', claim: 'Claim 1 text', save: 'Save', cancel: 'Cancel', view: 'Details', setA: 'Set as A', setB: 'Set as B', addCollection: 'Add to selected collection',
      internal: 'Internal research notes (manual)', shortTitle: 'Internal technical name', summary: 'Internal summary (max 80 chars)', tags: 'Technology tags (comma separated)', saveSummary: 'Save manual notes', editNote: 'Demo notes are not verified patent facts.', source: 'Record source', claimMissing: 'No Claim 1. This demo does not parse this record automatically.',
      featureTitle: 'Review preset structured candidates', featureHelp: 'These synthetic fields are authored for the demo; they are not live Rules or Grok output. Select a feature to locate its verbatim passage in the claim.', selectPatent: 'Select sample patent', object: 'Element', limitation: 'Limitation', relation: 'Relationship', evidence: 'Verbatim evidence',
      searchTitle: 'Search demo patents', searchHelp: 'Search titles, abstracts, claim text and preset structured fields. A hit is a text candidate, not a confirmed semantic match.', noResults: 'No sample records match.', textHit: 'Source text match', fieldHit: 'Structured field match',
      compareTitle: 'Record a manual technical difference', compareHelp: 'Review both Claim 1 texts side by side. Notes and quotations are manual research records, not an equivalence, infringement, or FTO decision.', patentA: 'Patent A', patentB: 'Patent B', difference: 'Technical difference or question to review', quoteA: 'Verbatim quotation from A', quoteB: 'Verbatim quotation from B', collection: 'Save to collection', chooseCollection: 'Choose a collection', choosePatent: 'Choose a patent', saveNote: 'Validate quotations and save', exactError: 'Each quotation must appear verbatim and contiguously in its selected Claim 1.', saved: 'Research note saved in this browser.',
      collectionsTitle: 'Organize and export research', collectionName: 'Collection name', description: 'Research note (optional)', createCollection: 'Create collection', noCollection: 'No collection yet. Create one, then add patents from the library.', rename: 'Rename', delete: 'Delete collection', remove: 'Remove', exportMd: 'Download Markdown', exportJson: 'Download JSON', members: 'Members', notesIn: 'Manual comparison notes', emptyMembers: 'No members yet. Add patents to the selected collection from the library.', addFromLibrary: 'Add: ', confirmDelete: 'Delete this demo collection? Only browser demo organization data will be removed.', duplicateName: 'A collection with this name already exists.', invalidName: 'Enter a collection name from 1 to 80 characters.',
      reset: 'Reset demo', resetConfirm: 'Restore the two synthetic samples and clear this browser demo’s collections and edits?', resetDone: 'Demo data reset.', savedLocally: 'Saved in this browser', empty: 'None', notParsed: 'Not parsed', manual: 'Manual entry', downloads: 'Export files',
      footer: 'Static hosting note: GitHub Pages does not run the PatentLens Node server. This interactive demo uses synthetic samples and browser storage only. The full registry, private data, EPO import, and paid AI require a controlled server environment.', close: 'Close',
    },
  };

  const freshState = () => ({ version: 1, records: structuredClone(demoRecords), collections: [], selectedPatent: demoRecords[0].id, compareA: demoRecords[0].id, compareB: demoRecords[1].id, activeCollection: '', lang: 'zh' });
  let state;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    state = stored?.version === 1 && Array.isArray(stored.records) && Array.isArray(stored.collections) ? { ...freshState(), ...stored } : freshState();
  } catch { state = freshState(); }
  let toastTimer;
  const app = document.getElementById('app');
  const text = (key) => words[state.lang][key] ?? key;
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const record = (id) => state.records.find((item) => item.id === id);
  const activeCollection = () => state.collections.find((item) => item.id === state.activeCollection);
  const persist = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
    catch { notify(state.lang === 'zh' ? '浏览器存储不可用，修改未保存。' : 'Browser storage is unavailable; changes were not saved.', true); return false; }
  };
  const notify = (message, error = false) => {
    clearTimeout(toastTimer);
    const old = document.querySelector('.notice');
    old?.remove();
    const el = document.createElement('div'); el.className = `notice${error ? ' error' : ''}`; el.role = 'status'; el.textContent = message; document.body.append(el);
    toastTimer = setTimeout(() => el.remove(), 3600);
  };
  const change = (fn) => { fn(state); persist(); render(); };
  const patentOptionLabel = (item) => state.lang === 'zh' ? (item.shortTitle || item.title) : item.title;
  const selectOptions = (selected, includeEmpty = false) => `${includeEmpty ? `<option value="">${esc(text('choosePatent'))}</option>` : ''}${state.records.map((item) => `<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(item.publicationNumber)} · ${esc(patentOptionLabel(item))}</option>`).join('')}`;
  const collectionOptions = (selected) => `<option value="">${esc(text('chooseCollection'))}</option>${state.collections.map((item) => `<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}`;
  const heading = (title, description, tail = '') => `<div class="page-heading"><div><h2>${esc(title)}</h2><p>${esc(description)}</p></div>${tail}</div>`;
  const stepBar = () => `<ol class="steps">${text('steps').map((label, i) => `<li><span class="step-num">0${i + 1}</span>${esc(label)}</li>`).join('')}</ol>`;
  const patentCard = (p) => `<article class="patent-card"><span class="badge synthetic">Synthetic</span><div class="patent-number">${esc(p.publicationNumber)}</div><h3>${esc(p.title)}</h3><div class="patent-meta"><span>${esc(p.applicant || text('empty'))}</span><span>${p.features?.length ? `${p.features.length} ${state.lang === 'zh' ? '项预置特征' : 'preset features'}` : text('notParsed')}</span></div><p>${esc(p.abstract || (state.lang === 'zh' ? '未提供摘要' : 'Abstract not provided'))}</p><div class="tag-list">${(p.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</div><div class="actions"><button class="button secondary small" data-action="open-record" data-id="${esc(p.id)}">${esc(text('view'))}</button><button class="button secondary small" data-action="compare-side" data-side="A" data-id="${esc(p.id)}">${esc(text('setA'))}</button><button class="button secondary small" data-action="compare-side" data-side="B" data-id="${esc(p.id)}">${esc(text('setB'))}</button><button class="button secondary small" data-action="add-member" data-id="${esc(p.id)}">${esc(text('addCollection'))}</button></div></article>`;
  const internalFields = (p) => `<section class="panel"><h2>${esc(text('internal'))}</h2><p class="subtle">${esc(text('editNote'))}</p><form id="summary-form" data-id="${esc(p.id)}"><div class="field"><label for="short-title">${esc(text('shortTitle'))}</label><input id="short-title" name="shortTitle" maxlength="20" value="${esc(p.shortTitle || '')}"></div><div class="field"><label for="summary">${esc(text('summary'))}</label><textarea id="summary" name="summary" maxlength="80">${esc(p.summary || '')}</textarea></div><div class="field"><label for="tags">${esc(text('tags'))}</label><input id="tags" name="tags" value="${esc((p.tags || []).join(', '))}"></div><button class="button" type="submit">${esc(text('saveSummary'))}</button></form></section>`;

  function viewWorkspace() {
    return `<section class="hero"><p class="eyebrow">PATENTLENS / BROWSER DEMO</p><h1>${esc(text('homeTitle'))}</h1><p class="hero-copy">${esc(text('homeSub'))}</p></section>${stepBar()}<p class="subtle">${esc(text('homeLead'))}</p><section class="panel"><div class="page-heading"><div><h2>${esc(text('libraryTitle'))}</h2><p>${esc(text('libraryHelp'))}</p></div><span class="count-pill">${state.records.length} ${esc(text('count'))}</span></div><div class="card-grid">${state.records.slice(0, 2).map(patentCard).join('')}</div><div class="actions" style="margin-top:16px"><button class="button" data-action="navigate" data-view="library">${esc(text('start'))}</button><button class="button secondary" data-action="navigate" data-view="compare">${esc(text('nav')[4])}</button></div></section><div class="grid-2"><section class="panel"><h2>${esc(text('patents'))}</h2><p class="hero-copy">${state.records.length}</p><button class="button secondary" data-action="navigate" data-view="library">${esc(text('nav')[1])}</button></section><section class="panel"><h2>${esc(text('collections'))}</h2><p class="hero-copy">${state.collections.length}</p><button class="button secondary" data-action="navigate" data-view="collections">${esc(text('nav')[5])}</button></section></div>`;
  }

  function viewLibrary() {
    const p = record(state.selectedPatent) || state.records[0];
    return `${heading(text('libraryTitle'), text('libraryHelp'), `<span class="count-pill">${state.records.length} ${esc(text('count'))}</span>`)}<section class="panel"><div class="toolbar"><input id="library-search" type="search" placeholder="${esc(text('searchPlaceholder'))}" aria-label="${esc(text('searchPlaceholder'))}"><button class="button secondary" data-action="toggle-new">${esc(text('newRecord'))}</button></div><div id="library-results" class="card-grid">${state.records.map(patentCard).join('')}</div><form id="new-record-form" class="panel" hidden><h2>${esc(text('newRecord'))}</h2><p class="subtle">${esc(text('newRecordHelp'))}</p><div class="grid-2"><div class="field"><label>${esc(text('pub'))}</label><input name="publicationNumber" required pattern="SYN-[A-Za-z0-9-]{3,40}" placeholder="SYN-EXAMPLE-003"></div><div class="field"><label>${esc(text('title'))}</label><input name="title" required maxlength="180"></div></div><div class="field"><label>${esc(text('applicant'))}</label><input name="applicant" maxlength="140"></div><div class="field"><label>${esc(text('abstract'))}</label><textarea name="abstract" maxlength="1200"></textarea></div><div class="field"><label>${esc(text('claim'))}</label><textarea name="claim1" required maxlength="5000"></textarea></div><div class="actions"><button class="button" type="submit">${esc(text('save'))}</button><button class="button secondary" type="button" data-action="toggle-new">${esc(text('cancel'))}</button></div></form></section><section class="panel"><div class="patent-number">${esc(p.publicationNumber)}</div><h2>${esc(p.title)}</h2><p class="subtle">${esc(text('applicant'))}: ${esc(p.applicant || text('empty'))} · ${esc(text('source'))}: ${esc(p.source || 'Synthetic')}</p><div class="detail-box"><h3>${esc(text('abstract'))}</h3><p class="subtle">${esc(p.abstract || (state.lang === 'zh' ? '未提供' : 'Not provided'))}</p><h3>${esc(text('claim'))}</h3>${p.claim1 ? `<p class="claim">${esc(p.claim1)}</p>` : `<div class="empty">${esc(text('claimMissing'))}</div>`}</div></section>${internalFields(p)}`;
  }

  function viewFeatures() {
    const p = record(state.selectedPatent) || state.records[0];
    const featureRows = (p.features || []).map((f, i) => `<article class="feature-item"><button data-action="highlight" data-index="${i}">${esc(f.element)}</button><p><strong>${esc(text('limitation'))}:</strong> ${esc(f.limitation)}</p><p><strong>${esc(text('relation'))}:</strong> ${esc(f.relation)}</p><p class="evidence">${esc(f.evidence)}</p></article>`).join('');
    const highlighted = state.highlightIndex >= 0 ? p.features?.[state.highlightIndex]?.evidence : '';
    return `${heading(text('featureTitle'), text('featureHelp'))}<section class="panel"><div class="field"><label for="feature-patent">${esc(text('selectPatent'))}</label><select id="feature-patent">${selectOptions(p.id)}</select></div><span class="badge synthetic">Synthetic preset · ${esc(text('notParsed')) === 'Not parsed' ? 'sample fields' : '预置示例字段'}</span><div class="grid-2" style="margin-top:16px"><div><h3>${esc(text('claim'))}</h3>${p.claim1 ? `<p class="claim" id="claim-view">${highlighted ? esc(p.claim1).replace(esc(highlighted), `<mark>${esc(highlighted)}</mark>`) : esc(p.claim1)}</p>` : `<div class="empty">${esc(text('claimMissing'))}</div>`}</div><div><h3>${esc(text('object'))} / ${esc(text('limitation'))} / ${esc(text('relation'))}</h3><div class="feature-list">${featureRows || `<div class="empty">${esc(text('notParsed'))} · ${esc(text('claimMissing'))}</div>`}</div></div></div></section>`;
  }

  function viewSearch() {
    return `${heading(text('searchTitle'), text('searchHelp'))}<section class="panel"><div class="field"><label for="feature-search">${esc(text('searchTitle'))}</label><input id="feature-search" type="search" placeholder="${esc(text('searchPlaceholder'))}" value="${esc(state.query || '')}"></div><div id="search-results" class="search-results">${searchResults(state.query || '')}</div></section>`;
  }
  function searchResults(query) {
    const q = query.trim().toLocaleLowerCase();
    const matches = state.records.map((p) => {
      const structuredText = (p.features || []).map((f) => `${f.element} ${f.limitation} ${f.relation}`).join(' ').toLocaleLowerCase();
      const prose = `${p.publicationNumber} ${p.title} ${p.abstract} ${p.claim1} ${(p.tags || []).join(' ')}`.toLocaleLowerCase();
      const fieldHit = !!q && structuredText.includes(q);
      const textHit = !q || prose.includes(q);
      return { p, fieldHit, textHit };
    }).filter((item) => !q || item.fieldHit || item.textHit);
    if (!matches.length) return `<div class="empty">${esc(text('noResults'))}</div>`;
    return matches.map(({p, fieldHit, textHit}) => `<article class="result-card"><div><span class="patent-number">${esc(p.publicationNumber)}</span><h3>${esc(p.title)}</h3><div class="patent-meta">${fieldHit ? `<span class="match-type">${esc(text('fieldHit'))}</span>` : ''}${textHit ? `<span class="match-type">${esc(text('textHit'))}</span>` : ''}</div></div><div><p>${esc(p.abstract)}</p><div class="actions"><button class="button secondary small" data-action="select-feature-record" data-id="${esc(p.id)}">${esc(text('nav')[2])}</button><button class="button secondary small" data-action="compare-side" data-side="A" data-id="${esc(p.id)}">${esc(text('setA'))}</button><button class="button secondary small" data-action="compare-side" data-side="B" data-id="${esc(p.id)}">${esc(text('setB'))}</button></div></div></article>`).join('');
  }

  function viewCompare() {
    const a = record(state.compareA) || state.records[0], b = record(state.compareB) || state.records[1] || state.records[0];
    const selected = activeCollection();
    const quote = (value) => value ? `<p class="evidence">${esc(value)}</p>` : '';
    const notes = state.collections.flatMap((collection) => (collection.notes || []).map((n) => ({...n, collection: collection.name}))).filter((n) => n.aId === a.id && n.bId === b.id);
    return `${heading(text('compareTitle'), text('compareHelp'))}<section class="panel"><div class="grid-2"><div class="field"><label for="compare-a">${esc(text('patentA'))}</label><select id="compare-a">${selectOptions(a.id)}</select></div><div class="field"><label for="compare-b">${esc(text('patentB'))}</label><select id="compare-b">${selectOptions(b.id)}</select></div></div><div class="compare-grid"><article class="compare-column"><span class="patent-number">${esc(a.publicationNumber)}</span><h3>${esc(a.title)}</h3><h4>${esc(text('claim'))}</h4><p class="claim">${esc(a.claim1 || text('claimMissing'))}</p></article><article class="compare-column"><span class="patent-number">${esc(b.publicationNumber)}</span><h3>${esc(b.title)}</h3><h4>${esc(text('claim'))}</h4><p class="claim">${esc(b.claim1 || text('claimMissing'))}</p></article></div><form id="compare-form" style="margin-top:22px"><div class="field"><label for="note-text">${esc(text('difference'))}</label><textarea id="note-text" name="difference" required maxlength="1500"></textarea></div><div class="grid-2"><div class="field"><label for="quote-a">${esc(text('quoteA'))}</label><textarea id="quote-a" name="quoteA" required></textarea></div><div class="field"><label for="quote-b">${esc(text('quoteB'))}</label><textarea id="quote-b" name="quoteB" required></textarea></div></div><div class="field"><label for="note-collection">${esc(text('collection'))}</label><select id="note-collection" name="collectionId" required>${collectionOptions(selected?.id || '')}</select></div><button class="button" type="submit">${esc(text('saveNote'))}</button></form></section><section class="panel"><h2>${esc(text('notesIn'))}</h2>${notes.length ? notes.map((n) => `<article class="note-item"><span class="badge">${esc(n.collection)}</span><p>${esc(n.difference)}</p><div class="grid-2"><div><strong>${esc(a.publicationNumber)}</strong>${quote(n.quoteA)}</div><div><strong>${esc(b.publicationNumber)}</strong>${quote(n.quoteB)}</div></div></article>`).join('') : `<div class="empty">${esc(text('empty'))}</div>`}</section>`;
  }

  function viewCollections() {
    const c = activeCollection();
    const members = c ? c.members.map(record).filter(Boolean) : [];
    const selectable = state.records.filter((p) => !c?.members.includes(p.id));
    return `${heading(text('collectionsTitle'), text('noNetwork'))}<section class="panel"><form id="collection-form"><div class="grid-2"><div class="field"><label for="collection-name">${esc(text('collectionName'))}</label><input id="collection-name" name="name" maxlength="80" required></div><div class="field"><label for="collection-description">${esc(text('description'))}</label><input id="collection-description" name="description" maxlength="240"></div></div><button class="button" type="submit">${esc(text('createCollection'))}</button></form></section>${state.collections.length ? `<section class="panel"><div class="field"><label for="active-collection">${esc(text('collections'))}</label><select id="active-collection">${state.collections.map(x => `<option value="${esc(x.id)}" ${x.id === c?.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>${c ? `<form id="rename-form" data-id="${esc(c.id)}" class="grid-2"><div class="field"><label for="rename-name">${esc(text('rename'))}</label><input id="rename-name" name="name" value="${esc(c.name)}" maxlength="80" required></div><div class="field"><label for="rename-description">${esc(text('description'))}</label><input id="rename-description" name="description" value="${esc(c.description || '')}" maxlength="240"></div><div class="actions"><button class="button secondary" type="submit">${esc(text('save'))}</button><button class="button danger" type="button" data-action="delete-collection" data-id="${esc(c.id)}">${esc(text('delete'))}</button></div></form><p class="subtle">${esc(c.description || '')}</p><div class="toolbar"><label for="add-member-select">${esc(text('addFromLibrary'))}</label><select id="add-member-select"><option value="">${esc(text('choosePatent'))}</option>${selectable.map(p => `<option value="${esc(p.id)}">${esc(p.publicationNumber)} · ${esc(p.title)}</option>`).join('')}</select><button class="button secondary" data-action="add-selected-member">${esc(text('addCollection'))}</button><button class="button secondary" data-action="export-md" data-id="${esc(c.id)}">${esc(text('exportMd'))}</button><button class="button secondary" data-action="export-json" data-id="${esc(c.id)}">${esc(text('exportJson'))}</button></div><h3>${esc(text('members'))} (${members.length})</h3>${members.length ? `<div class="card-grid">${members.map(p => `<article class="patent-card"><span class="patent-number">${esc(p.publicationNumber)}</span><h3>${esc(p.title)}</h3><button class="button danger small" data-action="remove-member" data-id="${esc(p.id)}">${esc(text('remove'))}</button></article>`).join('')}</div>` : `<div class="empty">${esc(text('emptyMembers'))}</div>`}<h3 style="margin-top:20px">${esc(text('notesIn'))}</h3>${c.notes?.length ? c.notes.map(n => `<article class="note-item"><p><strong>${esc(record(n.aId)?.publicationNumber || '')} ↔ ${esc(record(n.bId)?.publicationNumber || '')}</strong></p><p>${esc(n.difference)}</p><div class="grid-2"><div>${esc(n.quoteA)}</div><div>${esc(n.quoteB)}</div></div></article>`).join('') : `<div class="empty">${esc(text('empty'))}</div>`}` : ''}</section>` : `<section class="panel"><div class="empty">${esc(text('noCollection'))}</div></section>`}`;
  }

  function render() {
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    document.title = text('homeTitle');
    const labels = text('nav');
    const views = { workspace: viewWorkspace, library: viewLibrary, features: viewFeatures, search: viewSearch, compare: viewCompare, collections: viewCollections };
    app.innerHTML = `<header class="topbar"><a class="brand" href="#workspace" data-action="navigate" data-view="workspace">PatentLens</a><nav class="topnav" aria-label="${state.lang === 'zh' ? '主导航' : 'Main navigation'}">${Object.keys(views).map((view, i) => `<button type="button" data-action="navigate" data-view="${view}" aria-current="${state.active === view ? 'page' : 'false'}">${esc(labels[i])}</button>`).join('')}</nav><div class="top-actions"><button type="button" data-action="language" data-lang="zh" aria-pressed="${state.lang === 'zh'}">中文</button><button type="button" data-action="language" data-lang="en" aria-pressed="${state.lang === 'en'}">EN</button><button type="button" data-action="reset">${esc(text('reset'))}</button></div></header><main id="main" class="shell"><div class="demo-banner"><strong>${state.lang === 'zh' ? 'SYNTHETIC' : 'SYNTHETIC'}</strong><span>${esc(text('demo'))}</span></div>${views[state.active]?.() || viewWorkspace()}<p class="footer-note">${esc(text('footer'))}</p></main>`;
  }

  function download(filename, mime, content) {
    const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function exportCollection(id, format) {
    const c = state.collections.find((item) => item.id === id); if (!c) return;
    const items = c.members.map(record).filter(Boolean);
    const payload = { collection: { id: c.id, name: c.name, description: c.description, updatedAt: c.updatedAt }, patents: items.map(({id:recordId, publicationNumber, title, applicant, shortTitle, summary, tags, source, claim1, features}) => ({recordId, publicationNumber, title, applicant, shortTitle, summary, tags, source, claim1, features})), manualComparisons: c.notes || [], generatedAt: new Date().toISOString(), dataType: 'Synthetic browser demo' };
    if (format === 'json') download(`${slug(c.name)}.json`, 'application/json', JSON.stringify(payload, null, 2));
    else {
      const lines = [`# ${c.name}`, '', `> ${c.description || ''}`, '', `> PatentLens browser demo · Synthetic data · ${new Date().toLocaleString()}`, '', '## Patents', ''];
      for (const p of items) lines.push(`### ${p.publicationNumber} — ${p.title}`, '', `- Applicant: ${p.applicant || ''}`, `- Internal name: ${p.shortTitle || ''}`, `- Summary: ${p.summary || ''}`, `- Tags: ${(p.tags || []).join(', ')}`, '', '#### Claim 1', '', `> ${p.claim1 || ''}`, '');
      lines.push('## Manual comparison notes', '');
      for (const n of c.notes || []) lines.push(`### ${record(n.aId)?.publicationNumber || n.aId} ↔ ${record(n.bId)?.publicationNumber || n.bId}`, '', n.difference, '', `A evidence: “${n.quoteA}”`, '', `B evidence: “${n.quoteB}”`, '');
      lines.push('---', '', 'Synthetic demo export. Manual notes are not independently verified.');
      download(`${slug(c.name)}.md`, 'text/markdown', lines.join('\n'));
    }
    notify(state.lang === 'zh' ? '已生成下载文件。' : 'Download file generated.');
  }
  const slug = (value) => String(value || 'patentlens-research').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'patentlens-research';

  app.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]'); if (!button) return;
    const { action, id, view, side, lang } = button.dataset;
    if (action === 'navigate') change(s => { s.active = view; s.highlightIndex = -1; });
    else if (action === 'language') change(s => { s.lang = lang; });
    else if (action === 'reset') { if (window.confirm(text('resetConfirm'))) { const prevLang = state.lang; localStorage.removeItem(STORAGE_KEY); state = { ...freshState(), lang: prevLang }; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); notify(text('resetDone')); } }
    else if (action === 'open-record') change(s => { s.selectedPatent = id; s.active = 'library'; });
    else if (action === 'select-feature-record') change(s => { s.selectedPatent = id; s.active = 'features'; s.highlightIndex = -1; });
    else if (action === 'compare-side') change(s => { if (side === 'A') s.compareA = id; else s.compareB = id; s.active = 'compare'; });
    else if (action === 'highlight') { state.highlightIndex = Number(button.dataset.index); render(); document.querySelector('#claim-view')?.scrollIntoView({behavior: 'smooth', block: 'center'}); }
    else if (action === 'toggle-new') { const form = document.getElementById('new-record-form'); if (form) form.hidden = !form.hidden; }
    else if (action === 'add-member') { const c = activeCollection(); if (!c) return notify(state.lang === 'zh' ? '请先在研究集合中创建并选择集合。' : 'Create and select a collection first.', true); if (c.members.includes(id)) return notify(state.lang === 'zh' ? '该专利已在集合中。' : 'Patent is already in this collection.', true); change(s => { const target = s.collections.find(x => x.id === c.id); target.members.push(id); target.updatedAt = new Date().toISOString(); }); }
    else if (action === 'add-selected-member') { const select = document.getElementById('add-member-select'); if (!select?.value) return notify(text('choosePatent'), true); const c = activeCollection(); if (!c) return; const memberId = select.value; change(s => { const target = s.collections.find(x => x.id === c.id); if (target && !target.members.includes(memberId)) { target.members.push(memberId); target.updatedAt = new Date().toISOString(); } }); }
    else if (action === 'remove-member') { const c = activeCollection(); if (c) change(s => { const target = s.collections.find(x => x.id === c.id); target.members = target.members.filter(x => x !== id); target.updatedAt = new Date().toISOString(); }); }
    else if (action === 'delete-collection') { const c = state.collections.find(x => x.id === id); if (c && window.confirm(text('confirmDelete'))) change(s => { s.collections = s.collections.filter(x => x.id !== id); s.activeCollection = s.collections[0]?.id || ''; }); }
    else if (action === 'export-md' || action === 'export-json') exportCollection(id, action === 'export-json' ? 'json' : 'md');
  });

  app.addEventListener('change', (event) => {
    if (event.target.id === 'feature-patent') change(s => { s.selectedPatent = event.target.value; s.highlightIndex = -1; });
    else if (event.target.id === 'compare-a') change(s => { s.compareA = event.target.value; });
    else if (event.target.id === 'compare-b') change(s => { s.compareB = event.target.value; });
    else if (event.target.id === 'active-collection') change(s => { s.activeCollection = event.target.value; });
  });
  app.addEventListener('input', (event) => {
    if (event.target.id === 'library-search') {
      const q = event.target.value.toLocaleLowerCase().trim(); const results = document.getElementById('library-results');
      if (results) results.innerHTML = state.records.filter(p => `${p.publicationNumber} ${p.title} ${p.applicant} ${p.abstract} ${(p.tags || []).join(' ')}`.toLocaleLowerCase().includes(q)).map(patentCard).join('') || `<div class="empty">${esc(text('noResults'))}</div>`;
    }
    if (event.target.id === 'feature-search') { state.query = event.target.value; const results = document.getElementById('search-results'); if (results) results.innerHTML = searchResults(state.query); }
  });
  app.addEventListener('submit', (event) => {
    event.preventDefault(); const form = event.target; const values = Object.fromEntries(new FormData(form));
    if (form.id === 'new-record-form') {
      const publicationNumber = String(values.publicationNumber || '').trim().toUpperCase();
      if (!/^SYN-[A-Z0-9-]{3,40}$/.test(publicationNumber)) return notify(state.lang === 'zh' ? '公开号必须是 SYN- 开头的合成编号。' : 'Publication number must be a synthetic SYN- identifier.', true);
      if (state.records.some(p => p.publicationNumber.toUpperCase() === publicationNumber)) return notify(state.lang === 'zh' ? '该公开号已存在。' : 'That publication number already exists.', true);
      const p = { id: `synthetic-${crypto.randomUUID()}`, publicationNumber, title: String(values.title).trim(), applicant: String(values.applicant || '').trim(), abstract: String(values.abstract || '').trim(), claim1: String(values.claim1 || '').trim(), source: 'Synthetic · user-entered in this browser', shortTitle: '', summary: '', tags: [], features: [] };
      if (!p.title || !p.claim1) return notify(state.lang === 'zh' ? '标题和 Claim 1 不能为空。' : 'Title and Claim 1 are required.', true);
      change(s => { s.records.push(p); s.selectedPatent = p.id; s.active = 'library'; }); notify(text('savedLocally'));
    } else if (form.id === 'summary-form') {
      const p = record(form.dataset.id), shortTitle = String(values.shortTitle || '').trim(), summary = String(values.summary || '').trim(), tags = String(values.tags || '').split(',').map(x => x.trim()).filter(Boolean);
      if (!p) return;
      if (shortTitle.length > 20 || summary.length > 80) return notify(state.lang === 'zh' ? '请将内部名称控制在 20 字、简介控制在 80 字以内。' : 'Keep the internal name within 20 characters and summary within 80.', true);
      change(s => { const target = record(form.dataset.id); target.shortTitle = shortTitle; target.summary = summary; target.tags = tags; target.summarySource = 'manual'; target.summaryUpdatedAt = new Date().toISOString(); }); notify(text('savedLocally'));
    } else if (form.id === 'collection-form') {
      const name = String(values.name || '').trim(); if (!name || name.length > 80) return notify(text('invalidName'), true); if (state.collections.some(c => c.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return notify(text('duplicateName'), true);
      const c = { id: `collection-${crypto.randomUUID()}`, name, description: String(values.description || '').trim(), members: [], notes: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      change(s => { s.collections.push(c); s.activeCollection = c.id; }); notify(text('savedLocally'));
    } else if (form.id === 'rename-form') {
      const name = String(values.name || '').trim(), targetId = form.dataset.id; if (!name || name.length > 80) return notify(text('invalidName'), true); if (state.collections.some(c => c.id !== targetId && c.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return notify(text('duplicateName'), true);
      change(s => { const c = s.collections.find(x => x.id === targetId); if (c) { c.name = name; c.description = String(values.description || '').trim(); c.updatedAt = new Date().toISOString(); } }); notify(text('savedLocally'));
    } else if (form.id === 'compare-form') {
      const a = record(state.compareA), b = record(state.compareB), c = state.collections.find(x => x.id === values.collectionId);
      if (!a || !b || a.id === b.id) return notify(state.lang === 'zh' ? '请选择两篇不同的专利。' : 'Choose two different patents.', true);
      const qa = String(values.quoteA || '').trim(), qb = String(values.quoteB || '').trim();
      if (!qa || !qb || !a.claim1.includes(qa) || !b.claim1.includes(qb)) return notify(text('exactError'), true);
      if (!c) return notify(text('chooseCollection'), true);
      const note = { id: `note-${crypto.randomUUID()}`, aId: a.id, bId: b.id, difference: String(values.difference || '').trim(), quoteA: qa, quoteB: qb, createdAt: new Date().toISOString(), source: 'manual' };
      if (!note.difference) return notify(text('exactError'), true);
      change(s => { const target = s.collections.find(x => x.id === c.id); target.notes.push(note); target.updatedAt = new Date().toISOString(); s.activeCollection = c.id; }); notify(text('saved'));
    }
  });

  if (!state.active) state.active = 'workspace';
  render();
})();
