const keywords = new Set([
  'int', 'float', 'double', 'char', 'void', 'return', 'class', 'public',
  'private', 'protected', 'static', 'using', 'namespace', 'String', 'if',
  'else', 'for', 'while', 'do', 'break', 'continue', 'switch', 'case',
  'default', 'const', 'long', 'short', 'unsigned', 'signed', 'new',
  'this', 'true', 'false', 'null', 'boolean', 'byte', 'final', 'import',
  'package', 'extends', 'implements', 'try', 'catch', 'finally', 'throw', 'throws',
]);

const tokenRules = [
  ['Preprocessor', /^#[^\n]*/],
  ['String', /^(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/],
  ['Number', /^\d+\.?\d*/],
  ['Identifier', /^[A-Za-z_]\w*/],
  ['Operator', /^(<<=|>>=|\+\+|--|->|::|&&|\|\||==|!=|<=|>=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|<<|>>|[+\-*/%=<>(){};,.\[\]&|!^~?:])/],
];

export function tokenize(source) {
  const tokens = [];
  let position = 0;
  let line = 1;

  while (position < source.length) {
    const remaining = source.slice(position);
    const ignored = remaining.match(/^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/)?.[0];
    if (ignored) {
      line += ignored.split('\n').length - 1;
      position += ignored.length;
      continue;
    }
    if (remaining.startsWith('/*')) {
      throw new Error('Unclosed comment at line ' + line);
    }

    const token = readToken(remaining, line);
    if (!token) {
      throw new Error("Lexical error: unexpected character '" + remaining[0] + "' at line " + line);
    }
    tokens.push(token);
    position += token.text.length;
  }
  return tokens;
}

function readToken(source, line) {
  for (const [kind, pattern] of tokenRules) {
    const text = source.match(pattern)?.[0];
    if (!text) continue;
    return { kind: keywords.has(text) ? 'Keyword' : kind, text, line };
  }
  return null;
}
