const { getNodeAttributes, getChildren } = require('./xml-parser');

function buildTree(node, path = '', depth = 0) {
    const tag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
    if (!tag) return null;

    const attrs = getNodeAttributes(node);
    const children = getChildren(node);

    const childCounts = {};
    const childNodes = [];

    children.forEach((child) => {
        const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
        if (!childTag) return;

        const childIndex = childCounts[childTag] || 0;
        childCounts[childTag] = childIndex + 1;

        const currentPath = path || `${tag}[0]`;
        const childPath = `${currentPath}/${childTag}[${childIndex}]`;
        const childNode = buildTree(child, childPath, depth + 1);
        if (childNode) {
            childNodes.push(childNode);
        }
    });

    return {
        tag,
        path: path || `${tag}[0]`,
        attrs: summarizeAttrs(attrs),
        hasChildren: childNodes.length > 0,
        children: childNodes,
        depth,
    };
}

function summarizeAttrs(attrs) {
    const summary = {};
    const importantKeys = ['draw:style-name', 'text:style-name', 'svg:width', 'svg:height', 'svg:x', 'svg:y', 'xlink:href', 'draw:transform'];

    for (const [key, value] of Object.entries(attrs)) {
        if (importantKeys.includes(key)) {
            summary[key] = value;
        }
    }

    if (Object.keys(summary).length === 0 && Object.keys(attrs).length > 0) {
        const firstKey = Object.keys(attrs)[0];
        summary[firstKey] = attrs[firstKey];
    }

    return summary;
}

function parseUnit(value) {
    if (!value) return { value: 0, unit: 'cm' };
    const match = String(value).match(/^(-?[\d.]+)\s*(cm|mm|in|pt|px)?$/);
    if (!match) return { value: parseFloat(value) || 0, unit: 'cm' };
    return {
        value: parseFloat(match[1]),
        unit: match[2] || 'cm',
    };
}

function formatUnit(value, unit) {
    return `${value}${unit}`;
}

module.exports = {
    buildTree,
    parseUnit,
    formatUnit,
};
