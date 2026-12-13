const controlFlow = new Set(['if', 'while', 'for']);

function fitsSignedInt(value) {
  return Number.isInteger(value) && value >= -2147483648 && value <= 2147483647;
}

function evaluate(operator, left, right, decimal) {
  switch (operator) {
    case '+': return left + right;
    case '-': return left - right;
    case '*': return left * right;
    case '/': return decimal ? left / right : Math.trunc(left / right);
    case '%': return left % right;
    case '<': return Number(left < right);
    case '>': return Number(left > right);
    case '<=': return Number(left <= right);
    case '>=': return Number(left >= right);
    case '==': return Number(left === right);
    case '!=': return Number(left !== right);
    case '&&': return Number(Boolean(left && right));
    case '||': return Number(Boolean(left || right));
  }
  throw new Error('Unknown operator: ' + operator);
}

function isDivision(operator) {
  return operator === '/' || operator === '%';
}

function foldConstants(expression, constants) {
  if (!expression) return expression;
  if (expression.kind === 'variable') return constants.get(expression.name) ?? expression;
  if (expression.kind !== 'binary') return expression;

  const { operator } = expression;
  const left = foldConstants(expression.left, constants);
  const right = foldConstants(expression.right, constants);
  const canEvaluate = left.kind === 'number' && right.kind === 'number'
    && !(isDivision(operator) && right.value === 0);

  if (canEvaluate) {
    const decimal = left.decimal || right.decimal;
    const value = evaluate(operator, left.value, right.value, decimal);
    if (Number.isFinite(value) && (decimal || fitsSignedInt(value))) {
      return { kind: 'number', value, decimal };
    }
  }
  return { ...expression, left, right };
}

function propagateConstants(program) {
  const constants = new Map();
  const types = new Map();

  function remember(name, expression) {
    const knownInt = types.get(name) === 'int' && expression?.kind === 'number'
      && !expression.decimal && fitsSignedInt(expression.value);
    if (knownInt) constants.set(name, expression);
    else constants.delete(name);
  }

  return program.map((statement) => {
    switch (statement.kind) {
      case 'declaration': {
        const initializer = foldConstants(statement.initializer, constants);
        types.set(statement.name, statement.type);
        remember(statement.name, initializer);
        return { ...statement, initializer };
      }
      case 'assignment': {
        const expression = foldConstants(statement.expression, constants);
        remember(statement.name, expression);
        return { ...statement, expression };
      }
      case 'input':
        for (const name of statement.names) constants.delete(name);
        break;
      case 'output':
        return { ...statement, values: statement.values.map((value) => foldConstants(value, constants)) };
      case 'if':
      case 'while':
      case 'for':
        // A branch or loop can change values before the next statement.
        constants.clear();
        break;
    }
    return statement;
  });
}

function collectVariables(expression, used) {
  if (expression?.kind === 'variable') used.add(expression.name);
  if (expression?.kind === 'binary') {
    collectVariables(expression.left, used);
    collectVariables(expression.right, used);
  }
}

function canDivideByZero(expression) {
  if (expression?.kind !== 'binary') return false;
  const { operator, left, right } = expression;
  if (isDivision(operator) && (right.kind !== 'number' || right.value === 0)) return true;
  return canDivideByZero(left) || canDivideByZero(right);
}

function removeUnusedAssignments(program) {
  let remaining = program;
  while (true) {
    const used = new Set();
    for (const statement of remaining) {
      collectVariables(statement.initializer ?? statement.expression, used);
      if (statement.kind === 'output') {
        for (const value of statement.values) collectVariables(value, used);
      }
    }

    const pruned = remaining.filter((statement) =>
      statement.kind === 'input' || statement.kind === 'output' || used.has(statement.name)
      || canDivideByZero(statement.initializer ?? statement.expression),
    );
    // Removing one assignment can make an earlier assignment unused.
    if (pruned.length === remaining.length) return pruned;
    remaining = pruned;
  }
}

export function optimizeProgram(program) {
  const folded = propagateConstants(program);
  // The unused-variable pass is limited to straight-line code.
  if (program.some((statement) => controlFlow.has(statement.kind))) return folded;
  return removeUnusedAssignments(folded);
}
