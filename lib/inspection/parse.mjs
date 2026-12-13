const variableTypes = new Set(['int', 'float', 'double', 'char', 'long', 'short', 'boolean', 'String']);
const precedence = new Map([
  ['||', 1], ['&&', 2], ['==', 3], ['!=', 3],
  ['<', 4], ['>', 4], ['<=', 4], ['>=', 4],
  ['+', 5], ['-', 5], ['*', 6], ['/', 6], ['%', 6],
]);

// The teaching parser starts at main and reads only its body.
function mainBody(tokens) {
  const main = tokens.findIndex((token, index) => token.text === 'main' && tokens[index + 1]?.text === '(');
  if (main === -1) throw new Error('Syntax error: no main function found');

  const start = tokens.findIndex((token, index) => index > main && token.text === '{');
  if (start === -1) throw new Error("Syntax error: missing '{' after main()");

  let depth = 1;
  for (let end = start + 1; end < tokens.length; end++) {
    if (tokens[end].text === '{') depth++;
    if (tokens[end].text === '}') {
      depth--;
      if (depth === 0) return tokens.slice(start + 1, end);
    }
  }
  throw new Error("Syntax error: missing closing '}'");
}

export function parseMain(tokens) {
  const body = mainBody(tokens);
  let position = 0;

  function peek(offset = 0) {
    return body[position + offset];
  }

  function take() {
    return body[position++];
  }

  function accept(text) {
    if (peek()?.text !== text) return false;
    take();
    return true;
  }

  function expect(text) {
    if (accept(text)) return;
    const token = peek();
    const location = token ? ' at line ' + token.line : '';
    const found = token?.text ?? 'end of block';
    throw new Error("Syntax error" + location + ": expected '" + text + "' but found '" + found + "'");
  }

  function readName(message) {
    const token = take();
    if (token?.kind !== 'Identifier') throw new Error(message);
    return token.text;
  }

  function readPrimary() {
    const token = take();
    if (!token) throw new Error('Syntax error: unexpected end of expression');

    if (token.kind === 'Number') {
      return { kind: 'number', value: Number(token.text), decimal: token.text.includes('.') };
    }
    if (token.kind === 'String') return { kind: 'string', value: token.text.slice(1, -1) };
    if (token.kind === 'Identifier') return { kind: 'variable', name: token.text };
    if (token.text === '(') {
      const expression = readExpression();
      expect(')');
      return expression;
    }
    throw new Error("Syntax error at line " + token.line + ": unexpected '" + token.text + "'");
  }

  function readUnary() {
    if (accept('+')) return readUnary();
    if (!accept('-')) return readPrimary();

    const operand = readUnary();
    if (operand.kind === 'number') return { ...operand, value: -operand.value };
    return { kind: 'binary', operator: '-', left: { kind: 'number', value: 0, decimal: false }, right: operand };
  }

  function readExpression(minimumPrecedence = 1) {
    let left = readUnary();

    // A tighter operator on the right becomes a child of the current operator.
    while ((precedence.get(peek()?.text) ?? 0) >= minimumPrecedence) {
      const operator = take().text;
      const right = readExpression(precedence.get(operator) + 1);
      left = { kind: 'binary', operator, left, right };
    }
    return left;
  }

  function readCondition() {
    expect('(');
    const condition = readExpression();
    expect(')');
    return condition;
  }

  function readStatements() {
    const statements = [];
    while (peek() && peek().text !== '}') {
      statements.push(...readStatement());
    }
    return statements;
  }

  function readBlock() {
    if (!accept('{')) return readStatement();
    const statements = readStatements();
    expect('}');
    return statements;
  }

  function readDeclarations(typeToken) {
    const declarations = [];
    do {
      const name = readName('Syntax error at line ' + typeToken.line + ': expected variable name');
      const initializer = accept('=') ? readExpression() : null;
      declarations.push({ kind: 'declaration', type: typeToken.text, name, initializer });
    } while (accept(','));
    expect(';');
    return declarations;
  }

  function readAssignment(name) {
    const update = peek()?.text;
    if (update === '++' || update === '--') {
      take();
      // Store increment and decrement in the same form as name = name + 1.
      const expression = {
        kind: 'binary',
        operator: update[0],
        left: { kind: 'variable', name },
        right: { kind: 'number', value: 1, decimal: false },
      };
      return { kind: 'assignment', name, expression };
    }
    expect('=');
    return { kind: 'assignment', name, expression: readExpression() };
  }

  function skipStatement() {
    while (peek() && peek().text !== ';') take();
    expect(';');
  }

  function readNamedStatement(name) {
    const readsScanner = peek()?.text === '=' && peek(1)?.kind === 'Identifier' && peek(2)?.text === '.';
    if (readsScanner) {
      skipStatement();
      return { kind: 'input', method: 'Scanner', names: [name] };
    }
    const assignment = readAssignment(name);
    expect(';');
    return assignment;
  }

  function readFormat(method) {
    const token = take();
    if (token?.kind !== 'String') throw new Error(method + ' needs a format string');
    return token.text.slice(1, -1);
  }

  function readInput(method) {
    const names = [];
    if (method === 'scanf') {
      expect('(');
      readFormat(method);
      while (accept(',')) {
        accept('&');
        names.push(readName('Expected variable in scanf'));
      }
      expect(')');
    } else {
      while (accept('>>')) names.push(readName('Expected variable after >>'));
    }
    expect(';');
    return { kind: 'input', method, names };
  }

  function readOutput(method) {
    const values = [];
    let format;
    if (method === 'printf') {
      expect('(');
      format = readFormat(method);
      while (accept(',')) values.push(readExpression());
      expect(')');
    } else if (method === 'cout') {
      while (accept('<<')) {
        if (accept('endl')) values.push({ kind: 'string', value: '\\n' });
        else values.push(readExpression());
      }
    } else {
      expect('.');
      expect('out');
      expect('.');
      method = take()?.text;
      if (!['print', 'println'].includes(method)) {
        throw new Error('The inspector supports System.out.print and System.out.println.');
      }
      expect('(');
      if (peek() && peek().text !== ')') values.push(readExpression());
      expect(')');
    }
    expect(';');
    return { kind: 'output', method, format, values };
  }

  function readForLoop() {
    expect('(');
    const initializer = accept(';') ? null : readStatement()[0];
    let condition = { kind: 'number', value: 1, decimal: false };
    if (!accept(';')) {
      condition = readExpression();
      expect(';');
    }
    let update = null;
    if (peek() && peek().text !== ')') {
      update = readAssignment(readName('Expected a variable in the for-loop update'));
    }
    expect(')');
    return { kind: 'for', initializer, condition, update, body: readBlock() };
  }

  function readStatement() {
    const token = take();
    if (!token) throw new Error('Unexpected end of statement');
    if (variableTypes.has(token.text)) return readDeclarations(token);

    switch (token.text) {
      case 'return':
      case 'Scanner':
        skipStatement();
        return [];
      case 'scanf':
      case 'cin':
        return [readInput(token.text)];
      case 'printf':
      case 'cout':
      case 'System':
        return [readOutput(token.text)];
      case 'if': {
        const condition = readCondition();
        const thenBranch = readBlock();
        const elseBranch = accept('else') ? readBlock() : [];
        return [{ kind: 'if', condition, thenBranch, elseBranch }];
      }
      case 'while': {
        const condition = readCondition();
        return [{ kind: 'while', condition, body: readBlock() }];
      }
      case 'for':
        return [readForLoop()];
      default:
        if (token.kind === 'Identifier') return [readNamedStatement(token.text)];
        throw new Error("Syntax error at line " + token.line + ": unexpected '" + token.text + "'");
    }
  }

  return readStatements();
}

