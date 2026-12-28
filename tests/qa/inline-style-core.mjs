/**
 * Inline styles and hover handlers in TSX (#414, #808 B6). Pure functions over
 * { path: source }, so every rule has its own test (design-authority-core.test.mjs).
 *
 * A justified exception carries a marker on the same or the previous line:
 *
 *   // architecture-inline: <rule> -- <reason of at least ten characters>
 */
import ts from "typescript";

export const INLINE_RULES = {
  size: "hard-coded-size",
  shadow: "hard-coded-shadow",
  reusable: "reusable-inline-style",
  hover: "javascript-hover",
};

export const INLINE_MESSAGES = {
  [INLINE_RULES.size]: "Sizes in inline styles must come from a design token.",
  [INLINE_RULES.shadow]: "Shadows must come from a --shadow-* or --focus-* token.",
  [INLINE_RULES.reusable]:
    "The same inline style is used more than once. Use a shared component or class.",
  [INLINE_RULES.hover]: "Hover effects belong in CSS (:hover), not in JavaScript.",
};

const SIZE_PROPERTY =
  /^(?:(?:min|max)?(?:width|height)|(?:margin|padding|inset)(?:top|right|bottom|left|block|inline|start|end)*|(?:row|column)?gap|top|right|bottom|left|flex(?:basis)?|gridtemplate(?:columns|rows)?|gridauto(?:columns|rows)|border(?:top|right|bottom|left)?(?:width)?|outline(?:width|offset)?|transform|translate)$/i;
const SHADOW_PROPERTY = /^(?:box|text)Shadow$/;
/** Relative units (%, fr, vh, vw) describe a share of the space, not a size. */
const FIXED_LENGTH = /(?<![\w-])-?(?:\d*\.)?\d+(?:px|rem|em|pt|ch|ex)\b/g;
/** Numbers in these properties aren't lengths: `flex: 1`. */
const UNITLESS_PROPERTY = /^flex$/i;
const HOVER_EVENTS = /^on(?:Mouse(?:Enter|Leave|Over|Out)|Pointer(?:Enter|Leave|Over|Out))$/;
/** `setHovered(true)`, `setIsHover(...)`, `event.currentTarget.style...` */
const HOVER_EFFECT = /\bset\w*Hover\w*\s*\(|\.style\b|\.classList\b/;
const MIN_REUSABLE_DECLARATIONS = 3;

const lineOf = (source, index) => source.slice(0, index).split("\n").length;

function hasException(source, line, rule) {
  const lines = source.split("\n");
  const marker = new RegExp(`architecture-inline:\\s*${rule}\\s*--\\s*.{10,}`);
  return [lines[line - 1] ?? "", lines[line - 2] ?? ""].some((text) => marker.test(text));
}

function propertyName(node) {
  return ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) ? node.name.text : "";
}

/** The style object of `style={{ ... }}`, of a CSSProperties constant or of a map of them. */
function isStyleObject(node, sourceFile) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isJsxAttribute(current)) {
      return current.name.getText(sourceFile) === "style";
    }
    const type = ts.isVariableDeclaration(current)
      ? current.type
      : ts.isSatisfiesExpression(current) || ts.isAsExpression(current)
        ? current.type
        : undefined;
    if (type && /CSSProperties/.test(type.getText(sourceFile))) {
      return true;
    }
    if (ts.isStatement(current) || ts.isJsxElement(current)) {
      return false;
    }
  }
  return false;
}

/** Every literal a value can take, so `open ? "120px" : "0"` is checked too. */
function literalsIn(node) {
  const texts = [];
  const visit = (current) => {
    if (ts.isStringLiteralLike(current)) {
      texts.push({ text: current.text, isNumber: false });
    } else if (ts.isTemplateExpression(current)) {
      texts.push({ text: current.head.text, isNumber: false });
      for (const span of current.templateSpans) {
        texts.push({ text: span.literal.text, isNumber: false });
      }
    } else if (ts.isNumericLiteral(current)) {
      texts.push({ text: current.text, isNumber: true });
    }
    if (ts.isConditionalExpression(current)) {
      visit(current.whenTrue);
      visit(current.whenFalse);
      return;
    }
    if (ts.isParenthesizedExpression(current) || ts.isPrefixUnaryExpression(current)) {
      ts.forEachChild(current, visit);
    }
  };
  visit(node);
  return texts;
}

function fixedLengths(literal, property) {
  if (literal.isNumber) {
    return Number(literal.text) !== 0 && !UNITLESS_PROPERTY.test(property) ? [literal.text] : [];
  }
  return [...literal.text.matchAll(FIXED_LENGTH)]
    .map((match) => match[0])
    .filter((length) => Number.parseFloat(length) !== 0);
}

export function analyzeInlineStyles(sources) {
  const findings = [];
  const styleObjects = new Map();

  for (const [file, source] of Object.entries(sources)) {
    const sourceFile = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const add = (rule, node, detail) => {
      const line = lineOf(source, node.getStart(sourceFile));
      if (!hasException(source, line, rule)) {
        findings.push({ rule, file, line, detail });
      }
    };

    const visit = (node) => {
      if (ts.isPropertyAssignment(node) && isStyleObject(node, sourceFile)) {
        const property = propertyName(node);
        const literals = literalsIn(node.initializer);
        if (SHADOW_PROPERTY.test(property)) {
          if (literals.some((literal) => fixedLengths(literal, property).length > 0)) {
            add(INLINE_RULES.shadow, node, node.getText(sourceFile));
          }
        } else if (SIZE_PROPERTY.test(property)) {
          const lengths = literals.flatMap((literal) => fixedLengths(literal, property));
          if (lengths.length > 0) {
            add(INLINE_RULES.size, node, `${property}: ${lengths.join(", ")}`);
          }
        }
      }

      if (
        ts.isObjectLiteralExpression(node) &&
        node.properties.length >= MIN_REUSABLE_DECLARATIONS &&
        ts.isJsxExpression(node.parent) &&
        ts.isJsxAttribute(node.parent.parent) &&
        node.parent.parent.name.getText(sourceFile) === "style"
      ) {
        const key = node.properties
          .map((property) => property.getText(sourceFile).replace(/\s+/g, " "))
          .sort()
          .join("; ");
        const uses = styleObjects.get(key) ?? [];
        uses.push({ add, node });
        styleObjects.set(key, uses);
      }

      if (
        ts.isJsxAttribute(node) &&
        HOVER_EVENTS.test(node.name.getText(sourceFile)) &&
        node.initializer &&
        HOVER_EFFECT.test(node.initializer.getText(sourceFile))
      ) {
        add(INLINE_RULES.hover, node, node.name.getText(sourceFile));
      }

      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  for (const [key, uses] of styleObjects) {
    if (uses.length > 1) {
      for (const { add, node } of uses) {
        add(INLINE_RULES.reusable, node, `${uses.length} times: ${key}`);
      }
    }
  }
  return findings;
}
