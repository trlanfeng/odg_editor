const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const JSZip = require('jszip');
const { parseXML, getNodeByPath, getNodeAttributes, getNodeText, getChildren } = require('./lib/xml-parser');
const { buildTree, parseUnit, formatUnit } = require('./lib/node-utils');
const { scanTemplates } = require('./lib/template-scanner');
const { saveXML } = require('./lib/xml-writer');

const app = express();
const PORT = process.env.PORT || 3000;
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static('public'));

let currentFileName = null;
let parsedData = null;
let odgZipBuffer = null;

app.post('/api/xml/upload', upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    try {
        const zip = await JSZip.loadAsync(req.file.buffer);
        const contentFile = zip.file('content.xml');

        if (!contentFile) {
            return res.status(400).json({ error: 'No content.xml found in the ODG file' });
        }

        const xmlContent = await contentFile.async('string');
        const tempPath = path.join(__dirname, '_temp_content.xml');
        fs.writeFileSync(tempPath, xmlContent, 'utf-8');

        currentFileName = req.file.originalname;
        parsedData = parseXML(tempPath);
        odgZipBuffer = req.file.buffer;

        fs.unlinkSync(tempPath);

        res.json({
            success: true,
            file: currentFileName,
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/xml/tree', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    try {
        const tree = buildTree(parsedData.root);
        res.json({ tree });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/xml/node', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    const { path: nodePath } = req.query;
    if (!nodePath) {
        return res.status(400).json({ error: 'path parameter required' });
    }

    try {
        const node = getNodeByPath(parsedData.root, nodePath);
        if (!node) {
            return res.status(404).json({ error: 'Node not found' });
        }

        const attrs = getNodeAttributes(node);
        const text = getNodeText(node);
        const children = getChildren(node);

        const childSummary = {};
        children.forEach(child => {
            const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
            if (childTag) {
                childSummary[childTag] = (childSummary[childTag] || 0) + 1;
            }
        });

        res.json({
            path: nodePath,
            tag: Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_')),
            attributes: attrs,
            text: text,
            childSummary,
            children: children,
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/xml/node', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    const { path: nodePath, updates } = req.body;
    if (!nodePath || !updates) {
        return res.status(400).json({ error: 'path and updates required' });
    }

    try {
        const node = getNodeByPath(parsedData.root, nodePath);
        if (!node) {
            return res.status(404).json({ error: 'Node not found' });
        }

        if (updates.attributes) {
            if (!node[':@']) node[':@'] = {};
            for (const [key, value] of Object.entries(updates.attributes)) {
                node[':@'][`@_${key}`] = value;
            }
        }

        if (updates.text !== undefined) {
            const tag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
            if (tag && Array.isArray(node[tag])) {
                const textChildren = node[tag].filter(c => typeof c === 'string' || c['#text'] !== undefined);
                const otherChildren = node[tag].filter(c => typeof c !== 'string' && c['#text'] === undefined);

                if (textChildren.length > 0) {
                    node[tag] = [{ '#text': updates.text }, ...otherChildren];
                } else {
                    node[tag].push({ '#text': updates.text });
                }
            }
        }

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/xml/merge-children', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    const { path: parentPath, indices, targetTag } = req.body;
    if (!parentPath || !indices || !Array.isArray(indices) || indices.length < 2) {
        return res.status(400).json({ error: 'path, indices (array with at least 2 items) required' });
    }

    try {
        const parentNode = getNodeByPath(parsedData.root, parentPath);
        if (!parentNode) {
            return res.status(404).json({ error: 'Parent node not found' });
        }

        const parentTag = Object.keys(parentNode).find(k => k !== ':@' && !k.startsWith('@_'));
        const children = parentNode[parentTag];
        if (!Array.isArray(children)) {
            return res.status(400).json({ error: 'Parent node has no children array' });
        }

        // Group children by tag
        const childrenByTag = {};
        children.forEach((child, idx) => {
            const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
            if (childTag) {
                if (!childrenByTag[childTag]) childrenByTag[childTag] = [];
                childrenByTag[childTag].push({ child, originalIndex: idx });
            }
        });

        // Determine which tag to merge
        const tagToMerge = targetTag || Object.keys(childrenByTag).find(tag => {
            return childrenByTag[tag].length >= 2;
        });

        if (!tagToMerge || !childrenByTag[tagToMerge]) {
            return res.status(400).json({ error: 'No suitable children to merge' });
        }

        const childrenToMerge = childrenByTag[tagToMerge];
        if (indices.some(i => i < 0 || i >= childrenToMerge.length)) {
            return res.status(400).json({ error: 'Invalid indices' });
        }

        // Get the first node as target
        const targetChildIndex = indices[0];
        const targetChild = childrenToMerge[targetChildIndex].child;
        const targetTagKey = Object.keys(targetChild).find(k => k !== ':@' && !k.startsWith('@_'));
        const targetOriginalIndex = childrenToMerge[targetChildIndex].originalIndex;

        // Collect all text content from nodes to merge
        let mergedText = '';
        const originalIndicesToRemove = [];

        for (let i = 0; i < indices.length; i++) {
            const childIdx = indices[i];
            const childInfo = childrenToMerge[childIdx];
            const child = childInfo.child;
            const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));

            // Get text content
            if (Array.isArray(child[childTag])) {
                for (const textChild of child[childTag]) {
                    if (typeof textChild === 'string') {
                        mergedText += textChild;
                    } else if (textChild['#text'] !== undefined) {
                        mergedText += textChild['#text'];
                    }
                }
            }

            if (i > 0) {
                originalIndicesToRemove.push(childInfo.originalIndex);
            }
        }

        // Update target node with merged text
        if (mergedText) {
            if (!Array.isArray(targetChild[targetTagKey])) {
                targetChild[targetTagKey] = [];
            }
            
            // Keep non-text children
            const nonTextChildren = targetChild[targetTagKey].filter(c => {
                if (typeof c === 'string') return false;
                if (c['#text'] !== undefined) return false;
                return true;
            });
            
            targetChild[targetTagKey] = [{ '#text': mergedText }, ...nonTextChildren];
        }

        // Remove merged nodes (from highest index to lowest to preserve indices)
        originalIndicesToRemove.sort((a, b) => b - a);
        for (const idx of originalIndicesToRemove) {
            children.splice(idx, 1);
        }

        res.json({ success: true, mergedText });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/templates', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    try {
        const templates = scanTemplates(parsedData.root);
        res.json({ templates });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/templates', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    const { variables } = req.body;
    if (!variables) {
        return res.status(400).json({ error: 'variables required' });
    }

    try {
        const templates = scanTemplates(parsedData.root);
        const updated = [];

        for (const template of templates) {
            if (variables[template.name] !== undefined) {
                const newValue = variables[template.name];
                for (const occ of template.occurrences) {
                    const node = getNodeByPath(parsedData.root, occ.path);
                    if (node) {
                        const tag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
                        if (tag && Array.isArray(node[tag])) {
                            for (let i = 0; i < node[tag].length; i++) {
                                const child = node[tag][i];
                                let text = '';
                                if (typeof child === 'string') {
                                    text = child;
                                } else if (child['#text'] !== undefined) {
                                    text = child['#text'];
                                }

                                const templateRegex = new RegExp(`\\{\\{${template.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}\\}`, 'g');
                                if (templateRegex.test(text)) {
                                    const newText = text.replace(templateRegex, newValue);
                                    if (typeof child === 'string') {
                                        node[tag][i] = newText;
                                    } else {
                                        child['#text'] = newText;
                                    }
                                    updated.push(template.name);
                                }
                            }
                        }
                    }
                }
            }
        }

        res.json({ success: true, updated: [...new Set(updated)] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/xml/save', async (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    try {
        const { XMLBuilder } = require('fast-xml-parser');
        const builder = new XMLBuilder({
            preserveOrder: true,
            ignoreAttributes: false,
            attributeNamePrefix: '@_',
            attributesGroupName: false,
            format: false,
            suppressBooleanAttributes: false,
            parseAttributeValue: false,
            trimValues: false,
            processEntities: false,
        });

        const xmlContent = builder.build([parsedData.root]);
        const fullContent = `${parsedData.declaration}${xmlContent}`;

        const zip = new JSZip();
        const originalZip = await JSZip.loadAsync(odgZipBuffer);

        for (const [relativePath, file] of Object.entries(originalZip.files)) {
            if (relativePath === 'content.xml') {
                zip.file(relativePath, fullContent);
            } else if (!file.dir) {
                const content = await file.async('nodebuffer');
                zip.file(relativePath, content);
            }
        }

        const outputBuffer = await zip.generateAsync({ type: 'nodebuffer' });

        const downloadName = currentFileName || 'output.odg';
        const finalName = downloadName.endsWith('.odg') ? downloadName : `${downloadName}.odg`;

        res.set({
            'Content-Type': 'application/vnd.oasis.opendocument.graphics',
            'Content-Disposition': `attachment; filename="${finalName}"`,
        });

        res.send(outputBuffer);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/xml/search', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    const { query, tag } = req.query;
    if (!query) {
        return res.status(400).json({ error: 'query parameter required' });
    }

    try {
        const results = [];
        const searchLower = query.toLowerCase();

        function searchNode(node, path) {
            const nodeTag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
            if (!nodeTag) return;

            // If tag filter is set, skip non-matching tags
            if (tag && nodeTag !== tag) {
                // Still search children
                const children = node[nodeTag];
                if (Array.isArray(children)) {
                    const currentPath = path || `${nodeTag}[0]`;
                    const childCounts = {};
                    children.forEach((child) => {
                        const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                        if (childTag) {
                            const childIndex = childCounts[childTag] || 0;
                            childCounts[childTag] = childIndex + 1;
                            const childPath = `${currentPath}/${childTag}[${childIndex}]`;
                            searchNode(child, childPath);
                        }
                    });
                }
                return;
            }

            // Get text content
            let text = '';
            if (Array.isArray(node[nodeTag])) {
                for (const child of node[nodeTag]) {
                    if (typeof child === 'string') {
                        text += child;
                    } else if (child['#text'] !== undefined) {
                        text += child['#text'];
                    }
                }
            }

            const currentPath = path || `${nodeTag}[0]`;

            if (text.toLowerCase().includes(searchLower)) {
                results.push({
                    path: currentPath,
                    tag: nodeTag,
                    text: text.substring(0, 200),
                    matchIndex: text.toLowerCase().indexOf(searchLower),
                });
            }

            // Search children
            const children = node[nodeTag];
            if (Array.isArray(children)) {
                const childCounts = {};
                children.forEach((child) => {
                    const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                    if (childTag) {
                        const childIndex = childCounts[childTag] || 0;
                        childCounts[childTag] = childIndex + 1;
                        const childPath = `${currentPath}/${childTag}[${childIndex}]`;
                        searchNode(child, childPath);
                    }
                });
            }
        }

        searchNode(parsedData.root, '');
        res.json({ results });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/xml/filter-multi-span', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    try {
        const results = [];
        const { minSpans } = req.query;
        const minSpanCount = parseInt(minSpans) || 2;

        function findMultiSpanP(node, path) {
            const nodeTag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
            if (!nodeTag) return;

            const currentPath = path || `${nodeTag}[0]`;

            if (nodeTag === 'text:p') {
                const children = node[nodeTag];
                if (Array.isArray(children)) {
                    const spanChildren = children.filter(c => {
                        const cTag = Object.keys(c).find(k => k !== ':@' && !k.startsWith('@_'));
                        return cTag === 'text:span';
                    });

                    if (spanChildren.length >= minSpanCount) {
                        // Get combined text
                        let text = '';
                        for (const child of children) {
                            if (typeof child === 'string') {
                                text += child;
                            } else if (child['#text'] !== undefined) {
                                text += child['#text'];
                            }
                        }

                        results.push({
                            path: currentPath,
                            spanCount: spanChildren.length,
                            text: text.substring(0, 200),
                        });
                    }
                }
            }

            // Search children
            const children = node[nodeTag];
            if (Array.isArray(children)) {
                const childCounts = {};
                children.forEach((child) => {
                    const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                    if (childTag) {
                        const childIndex = childCounts[childTag] || 0;
                        childCounts[childTag] = childIndex + 1;
                        const childPath = `${currentPath}/${childTag}[${childIndex}]`;
                        findMultiSpanP(child, childPath);
                    }
                });
            }
        }

        findMultiSpanP(parsedData.root, '');
        res.json({ results });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/xml/raw', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    res.type('application/xml').send(parsedData.raw);
});

app.get('/api/xml/visual-frames', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    try {
        const frames = [];
        const pageSize = { width: 0, height: 0, offsetX: 0, offsetY: 0 };

        function parseUnitValue(value) {
            const result = parseUnit(value);
            return result.value || 0;
        }

        function findPolygonAndFrames(node, path) {
            const nodeTag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
            if (!nodeTag) return;

            const currentPath = path || `${nodeTag}[0]`;
            const attrs = getNodeAttributes(node);

            if (nodeTag === 'draw:polygon') {
                const x = parseUnitValue(attrs['svg:x'] || '0cm');
                const y = parseUnitValue(attrs['svg:y'] || '0cm');
                const width = parseUnitValue(attrs['svg:width'] || '0cm');
                const height = parseUnitValue(attrs['svg:height'] || '0cm');
                
                pageSize.offsetX = x;
                pageSize.offsetY = y;
                pageSize.width = width + x * 2;
                pageSize.height = height + y * 2;
            }

            if (nodeTag === 'draw:frame') {
                const x = parseUnitValue(attrs['svg:x'] || '0cm');
                const y = parseUnitValue(attrs['svg:y'] || '0cm');
                const width = parseUnitValue(attrs['svg:width'] || '0cm');
                const height = parseUnitValue(attrs['svg:height'] || '0cm');

                frames.push({
                    path: currentPath,
                    x, y, width, height,
                });
            }

            const children = node[nodeTag];
            if (Array.isArray(children)) {
                const childCounts = {};
                children.forEach((child) => {
                    const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                    if (childTag) {
                        const childIndex = childCounts[childTag] || 0;
                        childCounts[childTag] = childIndex + 1;
                        const childPath = `${currentPath}/${childTag}[${childIndex}]`;
                        findPolygonAndFrames(child, childPath);
                    }
                });
            }
        }

        findPolygonAndFrames(parsedData.root, '');

        res.json({ frames, pageSize });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/xml/duplicate-node', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    const { paths } = req.body;
    if (!paths || !Array.isArray(paths) || paths.length === 0) {
        return res.status(400).json({ error: 'paths array required' });
    }

    try {
        const results = [];

        for (const nodePath of paths) {
            const node = getNodeByPath(parsedData.root, nodePath);
            if (!node) {
                results.push({ path: nodePath, error: 'Node not found' });
                continue;
            }

            const parts = nodePath.split('/').filter(Boolean);
            if (parts.length < 2) {
                results.push({ path: nodePath, error: 'Cannot duplicate root node' });
                continue;
            }

            const childPart = parts[parts.length - 1];
            const childMatch = childPart.match(/^(.+)\[(\d+)\]$/);
            if (!childMatch) {
                results.push({ path: nodePath, error: 'Invalid path format' });
                continue;
            }

            const childTag = childMatch[1];
            const parentPath = parts.slice(0, -1).join('/');
            const parentNode = getNodeByPath(parsedData.root, parentPath);

            if (!parentNode) {
                results.push({ path: nodePath, error: 'Parent node not found' });
                continue;
            }

            const parentTag = Object.keys(parentNode).find(k => k !== ':@' && !k.startsWith('@_'));
            const children = parentNode[parentTag];

            if (!Array.isArray(children)) {
                results.push({ path: nodePath, error: 'Parent has no children array' });
                continue;
            }

            const clonedNode = JSON.parse(JSON.stringify(node));

            if (clonedNode[':@']) {
                for (const [key, value] of Object.entries(clonedNode[':@'])) {
                    if (key === '@_svg:x') {
                        const parsed = parseUnit(value);
                        const newX = parsed.value + 0.5;
                        clonedNode[':@'][key] = `${newX.toFixed(3)}${parsed.unit}`;
                    }
                }
            }

            let insertIndex = children.length;
            for (let i = children.length - 1; i >= 0; i--) {
                const cTag = Object.keys(children[i]).find(k => k !== ':@' && !k.startsWith('@_'));
                if (cTag === childTag) {
                    insertIndex = i + 1;
                    break;
                }
            }

            children.splice(insertIndex, 0, clonedNode);

            let newPath = '';
            let count = 0;
            for (let i = 0; i < children.length; i++) {
                const cTag = Object.keys(children[i]).find(k => k !== ':@' && !k.startsWith('@_'));
                if (cTag === childTag) {
                    if (i === insertIndex) {
                        newPath = `${parentPath}/${childTag}[${count}]`;
                    }
                    count++;
                }
            }

            results.push({ path: nodePath, newPath, success: true });
        }

        res.json({ results });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/xml/delete-nodes', (req, res) => {
    if (!parsedData) {
        return res.status(400).json({ error: 'No file loaded' });
    }

    const { paths } = req.body;
    if (!paths || !Array.isArray(paths) || paths.length === 0) {
        return res.status(400).json({ error: 'paths array required' });
    }

    try {
        const results = [];

        const sortedPaths = [...paths].sort((a, b) => b.localeCompare(a));

        for (const nodePath of sortedPaths) {
            const parts = nodePath.split('/').filter(Boolean);
            if (parts.length < 2) {
                results.push({ path: nodePath, error: 'Cannot delete root node' });
                continue;
            }

            const childPart = parts[parts.length - 1];
            const childMatch = childPart.match(/^(.+)\[(\d+)\]$/);
            if (!childMatch) {
                results.push({ path: nodePath, error: 'Invalid path format' });
                continue;
            }

            const childTag = childMatch[1];
            const childIndex = parseInt(childMatch[2]);
            const parentPath = parts.slice(0, -1).join('/');
            const parentNode = getNodeByPath(parsedData.root, parentPath);

            if (!parentNode) {
                results.push({ path: nodePath, error: 'Parent node not found' });
                continue;
            }

            const parentTag = Object.keys(parentNode).find(k => k !== ':@' && !k.startsWith('@_'));
            const children = parentNode[parentTag];

            if (!Array.isArray(children)) {
                results.push({ path: nodePath, error: 'Parent has no children array' });
                continue;
            }

            let actualIndex = -1;
            let count = 0;
            for (let i = 0; i < children.length; i++) {
                const cTag = Object.keys(children[i]).find(k => k !== ':@' && !k.startsWith('@_'));
                if (cTag === childTag) {
                    if (count === childIndex) {
                        actualIndex = i;
                        break;
                    }
                    count++;
                }
            }

            if (actualIndex === -1) {
                results.push({ path: nodePath, error: 'Node not found at index' });
                continue;
            }

            children.splice(actualIndex, 1);
            results.push({ path: nodePath, success: true });
        }

        res.json({ results });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.listen(PORT, () => {
    console.log(`ODG Editor running at http://localhost:${PORT}`);
    console.log('Upload an ODG file to start editing');
});
