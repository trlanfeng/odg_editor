const { XMLParser } = require('fast-xml-parser');
const fs = require('fs');
const path = require('path');

function parseXML(filePath) {
    const content = fs.readFileSync(filePath, 'utf-8');

    const declarationMatch = content.match(/^<\?xml[^?]*\?>\s*/);
    const declaration = declarationMatch ? declarationMatch[0].trim() : '<?xml version="1.0" encoding="UTF-8"?>';

    const parser = new XMLParser({
        preserveOrder: true,
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        attributesGroupName: false,
        allowBooleanAttributes: true,
        parseAttributeValue: false,
        trimValues: false,
        parseTagValue: false,
        processEntities: false,
        htmlEntities: false,
    });

    const parsed = parser.parse(content);
    const root = parsed.find(n => n['office:document-content']) || parsed[parsed.length - 1];

    const nodeIndex = new Map();
    let idCounter = 0;

    function indexNode(node, parentPath, index) {
        const tagName = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
        if (!tagName) return;

        const currentPath = parentPath ? `${parentPath}/${tagName}[${index}]` : `${tagName}[0]`;
        const nodeId = `node_${idCounter++}`;

        nodeIndex.set(currentPath, {
            id: nodeId,
            path: currentPath,
            tag: tagName,
            node: node,
        });

        const children = node[tagName];
        if (Array.isArray(children)) {
            const childCounts = {};
            children.forEach((child) => {
                const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                if (childTag) {
                    const childIndex = childCounts[childTag] || 0;
                    childCounts[childTag] = childIndex + 1;
                    indexNode(child, currentPath, childIndex);
                }
            });
        }
    }

    indexNode(root, '', 0);

    return {
        declaration,
        root,
        nodeIndex,
        raw: content,
    };
}

function getNodeByPath(root, targetPath) {
    const parts = targetPath.split('/').filter(Boolean);
    let current = root;

    // Process first part - should match root
    if (parts.length > 0) {
        const match = parts[0].match(/^(.+)\[(\d+)\]$/);
        if (!match) return null;

        const [, tagName, indexStr] = match;
        const actualTag = Object.keys(current).find(k => k !== ':@' && !k.startsWith('@_'));
        
        // For first part, just verify it matches root
        if (actualTag !== tagName) return null;
        
        // Process remaining parts
        for (let i = 1; i < parts.length; i++) {
            const partMatch = parts[i].match(/^(.+)\[(\d+)\]$/);
            if (!partMatch) return null;

            const [, childTagName, childIndexStr] = partMatch;
            const childIndex = parseInt(childIndexStr);

            const currentTag = Object.keys(current).find(k => k !== ':@' && !k.startsWith('@_'));
            const children = current[currentTag];
            if (!Array.isArray(children)) return null;

            let count = 0;
            let found = null;
            for (const child of children) {
                const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                if (childTag === childTagName) {
                    if (count === childIndex) {
                        found = child;
                        break;
                    }
                    count++;
                }
            }

            if (!found) return null;
            current = found;
        }
    }

    return current;
}

function getNodeAttributes(node) {
    const attrs = {};
    if (node[':@']) {
        for (const [key, value] of Object.entries(node[':@'])) {
            const cleanKey = key.replace('@_', '');
            attrs[cleanKey] = value;
        }
    }
    return attrs;
}

function getNodeText(node) {
    const tag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
    if (!tag) return '';

    const children = node[tag];
    if (!Array.isArray(children)) return '';

    let text = '';
    for (const child of children) {
        if (typeof child === 'string') {
            text += child;
        } else if (child['#text'] !== undefined) {
            text += child['#text'];
        }
    }
    return text;
}

function getChildren(node) {
    const tag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
    if (!tag) return [];

    const children = node[tag];
    if (!Array.isArray(children)) return [];

    return children.filter(child => {
        if (typeof child === 'string') return false;
        const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
        if (!childTag) return false;
        // Filter out #text nodes
        if (childTag === '#text') return false;
        return true;
    });
}

module.exports = {
    parseXML,
    getNodeByPath,
    getNodeAttributes,
    getNodeText,
    getChildren,
};
