export function checkTypes(program, language) {
  // The inspector keeps one symbol table for the teaching subset around main.
  const declared = new Map();
  const log = [];
  const errors = [];

  function expressionType(expression) {
    if (expression.kind === 'number') return expression.decimal ? 'double' : 'int';
    if (expression.kind === 'string') return 'string';
    if (expression.kind === 'variable') {
      const variable = declared.get(expression.name);
      if (!variable) {
        errors.push("Variable '" + expression.name + "' is used before declaration");
        return 'int';
      }
      if (!variable.initialized) log.push("Warning: '" + expression.name + "' may be used uninitialized");
      return variable.type;
    }

    const { operator, left, right } = expression;
    const leftType = expressionType(left);
    const rightType = expressionType(right);
    if (leftType === 'string' || rightType === 'string') {
      if (operator !== '+') {
        errors.push("Operator '" + operator + "' cannot be applied to a string");
      } else if (language !== 'java') {
        errors.push('String concatenation with + is not supported in C/C++');
      }
      return 'string';
    }
    if ((operator === '/' || operator === '%') && right.kind === 'number' && right.value === 0) {
      errors.push('Division by zero');
    }
    return leftType === 'double' || rightType === 'double' ? 'double' : 'int';
  }

  function checkDeclaration({ name, type, initializer }) {
    if (declared.has(name)) errors.push("Variable '" + name + "' is already declared");
    if (initializer) {
      const valueType = expressionType(initializer);
      if (valueType === 'string' && type !== 'String') {
        errors.push("Cannot assign a string to " + type + " '" + name + "'");
      } else if (type === 'int' && valueType === 'double') {
        log.push("Warning: narrowing double to int in '" + name + "'");
      } else {
        log.push('OK: ' + name + ' (' + type + ') = ' + valueType + ' expression');
      }
    }
    declared.set(name, { type, initialized: Boolean(initializer) });
  }

  function checkAssignment({ name, expression }) {
    const variable = declared.get(name);
    if (!variable) {
      errors.push("Variable '" + name + "' is used before declaration");
      return;
    }
    if (expressionType(expression) === 'string' && variable.type !== 'String') {
      errors.push("Cannot assign a string to '" + name + "'");
    } else {
      log.push('OK: assignment to ' + name);
    }
    variable.initialized = true;
  }

  function checkInput({ names, method }) {
    for (const name of names) {
      const variable = declared.get(name);
      if (!variable) {
        errors.push("Variable '" + name + "' in " + method + ' is used before declaration');
        continue;
      }
      variable.initialized = true;
      log.push('OK: ' + name + ' (' + variable.type + ') initialized via ' + method);
    }
  }

  function check(statement) {
    if (!statement) return;
    switch (statement.kind) {
      case 'declaration':
        checkDeclaration(statement);
        break;
      case 'assignment':
        checkAssignment(statement);
        break;
      case 'input':
        checkInput(statement);
        break;
      case 'output':
        statement.values.forEach(expressionType);
        break;
      case 'if':
        expressionType(statement.condition);
        statement.thenBranch.forEach(check);
        statement.elseBranch.forEach(check);
        break;
      case 'while':
      case 'for':
        check(statement.initializer);
        expressionType(statement.condition);
        statement.body.forEach(check);
        check(statement.update);
        break;
    }
  }

  program.forEach(check);
  const symbols = [...declared].map(([name, variable]) => ({ name, ...variable, scope: 'main' }));
  return { symbols, log, errors };
}