function tree(label, children = []) {
  return { label, children };
}

function describe(node) {
  switch (node.kind) {
    case 'number':
      return tree('Number ' + node.value);
    case 'string':
      return tree('String "' + node.value + '"');
    case 'variable':
      return tree('Identifier ' + node.name);
    case 'binary':
      return tree('Binary (' + node.operator + ')', [describe(node.left), describe(node.right)]);
    case 'declaration': {
      const children = node.initializer ? [describe(node.initializer)] : [];
      return tree('Declaration (' + node.type + ' ' + node.name + ')', children);
    }
    case 'assignment':
      return tree('Assignment (' + node.name + ' =)', [describe(node.expression)]);
    case 'input':
      return tree('Input (' + node.method + ': ' + node.names.join(', ') + ')');
    case 'output': {
      const children = node.values.map(describe);
      if (node.format !== undefined) children.unshift(tree('Format "' + node.format + '"'));
      return tree('Print (' + node.method + ')', children);
    }
    case 'if': {
      const children = [describe(node.condition), ...node.thenBranch.map(describe)];
      if (node.elseBranch.length) children.push(tree('Else', node.elseBranch.map(describe)));
      return tree('If Statement', children);
    }
    case 'while':
      return tree('While Loop', [describe(node.condition), ...node.body.map(describe)]);
    case 'for': {
      const children = [
        tree('Condition', [describe(node.condition)]),
        tree('Body', node.body.map(describe)),
      ];
      if (node.initializer) children.unshift(tree('Initializer', [describe(node.initializer)]));
      if (node.update) children.push(tree('Step', [describe(node.update)]));
      return tree('For Loop', children);
    }
  }
}

export function formatSyntaxTree(program) {
  const lines = ['Program (main)'];

  function drawChildren(children, prefix) {
    children.forEach((child, index) => {
      const last = index === children.length - 1;
      lines.push(prefix + (last ? '└─ ' : '├─ ') + child.label);
      drawChildren(child.children, prefix + (last ? '   ' : '│  '));
    });
  }

  drawChildren(program.map(describe), '');
  return lines.join('\n').trimEnd();
}
