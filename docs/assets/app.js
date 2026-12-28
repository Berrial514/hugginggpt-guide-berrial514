'use strict';

(function () {
  const byId = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  };
  const clear = (node) => {
    while (node.firstChild) node.removeChild(node.firstChild);
  };

  const STAGES = [
    { key: 'task_planning', label: '任务规划' },
    { key: 'model_selection', label: '模型选择' },
    { key: 'task_execution', label: '任务执行' },
    { key: 'response_generation', label: '响应生成' },
  ];

  const app = {
    guide: null,
    cases: [],
    quiz: [],
    activeCase: 0,
    stage: 0,
    maxStage: STAGES.length,
    playing: false,
    timer: null,
    caseButtons: [],
  };

  const quizState = { answers: new Map() };

  async function loadJson(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error(`数据加载失败：${path}`);
    return response.json();
  }

  function showDataError() {
    const node = byId('dataError');
    if (node) {
      node.textContent = '页面数据加载失败。请通过本地静态服务器或线上页面打开本页，不要直接双击 index.html。';
      node.hidden = false;
    }
    const disclaimer = byId('labDisclaimer');
    if (disclaimer) disclaimer.textContent = '交互数据未加载；请先通过本地静态服务器或线上页面打开本页。';
  }

  function renderHero(guide) {
    const meta = guide.meta || {};
    const summary = byId('heroSummary');
    if (summary && meta.summary) summary.textContent = meta.summary;
    const authors = byId('heroAuthors');
    if (authors && Array.isArray(meta.authors)) authors.textContent = meta.authors.join(' · ');
    const note = byId('heroNote');
    if (note) note.textContent = `${meta.disclaimer || ''} ${meta.usage || ''}`.trim();
  }

  function renderReadingNav(items) {
    const container = byId('readingNav');
    if (!container) return;
    clear(container);
    (items || []).forEach((item) => {
      const link = make('a', 'reading-card');
      link.href = item.href;
      link.append(
        make('span', 'reading-no', item.kicker),
        make('strong', 'reading-title', item.title),
        make('span', 'reading-text', item.description)
      );
      container.append(link);
    });
  }

  function renderProjectStrip() {
    const container = byId('projectStrip');
    if (!container) return;
    clear(container);
    const copy = make('div', 'lab-project-copy');
    copy.append(
      make('p', 'kicker', 'RULE SIMULATION'),
      make('strong', '', '四阶段流水线 · 非真实 LLM 复现'),
      make('p', '', '每个样例都展示规划、选模、执行、响应；Direct 与 Single-model 作为对照。')
    );
    const stats = make('div', 'project-stats');
    const projectStats = (app.guide.meta || {}).projectStats || [];
    projectStats.forEach((item) => {
      const box = make('div', 'project-stat');
      box.append(make('strong', '', item.value), make('span', '', item.label));
      stats.append(box);
    });
    container.append(copy, stats);
  }

  function renderPublicFacts(items) {
    const container = byId('publicFacts');
    if (!container) return;
    clear(container);
    (items || []).forEach((item) => {
      const card = make('article', 'public-fact');
      card.append(
        make('span', 'card-label', item.label),
        make('h3', '', item.title),
        make('p', '', item.text)
      );
      container.append(card);
    });
  }

  function renderLimits(items) {
    const container = byId('limitGrid');
    if (!container) return;
    clear(container);
    (items || []).forEach((item) => {
      const card = make('article', 'limit-card');
      card.append(
        make('span', 'limit-metric', item.metric),
        make('h3', '', item.title),
        make('p', '', item.text)
      );
      container.append(card);
    });
  }

  function renderSpread(guide) {
    const flow = byId('spreadFlow');
    if (flow) {
      clear(flow);
      (guide.spreadFlow || []).forEach((item) => flow.append(make('li', '', item)));
    }
    const modes = byId('spreadModes');
    if (modes) {
      clear(modes);
      (guide.spreadModes || []).forEach((item) => {
        const card = make('article', 'spread-mode');
        card.append(
          make('span', 'spread-index', item.index),
          make('h3', '', item.title),
          make('p', '', item.text)
        );
        modes.append(card);
      });
    }
  }

  function renderReferences(references, meta) {
    const container = byId('referenceGrid');
    if (container) {
      clear(container);
      (references || []).forEach((item) => {
        const card = make('article', 'reference-card');
        card.append(
          make('span', 'ref-label', item.label),
          make('h3', '', item.title),
          make('p', '', item.detail)
        );
        if (item.url) {
          const link = make('a', '', item.url);
          link.href = item.url;
          link.target = '_blank';
          link.rel = 'noreferrer';
          card.append(link);
        }
        container.append(card);
      });
    }
    const note = byId('sourceNote');
    if (note && meta && meta.sourceNote) note.textContent = meta.sourceNote;
  }

  function renderFooter(guide) {
    const meta = guide.meta || {};
    const metaNode = byId('footerMeta');
    if (metaNode) {
      metaNode.textContent = `${meta.assignment || ''} · ${meta.venueLong || meta.venue || ''} · 页面生成 ${meta.generatedAt || ''}`;
    }
    const usage = byId('footerUsage');
    if (usage) usage.textContent = `用途：${meta.usage || ''}`;
    const disclaimer = byId('footerDisclaimer');
    if (disclaimer) disclaimer.textContent = `声明：${meta.disclaimer || ''} 数据来源：${meta.sourceNote || ''}`;
    const labDisclaimer = byId('labDisclaimer');
    if (labDisclaimer) {
      labDisclaimer.textContent = `真实性边界：${meta.disclaimer || ''} 本页 Direct、Single-model 与 HuggingGPT-style 的输出均来自五个自建 mock 样例的规则执行。`;
    }
  }

  function updateQuizScore() {
    const score = byId('quizScore');
    if (!score) return;
    const total = app.quiz.length;
    const answered = quizState.answers.size;
    const correct = Array.from(quizState.answers.values()).filter(Boolean).length;
    score.textContent = `已答 ${answered} / ${total} · 答对 ${correct}`;
  }

  function renderQuiz() {
    const list = byId('quizList');
    if (!list) return;
    clear(list);
    quizState.answers = new Map();
    const total = app.quiz.length;
    app.quiz.forEach((item, quizIndex) => {
      const card = make('article', `quiz-card${total % 2 === 1 && quizIndex === total - 1 ? ' is-wide' : ''}`);
      const question = make('h3', 'quiz-question', item.question);
      const questionId = `quiz-question-${quizIndex}`;
      question.id = questionId;
      const options = make('div', 'quiz-options');
      options.setAttribute('role', 'group');
      options.setAttribute('aria-labelledby', questionId);
      const buttons = [];
      item.options.forEach((optionLabel, optionIndex) => {
        const button = make('button', 'quiz-option', `${String.fromCharCode(65 + optionIndex)}. ${optionLabel}`);
        button.type = 'button';
        button.addEventListener('click', () => {
          if (quizState.answers.has(quizIndex)) return;
          const correct = optionIndex === item.answerIndex;
          quizState.answers.set(quizIndex, correct);
          buttons.forEach((candidate, index) => {
            candidate.disabled = true;
            if (index === item.answerIndex) candidate.classList.add('is-correct');
            if (index === optionIndex && !correct) candidate.classList.add('is-wrong');
          });
          const feedback = make('p', `quiz-feedback ${correct ? 'is-correct' : 'is-wrong'}`, correct ? '回答正确。' : '回答不正确。');
          const explain = make('p', 'quiz-explain', item.explain);
          feedback.setAttribute('aria-live', 'polite');
          card.append(feedback, explain);
          updateQuizScore();
        });
        buttons.push(button);
        options.append(button);
      });
      card.append(question, options);
      list.append(card);
    });
    updateQuizScore();
  }

  function createCaseTabs() {
    const container = byId('caseTabs');
    if (!container) return;
    clear(container);
    app.caseButtons = [];
    app.cases.forEach((item, index) => {
      const button = make('button', 'case-tab');
      button.type = 'button';
      button.setAttribute('aria-pressed', index === app.activeCase ? 'true' : 'false');
      const no = make('span', 'case-tab-no', String(index + 1).padStart(2, '0'));
      const body = make('span', 'case-tab-body');
      body.append(make('strong', '', item.title), make('small', '', item.category_label));
      button.append(no, body);
      button.addEventListener('click', () => selectCase(index));
      app.caseButtons.push(button);
      container.append(button);
    });
  }

  function renderBaselineCard(container, label, kind, result) {
    if (!container) return;
    clear(container);
    container.className = `baseline-card ${result.success ? 'is-correct' : 'is-wrong'}`;
    container.append(make('span', 'method-tag', label));
    container.append(make('h3', '', kind === 'direct' ? 'Direct answer baseline' : 'Single-model baseline'));
    const badge = make('span', 'summary-badge', result.success ? '成功' : '未达预期');
    if (!result.success) badge.classList.add('is-wrong');
    container.append(badge);
    container.append(make('p', 'baseline-output', result.final_response));
    let meta = `步骤 ${result.steps} · 模型调用 ${result.model_calls} · token 估算 ${result.estimated_tokens}`;
    if (kind === 'single' && result.selected_model) {
      meta = `所选模型 ${result.selected_model.id} · ${meta}`;
    }
    container.append(make('p', 'baseline-meta', meta));
    if (result.note) container.append(make('p', 'baseline-meta', result.note));
  }

  function renderStageRail() {
    const container = byId('stageRail');
    if (!container) return;
    clear(container);
    STAGES.forEach((stage, index) => {
      const number = index + 1;
      const button = make('button', 'stage-pill');
      button.type = 'button';
      button.setAttribute('aria-label', `第 ${number} 阶段：${stage.label}`);
      if (app.stage > number) button.classList.add('is-done');
      if (app.stage === number) {
        button.classList.add('is-current');
        button.setAttribute('aria-current', 'step');
      }
      button.append(make('small', '', `STAGE 0${number}`), make('strong', '', stage.label));
      button.addEventListener('click', () => {
        stopAuto();
        app.stage = number;
        updateLab();
      });
      container.append(button);
    });
  }

  function renderStageBody() {
    const container = byId('stageBody');
    if (!container) return;
    clear(container);
    if (app.stage === 0) {
      container.append(make('p', 'stage-empty', '点击“下一步”，从任务规划开始；每一步都会显示当前阶段的输入与输出。'));
      return;
    }
    const current = app.cases[app.activeCase];
    const pipeline = current ? current.hugginggpt_style : null;
    const stage = pipeline && pipeline.stages ? pipeline.stages[app.stage - 1] : null;
    if (!stage) {
      container.append(make('p', 'stage-empty', '没有可显示的阶段数据。'));
      return;
    }
    const panel = make('div', 'stage-panel');
    panel.append(make('h4', '', stage.label), make('p', 'stage-summary', stage.summary));
    const list = make('ol', 'stage-lines');
    (stage.lines || []).forEach((line) => list.append(make('li', '', line)));
    panel.append(list);
    if (app.stage === app.maxStage) {
      const final = make('div', 'stage-final');
      final.append(make('strong', '', '最终响应：'), document.createTextNode(pipeline.final_response));
      panel.append(final);
      const badge = make('span', 'summary-badge', pipeline.success ? '达到预期' : '未达预期');
      if (!pipeline.success) badge.classList.add('is-wrong');
      panel.append(badge);
    }
    container.append(panel);
  }

  function renderCaseSummary() {
    const container = byId('caseSummary');
    if (!container) return;
    if (app.stage < app.maxStage) {
      container.hidden = true;
      clear(container);
      return;
    }
    const current = app.cases[app.activeCase];
    if (!current) return;
    clear(container);
    container.hidden = false;
    container.append(make('h3', '', '三种方法对照（规则模拟）'));
    const grid = make('div', 'summary-grid three-col');
    const entries = [
      ['Direct answer', current.direct_answer],
      ['Single-model', current.single_model],
      ['HuggingGPT-style', current.hugginggpt_style],
    ];
    entries.forEach(([label, result]) => {
      const cell = make('div', 'summary-cell');
      cell.append(
        make('span', '', label),
        make('strong', '', `${result.success ? '成功' : '失败'} · ${result.steps} 步 · ${result.model_calls} 次调用 · ${result.estimated_tokens} token 估算`)
      );
      grid.append(cell);
    });
    container.append(grid);
    const failed = entries.filter(([, result]) => !result.success).map(([label]) => label);
    container.append(
      make('p', 'summary-source', '以上均为人工规则输出，不是 ChatGPT、HuggingGPT 或 Hugging Face API 的真实结果；不能用于估计论文性能。')
    );
    container.append(
      make(
        'p',
        'summary-why',
        failed.length
          ? `本样例中未达预期：${failed.join('、')}。差异来自本页预设的规划与模型能力边界。`
          : '本样例中三种方法都达到预期；差异仍来自人工规则设计，不代表真实系统比较。'
      )
    );
  }

  function renderBaselines() {
    const current = app.cases[app.activeCase];
    if (!current) return;
    renderBaselineCard(byId('directCard'), 'DIRECT ANSWER', 'direct', current.direct_answer);
    renderBaselineCard(byId('singleCard'), 'SINGLE-MODEL', 'single', current.single_model);
  }

  function updateAutoButton() {
    const button = byId('autoPlay');
    if (!button) return;
    button.setAttribute('aria-pressed', app.playing ? 'true' : 'false');
    button.textContent = app.playing ? '暂停' : '自动播放';
  }

  function stopAuto() {
    if (app.timer) {
      window.clearInterval(app.timer);
      app.timer = null;
    }
    app.playing = false;
    updateAutoButton();
  }

  function updateLab() {
    const progress = byId('progressText');
    if (progress) progress.textContent = `阶段 ${Math.min(app.stage, app.maxStage)} / ${app.maxStage}`;
    const next = byId('nextStep');
    const prev = byId('prevStep');
    const reset = byId('resetStep');
    const auto = byId('autoPlay');
    if (next) next.disabled = app.stage >= app.maxStage;
    if (prev) prev.disabled = app.stage === 0;
    if (reset) reset.disabled = app.stage === 0;
    if (auto) auto.disabled = app.maxStage === 0;
    const state = byId('pipelineState');
    if (state) {
      if (app.stage === 0) state.textContent = '未开始';
      else if (app.stage >= app.maxStage) state.textContent = '完成';
      else state.textContent = `阶段 ${app.stage} / ${app.maxStage}`;
    }
    renderStageRail();
    renderStageBody();
    renderBaselines();
    renderCaseSummary();
    updateAutoButton();
  }

  function selectCase(index) {
    if (index < 0 || index >= app.cases.length) return;
    stopAuto();
    app.activeCase = index;
    app.stage = 0;
    app.caseButtons.forEach((button, buttonIndex) => {
      button.setAttribute('aria-pressed', buttonIndex === index ? 'true' : 'false');
    });
    const current = app.cases[index];
    const kicker = byId('caseKicker');
    if (kicker) kicker.textContent = `CASE ${index + 1} / ${app.cases.length}`;
    const category = byId('caseCategory');
    if (category) category.textContent = `${current.category_label} · 规则模拟`;
    const question = byId('caseQuestion');
    if (question) question.textContent = current.request;
    const input = byId('caseInput');
    if (input) {
      input.textContent = `MOCK 输入\n${JSON.stringify(current.input, null, 2)}`;
    }
    updateLab();
  }

  function startAuto() {
    if (app.stage >= app.maxStage) {
      app.stage = 0;
      updateLab();
    }
    if (app.playing) return;
    app.playing = true;
    updateAutoButton();
    app.timer = window.setInterval(() => {
      if (app.stage >= app.maxStage) {
        stopAuto();
        return;
      }
      app.stage += 1;
      updateLab();
      if (app.stage >= app.maxStage) {
        stopAuto();
        updateLab();
      }
    }, 1200);
    updateLab();
  }

  function initLab(casesData) {
    app.cases = Array.isArray(casesData.cases) ? casesData.cases : [];
    if (!app.cases.length) throw new Error('没有可用的交互样例');
    createCaseTabs();
    selectCase(0);
    const next = byId('nextStep');
    const prev = byId('prevStep');
    const reset = byId('resetStep');
    const auto = byId('autoPlay');
    if (next) {
      next.addEventListener('click', () => {
        stopAuto();
        if (app.stage < app.maxStage) {
          app.stage += 1;
          updateLab();
        }
      });
    }
    if (prev) {
      prev.addEventListener('click', () => {
        stopAuto();
        if (app.stage > 0) {
          app.stage -= 1;
          updateLab();
        }
      });
    }
    if (reset) {
      reset.addEventListener('click', () => {
        stopAuto();
        app.stage = 0;
        updateLab();
      });
    }
    if (auto) {
      auto.addEventListener('click', () => {
        if (app.playing) stopAuto();
        else startAuto();
      });
    }
    document.addEventListener('keydown', (event) => {
      if (event.target && ['INPUT', 'TEXTAREA'].includes(event.target.tagName)) return;
      if (event.key === 'ArrowLeft') {
        if (app.stage > 0) {
          stopAuto();
          app.stage -= 1;
          updateLab();
        }
      }
      if (event.key === 'ArrowRight') {
        if (app.stage < app.maxStage) {
          stopAuto();
          app.stage += 1;
          updateLab();
        }
      }
    });
  }

  function init() {
    initQuizReset();
    Promise.all([loadJson('data/guide.json'), loadJson('data/cases.json')])
      .then(([guide, casesData]) => {
        app.guide = guide;
        app.quiz = Array.isArray(guide.quiz) ? guide.quiz : [];
        renderHero(guide);
        renderReadingNav(guide.readingNav);
        renderProjectStrip();
        renderPublicFacts(guide.publicFacts);
        renderLimits(guide.limitations);
        renderSpread(guide);
        renderQuiz();
        renderReferences(guide.references, guide.meta);
        renderFooter(guide);
        initLab(casesData);
      })
      .catch((error) => {
        showDataError();
        if (window.console && console.error) console.error(error);
      });
  }

  function initQuizReset() {
    const reset = byId('resetQuiz');
    if (reset) {
      reset.addEventListener('click', () => {
        renderQuiz();
      });
    }
  }

  init();
})();
