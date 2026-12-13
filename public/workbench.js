import { connectEditor } from './editor.js';
import { showStages } from './stages.js';
import { files, starters } from './starters.js';

const byId = (id) => document.getElementById(id);
const languageSelect = byId('language');
const standardInput = byId('stdin');
const runButton = byId('run');
const consoleOutput = byId('console-output');
const storageKey = 'compiler-studio-workbench-v1';
const languageNames = { c: 'C', cpp: 'C++', java: 'Java' };

const saved = readSavedDrafts();
const drafts = {};
for (const language of Object.keys(files)) {
  const draft = saved?.drafts?.[language];
  drafts[language] = {
    source: typeof draft?.source === 'string' ? draft.source.slice(0, 32768) : starters[language],
    input: typeof draft?.input === 'string' ? draft.input.slice(0, 8192) : '',
  };
}

let language = Object.hasOwn(files, saved?.language) ? saved.language : 'c';
let running = false;
let lastRun;
// A language switch invalidates the console. A source edit only invalidates the stages.
let consoleVersion = 0;
let stageVersion = 0;

const editor = connectEditor((source) => {
  drafts[language].source = source;
  saveDrafts();
  stageVersion++;
  showStages([], 'Run the updated program to refresh the stages.');
  refreshRunStatus();
});

function readSavedDrafts() {
  try {
    const raw = localStorage.getItem(storageKey) ?? localStorage.getItem('syntax-kiln-workbench-v1');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveDrafts() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ language, drafts }));
  } catch {
    // Drafts stay available until the tab closes when browser storage is disabled.
  }
}

function loadDraft() {
  const draft = drafts[language];
  editor.load(draft.source);
  standardInput.value = draft.input;
  byId('filename').textContent = files[language];
  languageSelect.value = language;
}

async function requestJson(path, payload) {
  const options = payload === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  };
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'The request could not be completed.');
  return data;
}

async function showAvailableCompilers() {
  const status = byId('runtime-status');
  const label = byId('runtime-label');
  try {
    const available = await requestJson('/api/toolchains');
    const missing = Object.keys(files).filter((name) => !available[name]);
    status.dataset.state = missing.length ? 'partial' : 'online';
    label.textContent = missing.length
      ? 'Setup needed: ' + missing.map((name) => languageNames[name]).join(', ')
      : 'Compilers ready';
  } catch {
    status.dataset.state = 'offline';
    label.textContent = 'Local server unavailable';
  }
}

function consoleLine(text, className, tag = 'p') {
  const line = document.createElement(tag);
  line.className = className;
  line.textContent = text;
  return line;
}

function setConsoleStatus(message, state = '', time = '') {
  byId('run-status').dataset.state = state;
  byId('run-status-label').textContent = message;
  byId('run-time').textContent = time;
}

function refreshRunStatus() {
  if (!lastRun) return;
  const { source, input } = lastRun.submission;
  const sourceChanged = source !== editor.read() || input !== standardInput.value;
  const status = sourceChanged ? 'Previous run' : lastRun.message;
  setConsoleStatus(status, lastRun.state, lastRun.time);
}

function showRunResult(result, submission) {
  const lines = [];
  for (const [text, className] of [
    [result.compileNotes, 'console-data console-diagnostic'],
    [result.stdout, 'console-data'],
    [result.stderr, 'console-data console-diagnostic'],
    [result.message, 'console-data console-diagnostic'],
  ]) {
    if (text) lines.push(consoleLine(text, className, 'pre'));
  }
  if (lines.length === 0) {
    lines.push(consoleLine('The program produced no output.', 'console-placeholder'));
  }
  consoleOutput.replaceChildren(...lines);

  let message = 'Exited with code ' + result.exitCode;
  if (result.phase === 'compile') message = 'Compilation failed';
  else if (result.exitCode === null) message = 'Run stopped';
  lastRun = {
    submission,
    message,
    state: result.ok ? 'success' : 'error',
    time: typeof result.elapsedMs === 'number' ? result.elapsedMs + ' ms' : '',
  };
  refreshRunStatus();
}

async function inspectProgram({ language, source }) {
  const version = ++stageVersion;
  showStages([], 'Analyzing source…');
  try {
    const result = await requestJson('/api/inspect', { language, source });
    if (version === stageVersion) showStages(result.stages);
  } catch (error) {
    if (version === stageVersion) showStages([], error.message);
  }
}

function setRunning(value) {
  running = value;
  runButton.disabled = value;
  byId('run-label').textContent = value ? 'Running…' : 'Run program';
}

async function runProgram() {
  if (running) return;
  const submission = { language, source: editor.read(), input: standardInput.value };
  lastRun = null;
  if (!submission.source.trim()) {
    consoleOutput.replaceChildren(consoleLine('Enter source code before running the program.', 'console-data console-diagnostic'));
    setConsoleStatus('Source is empty', 'error');
    editor.focus();
    return;
  }

  const version = consoleVersion;
  setRunning(true);
  consoleOutput.replaceChildren(consoleLine('Compiling and running your program…', 'console-placeholder'));
  setConsoleStatus('Run in progress', 'busy');

  // The teaching trace and the native compiler run are independent.
  void inspectProgram(submission);
  try {
    const result = await requestJson('/api/execute', submission);
    if (version === consoleVersion) showRunResult(result, submission);
  } catch (error) {
    if (version === consoleVersion) showRunResult({ message: error.message, phase: 'compile' }, submission);
  } finally {
    setRunning(false);
    if (version !== consoleVersion) setConsoleStatus('Ready');
  }
}

languageSelect.addEventListener('change', () => {
  if (language === languageSelect.value) return;
  language = languageSelect.value;
  loadDraft();
  saveDrafts();

  consoleVersion++;
  stageVersion++;
  lastRun = null;
  consoleOutput.replaceChildren(consoleLine('Program output appears here.', 'console-placeholder'));
  setConsoleStatus(running ? 'Run in progress' : 'Ready');
  showStages();
});
standardInput.addEventListener('input', () => {
  drafts[language].input = standardInput.value;
  saveDrafts();
  refreshRunStatus();
});
runButton.addEventListener('click', runProgram);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void runProgram();
  }
});

if (/Mac/i.test(navigator.platform)) byId('shortcut').textContent = '⌘ ↵';
loadDraft();
if (saved) saveDrafts();
showStages();
void showAvailableCompilers();
