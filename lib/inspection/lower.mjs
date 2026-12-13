export function buildIntermediateCode(program) {
  const instructions = [];
  let temporaryCount = 0;
  let labelCount = 0;

  function newLabel() {
    return 'L' + ++labelCount;
  }

  function lowerExpression(expression) {
    switch (expression.kind) {
      case 'number':
        return String(expression.value);
      case 'string':
        return '"' + expression.value + '"';
      case 'variable':
        return expression.name;
      case 'binary': {
        const left = lowerExpression(expression.left);
        const right = lowerExpression(expression.right);
        const target = 't' + ++temporaryCount;
        instructions.push({ kind: 'binary', target, left, operator: expression.operator, right });
        return target;
      }
    }
  }

  function lowerIf(statement) {
    const condition = lowerExpression(statement.condition);
    const elseLabel = newLabel();
    const endLabel = newLabel();
    const hasElse = statement.elseBranch.length > 0;

    instructions.push({ kind: 'jumpIfFalse', condition, target: elseLabel });
    statement.thenBranch.forEach(lowerStatement);
    if (hasElse) instructions.push({ kind: 'jump', target: endLabel });
    instructions.push({ kind: 'label', name: elseLabel });
    if (hasElse) {
      statement.elseBranch.forEach(lowerStatement);
      instructions.push({ kind: 'label', name: endLabel });
    }
  }

  function lowerLoop(statement) {
    lowerStatement(statement.initializer);
    const startLabel = newLabel();
    const endLabel = newLabel();

    // Both loop forms test their condition before entering the body.
    instructions.push({ kind: 'label', name: startLabel });
    const condition = lowerExpression(statement.condition);
    instructions.push({ kind: 'jumpIfFalse', condition, target: endLabel });
    statement.body.forEach(lowerStatement);
    lowerStatement(statement.update);
    instructions.push({ kind: 'jump', target: startLabel });
    instructions.push({ kind: 'label', name: endLabel });
  }

  function lowerStatement(statement) {
    if (!statement) return;
    switch (statement.kind) {
      case 'declaration':
      case 'assignment': {
        const expression = statement.initializer ?? statement.expression;
        if (expression) {
          const value = lowerExpression(expression);
          instructions.push({ kind: 'copy', target: statement.name, value });
        }
        break;
      }
      case 'input':
        for (const name of statement.names) {
          instructions.push({ kind: 'input', name, method: statement.method });
        }
        break;
      case 'output': {
        const values = statement.values.map(lowerExpression);
        if (statement.format !== undefined) values.unshift('"' + statement.format + '"');
        instructions.push({ kind: 'output', values });
        break;
      }
      case 'if':
        lowerIf(statement);
        break;
      case 'for':
      case 'while':
        lowerLoop(statement);
        break;
    }
  }

  program.forEach(lowerStatement);
  return instructions;
}

export function formatInstruction(instruction) {
  switch (instruction.kind) {
    case 'copy':
      return instruction.target + ' = ' + instruction.value;
    case 'binary':
      return instruction.target + ' = ' + instruction.left + ' ' + instruction.operator + ' ' + instruction.right;
    case 'input':
      return 'read ' + instruction.name + ' (' + instruction.method + ')';
    case 'output':
      return 'print ' + instruction.values.join(', ');
    case 'label':
      return instruction.name + ':';
    case 'jump':
      return 'goto ' + instruction.target;
    case 'jumpIfFalse':
      return 'ifFalse ' + instruction.condition + ' goto ' + instruction.target;
  }
}
