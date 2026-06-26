const { getNodeAttributes, getNodeText, getChildren, getNodeByPath } = require('./xml-parser');

function scanTemplates(root) {
    const templates = new Map();
    const TEMPLATE_REGEX = /\{\{([^}]+)\}\}/g;

    function walk(node, path = '') {
        const tag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
        if (!tag) return;

        const attrs = getNodeAttributes(node);
        const children = getChildren(node);

        if (tag === 'text:span' || tag === 'text:p') {
            let fullText = '';
            const textParts = [];

            if (Array.isArray(node[tag])) {
                for (const child of node[tag]) {
                    if (typeof child === 'string') {
                        textParts.push({ type: 'text', value: child });
                        fullText += child;
                    } else if (child['#text'] !== undefined) {
                        textParts.push({ type: 'text', value: child['#text'] });
                        fullText += child['#text'];
                    }
                }
            }

            let match;
            while ((match = TEMPLATE_REGEX.exec(fullText)) !== null) {
                const varName = match[1];
                if (!templates.has(varName)) {
                    templates.set(varName, {
                        name: varName,
                        value: '',
                        occurrences: [],
                    });
                }
                templates.get(varName).occurrences.push({
                    path: path,
                    tag: tag,
                    offset: match.index,
                    length: match[0].length,
                });
            }
        }

        const childCounts = {};
        children.forEach((child, i) => {
            const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
            if (childTag) {
                const childIndex = childCounts[childTag] || 0;
                childCounts[childTag] = childIndex + 1;
                const childPath = path ? `${path}/${childTag}[${childIndex}]` : `${childTag}[0]`;
                walk(child, childPath);
            }
        });
    }

    walk(root, '');

    const BROKEN_REGEX = /\{\{([^}]*$)/;
    function scanBrokenVars(node, path = '') {
        const tag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
        if (!tag) return;

        if (tag === 'text:span' || tag === 'text:p') {
            if (Array.isArray(node[tag])) {
                for (let i = 0; i < node[tag].length; i++) {
                    const child = node[tag][i];
                    let text = '';
                    if (typeof child === 'string') {
                        text = child;
                    } else if (child['#text'] !== undefined) {
                        text = child['#text'];
                    }

                    const brokenMatch = text.match(BROKEN_REGEX);
                    if (brokenMatch) {
                        let combined = text;
                        let j = i + 1;
                        while (j < node[tag].length) {
                            const nextChild = node[tag][j];
                            let nextText = '';
                            if (typeof nextChild === 'string') {
                                nextText = nextChild;
                            } else if (nextChild['#text'] !== undefined) {
                                nextText = nextChild['#text'];
                            }
                            combined += nextText;
                            if (nextText.includes('}}')) break;
                            j++;
                        }

                        const fixedRegex = /\{\{([^}]+)\}\}/g;
                        let fixedMatch;
                        while ((fixedMatch = fixedRegex.exec(combined)) !== null) {
                            const varName = fixedMatch[1];
                            if (!templates.has(varName)) {
                                templates.set(varName, {
                                    name: varName,
                                    value: '',
                                    occurrences: [],
                                    broken: true,
                                });
                            }
                        }
                    }
                }
            }
        }

        const children = getChildren(node);
        const childCounts = {};
        children.forEach((child) => {
            const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
            if (childTag) {
                const childIndex = childCounts[childTag] || 0;
                childCounts[childTag] = childIndex + 1;
                const childPath = path ? `${path}/${childTag}[${childIndex}]` : `${childTag}[0]`;
                scanBrokenVars(child, childPath);
            }
        });
    }

    scanBrokenVars(root, '');

    return Array.from(templates.values());
}

module.exports = { scanTemplates };
