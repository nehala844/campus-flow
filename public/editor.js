const highlightRules = [
  ['comment', /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/],
  ['directive', /^[ \t]*#[^\n]*/],
  ['string', /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/],
  ['number', /\b\d+(?:\.\d+)?\b/],
  ['keyword', /\b(?:boolean|break|byte|case|char|class|const|continue|default|do|double|else|enum|false|final|float|for|if|import|int|long|namespace|new|null|package|private|protected|public|return|short|signed|static|String|struct|switch|true|unsigned|using|void|while)\b/],
  ['function', /\b[A-Za-z_$][\w$]*(?=\s*\()/],
];

const highlightPattern = new RegExp(
  highlightRules.map(([kind, pattern]) => '(?<' + kind + '>' + pattern.source + ')').join('|'),
  'gm',
);

export function connectEditor(onEdit) {
  const source = document.getElementById('source');
  const highlight = document.getElementById('highlight');
  const lineNumbers = document.getElementById('line-numbers');
  const cursorPosition = document.getElementById('cursor');
  let allowNextTab = false;

  // A normal textarea handles editing. The layer underneath only adds color.
  function syncScroll() {
    highlight.parentElement.scrollTop = source.scrollTop;
    highlight.parentElement.scrollLeft = source.scrollLeft;
    lineNumbers.parentElement.scrollTop = source.scrollTop;
  }

  function showCursorPosition() {
    const beforeCursor = source.value.slice(0, source.selectionStart);
    const line = beforeCursor.split('\n').length;
    const column = source.selectionStart - beforeCursor.lastIndexOf('\n');
    cursorPosition.textContent = 'Ln ' + line + ', Col ' + column;
  }

  function paintSource() {
    const text = source.value;
    lineNumbers.textContent = text.split('\n').map((_, index) => index + 1).join('\n');

    const coloredText = document.createDocumentFragment();
    let position = 0;
    for (const match of text.matchAll(highlightPattern)) {
      const kind = Object.keys(match.groups).find((name) => match.groups[name] !== undefined);
      const token = document.createElement('span');
      token.className = 'tok-' + kind;
      token.textContent = match[0];
      coloredText.append(text.slice(position, match.index), token);
      position = match.index + match[0].length;
    }
    coloredText.append(text.slice(position), '\u200b');
    highlight.replaceChildren(coloredText);
    syncScroll();
    showCursorPosition();
  }

  function handleEdit() {
    paintSource();
    onEdit(source.value);
  }

  source.addEventListener('input', handleEdit);
  source.addEventListener('scroll', syncScroll);
  document.addEventListener('selectionchange', () => {
    if (document.activeElement === source) showCursorPosition();
  });
  source.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      allowNextTab = true;
      return;
    }
    const { selectionStart, selectionEnd, value, maxLength } = source;
    const indent = event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey
      && !allowNextTab && selectionStart === selectionEnd;
    allowNextTab = false;
    if (!indent) return;

    event.preventDefault();
    if (value.length + 4 <= maxLength) {
      source.setRangeText('    ', selectionStart, selectionEnd, 'end');
      handleEdit();
    }
  });
  source.addEventListener('blur', () => { allowNextTab = false; });

  return {
    read: () => source.value,
    focus: () => source.focus(),
    load(text) {
      source.value = text;
      source.setSelectionRange(0, 0);
      source.scrollTop = 0;
      source.scrollLeft = 0;
      paintSource();
    },
  };
}
