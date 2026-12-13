const stageDetails = [
  { id: 'tokens', tab: 'Lexical', title: 'Lexical analysis', description: 'Split source into keywords, names, literals and operators.' },
  { id: 'syntax', tab: 'Syntax', title: 'Syntax analysis', description: 'Build a syntax tree from the token stream.' },
  { id: 'symbols', tab: 'Semantic', title: 'Semantic analysis', description: 'Check variable declarations, types and assignments.' },
  { id: 'intermediate', tab: 'Intermediate', title: 'Intermediate representation', description: 'Convert expressions and control flow to three-address code.' },
  { id: 'optimized', tab: 'Optimization', title: 'Optimization', description: 'Fold constant expressions and remove unused instructions.' },
  { id: 'target', tab: 'Target code', title: 'Code generation', description: 'Translate the result into illustrative register instructions.' },
];

const tabs = document.getElementById('stages');
const panel = document.getElementById('stage-panel');
const title = document.getElementById('stage-title');
const description = document.getElementById('stage-description');
const status = document.getElementById('stage-status');
const output = document.getElementById('stage-result');
const compactLayout = matchMedia('(max-width: 740px)');

let selectedIndex = 0;
let tokenPage = 0;
let stageResults = [];
let emptyMessage = '';

function element(tag, text, className = '') {
  const item = document.createElement(tag);
  item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function trace(text, error = false) {
  const className = error ? 'trace result-scroll trace-error' : 'trace result-scroll';
  return element('pre', text, className);
}

function makeTable(label, headers, rows) {
  const container = element('div', undefined, 'result-scroll');
  container.tabIndex = 0;
  container.setAttribute('aria-label', label);

  const table = element('table', undefined, 'data-table');
  const heading = table.createTHead().insertRow();
  for (const name of headers) {
    const cell = element('th', name);
    cell.scope = 'col';
    heading.append(cell);
  }

  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  container.append(table);
  return container;
}

function renderTokens(tokens) {
  const perPage = 75;
  const start = tokenPage * perPage;
  const end = Math.min(start + perPage, tokens.length);
  const rows = tokens.slice(start, end).map(({ line, kind, text }) => [line, kind, text]);
  output.append(makeTable('Token table', ['Line', 'Kind', 'Lexeme'], rows));
  if (tokens.length <= perPage) return;

  const controls = element('div', undefined, 'paging');
  const previous = element('button', 'Previous', 'button');
  const next = element('button', 'Next', 'button');
  previous.type = next.type = 'button';
  previous.disabled = start === 0;
  next.disabled = end === tokens.length;
  previous.addEventListener('click', () => changePage(-1));
  next.addEventListener('click', () => changePage(1));
  controls.append(element('span', (start + 1) + '–' + end + ' of ' + tokens.length + ' tokens', 'result-note'), previous, next);
  output.append(controls);
}

function changePage(direction) {
  tokenPage += direction;
  renderStage();
  const requestedButton = direction > 0 ? 'button:last-child' : 'button:first-of-type';
  const button = output.querySelector('.paging ' + requestedButton);
  if (!button.disabled) button.focus();
  else output.querySelector('.paging button:enabled')?.focus();
}

function renderSymbols({ symbols, log }) {
  if (symbols.length) {
    const rows = symbols.map(({ name, type, initialized, scope }) => [name, type, initialized ? 'Yes' : 'No', scope]);
    output.append(makeTable('Symbol table', ['Name', 'Type', 'Initialized', 'Scope'], rows));
  }
  if (log.length) output.append(trace(log.join('\n')));
  if (!symbols.length && !log.length) {
    output.append(element('p', 'No variables were declared.', 'result-note'));
  }
}

function renderStageData(id, data) {
  switch (id) {
    case 'tokens':
      renderTokens(data);
      break;
    case 'symbols':
      renderSymbols(data);
      break;
    case 'optimized': {
      const count = data.originalCount + ' → ' + data.instructions.length + ' instructions';
      output.append(element('p', count, 'result-note'));
      output.append(trace(data.instructions.join('\n') || 'No instructions remain.'));
      break;
    }
    default: {
      const text = Array.isArray(data) ? data.join('\n') : data;
      output.append(trace(text || 'No instructions were generated.'));
    }
  }
}

function selectStage(index, focus = false) {
  selectedIndex = index;
  tokenPage = 0;
  renderStage();
  if (focus) tabButtons[index].focus();
}

function renderStage() {
  const stage = stageDetails[selectedIndex];
  const result = stageResults[selectedIndex];

  tabButtons.forEach((button, index) => {
    const selected = index === selectedIndex;
    const item = stageResults[index];
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    button.dataset.state = item?.error ? 'error' : item ? 'passed' : '';
  });

  panel.setAttribute('aria-labelledby', 'tab-' + stage.id);
  title.textContent = stage.title;
  description.textContent = stage.description;
  status.dataset.state = result?.error ? 'error' : '';
  status.textContent = result?.error ? 'Issue found' : stageResults.length && !result ? 'Not reached' : '';
  status.hidden = !status.textContent;
  output.replaceChildren();

  if (!result) {
    const previousStage = stageDetails[stageResults.length - 1];
    let message = emptyMessage || 'Run a program to see this stage.';
    if (previousStage) message = 'Analysis stopped at ' + previousStage.title.toLowerCase() + '.';
    output.append(element('p', message, 'result-note'));
    return;
  }
  if (result.error) output.append(trace(result.error, true));
  if (result.data !== undefined) renderStageData(stage.id, result.data);
}

const tabButtons = stageDetails.map((stage, index) => {
  const button = element('button', stage.tab, 'stage-tab');
  button.id = 'tab-' + stage.id;
  button.type = 'button';
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-controls', 'stage-panel');
  button.addEventListener('click', () => selectStage(index));
  tabs.append(button);
  return button;
});

function setTabOrientation() {
  tabs.setAttribute('aria-orientation', compactLayout.matches ? 'horizontal' : 'vertical');
}
setTabOrientation();
compactLayout.addEventListener('change', setTabOrientation);

tabs.addEventListener('keydown', (event) => {
  const count = stageDetails.length;
  const rowSize = compactLayout.matches ? 3 : 1;
  let next;
  switch (event.key) {
    case 'ArrowUp': next = selectedIndex - rowSize; break;
    case 'ArrowDown': next = selectedIndex + rowSize; break;
    case 'ArrowLeft':
    case 'ArrowRight':
      if (!compactLayout.matches) return;
      next = selectedIndex + (event.key === 'ArrowLeft' ? -1 : 1);
      break;
    case 'Home': next = 0; break;
    case 'End': next = count - 1; break;
    default: return;
  }
  event.preventDefault();
  selectStage((next + count) % count, true);
});

export function showStages(results = [], message = '') {
  stageResults = results;
  emptyMessage = message;
  tokenPage = 0;
  renderStage();
}
