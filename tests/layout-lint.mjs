// A layout effect runs before paint. Updating state on every render can keep React
// there until it gives up on the page. Copying values into refs cannot render.
const nameOf = (node) => node?.type === 'MemberExpression' ? node.property.name ?? node.property.value : node?.name;

function copiesRef(statement) {
  const write = statement.expression;
  return write?.type === 'AssignmentExpression' && nameOf(write.left) === 'current'
    && (write.right.type === 'Identifier' || (write.right.type === 'ObjectExpression' && write.right.properties.every((p) => p.value?.type === 'Identifier')));
}

const effects = {
  create(context) {
    return {
      CallExpression(node) {
        if (nameOf(node.callee) !== 'useLayoutEffect' || node.arguments[1]?.type === 'ArrayExpression') return;
        const body = node.arguments[0]?.body;
        if (body?.type === 'BlockStatement' && body.body.every(copiesRef)) return;
        context.report({ node, message: 'Name the layout inputs in a dependency array. A state update must not repeat its own measurement.' });
      },
    };
  },
};

// A height taken straight from an observed box can change the very next
// measurement, even after rounding. A frame needs a bound on that feedback.
function feedsHeight(body, keys) {
  let reads = false;
  let writes = false;
  function visit(node) {
    if (!node || (reads && writes)) return;
    if (node.type === 'MemberExpression' && nameOf(node.object) !== 'style' && !(node.parent?.type === 'AssignmentExpression' && node === node.parent.left) && /^(?:height|offsetHeight|clientHeight|scrollHeight)$/u.test(nameOf(node))) reads = true;
    if (node.type === 'AssignmentExpression' && nameOf(node.left) === 'height' && nameOf(node.left.object) === 'style') writes = true;
    if (node.type === 'CallExpression' && /^(?:set[A-Z].*|resize|size|\w*Height)$/u.test(nameOf(node.callee))) writes = true;
    for (const key of keys[node.type] ?? []) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach(visit); else visit(child);
    }
  }
  visit(body);
  return reads && writes;
}

const heights = {
  create(context) {
    return {
      NewExpression(node) {
        if (nameOf(node.callee) !== 'ResizeObserver') return;
        let callback = node.arguments[0];
        if (callback?.type === 'Identifier') {
          for (let scope = context.sourceCode.getScope(node); scope; scope = scope.upper) {
            const def = scope.set.get(callback.name)?.defs[0];
            if (!def) continue;
            if (def.type === 'Variable') callback = def.node.init;
            else if (def.type === 'FunctionName') callback = def.node;
            break;
          }
        }
        if (!callback?.body || !feedsHeight(callback.body, context.sourceCode.visitorKeys)) return;
        context.report({ node, message: 'Do not feed observed height straight back into layout. Bound consecutive resizes and let the frame settle.' });
      },
    };
  },
};

export default { meta: { name: 'layout' }, rules: { 'effect-inputs': effects, 'height-feedback': heights } };
