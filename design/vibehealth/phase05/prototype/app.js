(() => {
  const params = new URLSearchParams(location.search);
  const initial = params.get('view') || document.body.dataset.view || 'today';
  const valid = ['today','rhythm','evidence','settings','quick','desktop'];
  const titles = {today:'今天的节奏',rhythm:'你的日常节奏',evidence:'科学依据',settings:'设置'};
  function setView(next) {
    const view = valid.includes(next) ? next : 'today';
    document.body.dataset.view = view;
    document.querySelectorAll('[data-view-panel]').forEach(p => { p.hidden = p.dataset.viewPanel !== view; });
    document.querySelectorAll('.nav-item[data-target]').forEach(btn => btn.classList.toggle('active', btn.dataset.target === view));
    const title = document.getElementById('page-title');
    if (title && titles[view]) title.textContent = titles[view];
    return view;
  }
  window.vibeHealthSetPrototypeView = setView;
  document.querySelectorAll('[data-target]').forEach(btn => {
    btn.addEventListener('click', () => setView(btn.dataset.target));
  });
  setView(initial);
})();
