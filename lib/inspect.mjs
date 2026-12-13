import { tokenize } from './inspection/tokenize.mjs';
import { formatSyntaxTree, parseMain } from './inspection/parse.mjs';
import { checkTypes } from './inspection/check-types.mjs';
import { buildIntermediateCode, formatInstruction } from './inspection/lower.mjs';
import { optimizeProgram } from './inspection/optimize.mjs';
import { generateTargetCode } from './inspection/target-code.mjs';

export function inspectSource(language, source) {
  const stages = [];
  let stage = 'tokens';

  try {
    const tokens = tokenize(source);
    if (tokens.every((token) => token.kind === 'Preprocessor')) {
      throw new Error('Add a program to inspect.');
    }
    stages.push({ id: stage, data: tokens });

    stage = 'syntax';
    const program = parseMain(tokens);
    stages.push({ id: stage, data: formatSyntaxTree(program) });

    stage = 'symbols';
    const { symbols, log, errors } = checkTypes(program, language);
    stages.push({ id: stage, data: { symbols, log }, error: errors.join('\n') });
    if (errors.length) return { stages };

    stage = 'intermediate';
    const instructions = buildIntermediateCode(program);
    stages.push({ id: stage, data: instructions.map(formatInstruction) });

    stage = 'optimized';
    const optimized = buildIntermediateCode(optimizeProgram(program));
    stages.push({
      id: stage,
      data: { originalCount: instructions.length, instructions: optimized.map(formatInstruction) },
    });

    stage = 'target';
    stages.push({ id: stage, data: generateTargetCode(optimized, language) });
  } catch (error) {
    const message = error instanceof RangeError
      ? 'This example is too deeply nested for the inspector.'
      : error.message;
    stages.push({ id: stage, error: message });
  }

  return { stages };
}
