// Reads style sheets and page files by what they say, so a check does not depend on the order of declarations or attributes.
import ts from 'typescript';

/** Every rule of a style sheet with its declarations. `inside` is the condition around it, such as "@media (width < 45em)", or "". */
export function styleRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, ''), rules = [];
  const read = (from, inside) => {
    let start = from;
    for (let at = from; at < text.length; at++) {
      if (text[at] === '}') return at;
      if (text[at] === ';') start = at + 1;
      if (text[at] !== '{') continue;
      const head = text.slice(start, at).replace(/\s+/g, ' ').trim();
      if (head.startsWith('@') && !/^@(font-face|property|page)/.test(head)) at = read(at + 1, head);
      else {
        const end = text.indexOf('}', at), values = {};
        for (const line of text.slice(at + 1, end).split(/;(?![^(]*\))/)) { const colon = line.indexOf(':'); if (colon > 0) values[line.slice(0, colon).trim()] = line.slice(colon + 1).replace(/\s+/g, ' ').trim(); }
        rules.push({ selectors: head.split(/\s*,\s*(?![^(]*\))/), inside, values }); at = end;
      }
      start = at + 1;
    }
    return text.length;
  };
  read(0, '');
  return rules;
}
/** What all rules for exactly this selector say together; later ones win. */
export const styleOf = (css, selector, inside = '') => Object.assign({}, ...styleRules(css).filter(rule => rule.inside === inside && rule.selectors.includes(selector)).map(rule => rule.values));
/** A length such as "57px" or "calc(56px + 1px)" in pixels. */
export function pixels(value) {
  const sum = /^calc\((.*)\)$/.exec(value ?? '')?.[1] ?? value ?? '';
  return /^\d+(\.\d+)?px( [+-] \d+(\.\d+)?px)*$/.test(sum) ? sum.split(/(?= [+-] )/).reduce((total, part) => total + parseFloat(part.replace(/ /g, '')), 0) : NaN;
}

/** Every element with this name in a page file, in the order of the file, with its attributes as they are written. An
 * attribute without a value is `true`. */
export function elements(source, name) {
  const found = [], file = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = node => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(file) === name) {
      found.push(Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute).map(({ name: key, initializer: value }) => [key.getText(file), !value ? true : ts.isStringLiteral(value) ? value.text : value.expression.getText(file)])));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}
/** Whether an element has these attributes, whatever else it has. */
export const has = (element, attributes) => Object.entries(attributes).every(([key, value]) => element[key] === value);
