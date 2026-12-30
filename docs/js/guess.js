// A2 "Guess First" mini-game: balanced real Sentinel-2 test deck (You vs. the AI)

import { classLabel, t } from './i18n.js';

function escHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function shuffle(items) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildBalancedDeck(samples) {
  const correct = shuffle(samples.filter((s) => s.is_correct));
  const wrong = shuffle(samples.filter((s) => !s.is_correct));

  // Target ~42-43% real model mistakes and ~57-58% correct tiles
  if (correct.length > 0 && wrong.length > 0) {
    const maxWrongForBalance = Math.round((correct.length * 43) / 57);
    const chosenWrong = wrong.slice(0, Math.min(wrong.length, Math.max(1, maxWrongForBalance)));
    const maxCorrectForBalance = Math.round((chosenWrong.length * 57) / 43);
    const chosenCorrect = correct.slice(0, Math.min(correct.length, Math.max(1, maxCorrectForBalance)));
    return shuffle([...chosenCorrect, ...chosenWrong]);
  }
  return shuffle(samples);
}

export function createGuessGameController({
  samplesData,
  onInspectSample,
  getLang,
}) {
  const bodyEl = document.getElementById('guess-game-body');
  if (!bodyEl || !samplesData || !Array.isArray(samplesData.samples) || samplesData.samples.length === 0) {
    return { render() {} };
  }

  let deck = buildBalancedDeck(samplesData.samples);
  let idx = 0;
  let userChoice = null; // null before guess, class_name after guess
  let youScore = 0;
  let modelScore = 0;
  let answeredCount = 0;

  function currentSample() {
    if (deck.length === 0) return null;
    return deck[idx % deck.length];
  }

  function resetGame() {
    deck = buildBalancedDeck(samplesData.samples);
    idx = 0;
    userChoice = null;
    youScore = 0;
    modelScore = 0;
    answeredCount = 0;
    render();
  }

  function nextPhoto() {
    if (deck.length === 0) return;
    if (idx + 1 >= deck.length) {
      deck = buildBalancedDeck(samplesData.samples);
      idx = 0;
    } else {
      idx += 1;
    }
    userChoice = null;
    render();
  }

  function handleGuess(choiceClass) {
    if (userChoice !== null) return;
    const sample = currentSample();
    if (!sample) return;
    userChoice = choiceClass;
    answeredCount += 1;
    if (choiceClass === sample.true_class) youScore += 1;
    if (sample.is_correct) modelScore += 1;
    render();
  }

  function render() {
    const sample = currentSample();
    if (!sample) return;
    const lang = getLang();
    const revealed = userChoice !== null;
    const tLbl = classLabel(samplesData.class_labels, sample.true_class, lang);
    const pLbl = classLabel(samplesData.class_labels, sample.pred_class, lang);
    const confPct = (sample.confidence * 100).toFixed(1);
    const userRight = revealed && userChoice === sample.true_class;
    const tileAlt = revealed
      ? t(lang, 'tile_alt', { true: tLbl, pred: pLbl, conf: confPct })
      : (lang === 'id'
        ? `Potongan foto satelit 64×64 untuk ditebak (${t(lang, 'guess_round', { i: idx + 1, n: deck.length })})`
        : `Mystery 64×64 satellite patch to guess (${t(lang, 'guess_round', { i: idx + 1, n: deck.length })})`);

    const choicesHtml = samplesData.classes.map((clsName, clsIdx) => {
      const lbl = classLabel(samplesData.class_labels, clsName, lang);
      let cls = 'guess-choice-btn';
      if (revealed) {
        if (clsName === sample.true_class) cls += ' is-correct';
        else if (clsName === userChoice && !userRight) cls += ' is-wrong';
      }
      const ariaPressed = revealed && clsName === userChoice ? 'true' : 'false';
      return `<button type="button" class="${cls}" style="--cls-color:var(--cls-${clsIdx});--cls-bg:var(--cls-${clsIdx}-soft);" data-guess-cls="${escHtml(clsName)}" aria-pressed="${ariaPressed}" ${revealed ? 'disabled' : ''}><span class="cls-dot" style="background:var(--cls-${clsIdx});" aria-hidden="true"></span><span>${escHtml(lbl)}</span></button>`;
    }).join('');

    const feedbackHtml = revealed
      ? `
        <div class="guess-feedback ${userRight ? 'is-correct' : 'is-wrong'}" role="status" aria-live="polite">
          <div><strong>${escHtml(userRight ? t(lang, 'guess_correct_msg') : t(lang, 'guess_wrong_msg'))}</strong></div>
          <div style="margin-top:4px;font-family:var(--font-mono);font-size:0.75rem;">
            ${escHtml(t(lang, 'guess_truth_label'))}: <strong>${escHtml(tLbl)}</strong>
            · ${escHtml(t(lang, 'guess_model_label'))}: <strong>${escHtml(pLbl)} (${confPct}%)</strong>
            · ${escHtml(t(lang, 'guess_you'))}: ${userRight ? '✓' : '✗'}
            · ${escHtml(t(lang, 'guess_model'))}: ${sample.is_correct ? '✓' : '✗'}
          </div>
        </div>`
      : '';

    bodyEl.innerHTML = `
      <div class="guess-grid">
        <div class="guess-tile-wrap">
          <img class="guess-tile-img" src="${escHtml(sample.orig_url)}" alt="${escHtml(tileAlt)}" width="64" height="64" />
          <div class="mono" style="font-size:0.68rem;color:var(--ink-faint);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span>${escHtml(revealed ? `${sample.image_id} · ${tLbl} · ${pLbl} · ${confPct}%` : t(lang, 'guess_round', { i: idx + 1, n: deck.length }))}</span>
            <span>${revealed ? '' : '64×64 px'}</span>
          </div>
        </div>
        <div class="guess-controls">
          <div class="guess-scoreboard" aria-live="polite">
            <span>${escHtml(t(lang, 'guess_score'))}:</span>
            <span><strong>${escHtml(t(lang, 'guess_you'))}:</strong> <span class="tabular">${youScore}/${answeredCount}</span></span>
            <span><strong>${escHtml(t(lang, 'guess_model'))}:</strong> <span class="tabular">${modelScore}/${answeredCount}</span></span>
          </div>
          <div style="font-size:0.84rem;color:var(--ink-muted);">
            ${escHtml(revealed ? t(lang, 'guess_prompt') : t(lang, 'guess_intro'))}
          </div>
          <div class="guess-choices" role="group" aria-label="${escHtml(t(lang, 'guess_prompt'))}">
            ${choicesHtml}
          </div>
          ${feedbackHtml}
          <div class="guess-actions">
            ${revealed ? `<button type="button" class="toggle-btn" id="guess-inspect-btn">${escHtml(t(lang, 'guess_inspect'))}</button>` : ''}
            <button type="button" class="toggle-btn" id="guess-next-btn">${escHtml(t(lang, 'guess_next'))}</button>
            <button type="button" class="toggle-btn" id="guess-reset-btn">${escHtml(t(lang, 'guess_reset'))}</button>
          </div>
        </div>
      </div>
    `;

    bodyEl.querySelectorAll('[data-guess-cls]').forEach((btn) => {
      btn.addEventListener('click', () => handleGuess(btn.dataset.guessCls));
    });

    const inspectBtn = document.getElementById('guess-inspect-btn');
    if (inspectBtn && typeof onInspectSample === 'function') {
      inspectBtn.addEventListener('click', () => {
        onInspectSample(sample.image_id);
        const insp = document.getElementById('gradcam-inspector');
        if (insp) insp.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }

    const nextBtn = document.getElementById('guess-next-btn');
    if (nextBtn) nextBtn.addEventListener('click', nextPhoto);

    const resetBtn = document.getElementById('guess-reset-btn');
    if (resetBtn) resetBtn.addEventListener('click', resetGame);
  }

  return { render };
}
