const App = {
    treeData: null,
    showLines: false,
    searchResults: [],

    buildTreeNode(node, path = '', depth = 0) {
        const tag = Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'));
        if (!tag) return null;

        // Get attributes
        const attrs = {};
        if (node[':@']) {
            for (const [key, value] of Object.entries(node[':@'])) {
                const cleanKey = key.replace('@_', '');
                attrs[cleanKey] = value;
            }
        }

        // Get children
        const children = node[tag];
        const childNodes = [];
        
        if (Array.isArray(children)) {
            const childCounts = {};
            children.forEach((child) => {
                if (typeof child === 'string') return;
                const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                if (!childTag || childTag === '#text') return;

                const childIndex = childCounts[childTag] || 0;
                childCounts[childTag] = childIndex + 1;

                const currentPath = path || `${tag}[0]`;
                const childPath = `${currentPath}/${childTag}[${childIndex}]`;
                const childNode = this.buildTreeNode(child, childPath, depth + 1);
                if (childNode) {
                    childNodes.push(childNode);
                }
            });
        }

        // Summarize attributes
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

        return {
            tag,
            path: path || `${tag}[0]`,
            attrs: summary,
            hasChildren: childNodes.length > 0,
            children: childNodes,
            depth,
        };
    },

    async init() {
        TreeView.init(
            document.getElementById('tree-container'),
            (path) => this.onNodeSelect(path)
        );

        PropertyPanel.init(document.getElementById('node-details'));
        TemplateEditor.init(
            document.getElementById('template-panel'),
            document.getElementById('template-list')
        );

        VisualEditor.init(
            document.getElementById('visual-editor-container'),
            (path) => this.onVisualSelect(path),
            (path, x, y) => this.onPositionChange(path, x, y)
        );

        this.bindEvents();
    },

    bindEvents() {
        document.getElementById('file-upload').addEventListener('change', (e) => this.uploadFile(e));
        document.getElementById('btn-save').addEventListener('click', () => this.saveFile());
        document.getElementById('btn-templates').addEventListener('click', () => this.toggleTemplates());
        document.getElementById('btn-toggle-lines').addEventListener('click', () => this.toggleLines());
        document.getElementById('btn-search').addEventListener('click', () => this.showSearchModal());
        document.getElementById('btn-filter-multi-span').addEventListener('click', () => this.filterMultiSpan());
        document.getElementById('btn-apply-templates').addEventListener('click', () => TemplateEditor.apply());
        document.getElementById('modal-close').addEventListener('click', () => this.hideModal());

        document.getElementById('tree-search').addEventListener('input', (e) => {
            TreeView.filter(e.target.value);
        });

        document.getElementById('modal-overlay').addEventListener('click', (e) => {
            if (e.target === e.currentTarget) this.hideModal();
        });
    },

    async uploadFile(event) {
        const file = event.target.files[0];
        if (!file) return;

        try {
            const result = await API.uploadFile(file);
            if (result.error) {
                showNotification(result.error, 'error');
                return;
            }

            document.getElementById('file-info').textContent = result.file;
            PropertyPanel.hide();
            await this.loadTree();
            await VisualEditor.loadFrames();
            showNotification('File loaded successfully', 'success');
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }

        event.target.value = '';
    },

    async loadTree() {
        try {
            const data = await API.getTree();
            if (data.error) {
                showNotification(data.error, 'error');
                return;
            }

            this.treeData = data.tree;
            TreeView.render(this.treeData);

            if (!this.showLines) {
                TreeView.toggleLines(false);
            }
        } catch (err) {
            showNotification(`Error loading tree: ${err.message}`, 'error');
        }
    },

    async updateTreeNode(path) {
        try {
            const data = await API.getNode(path);
            if (data.error) {
                showNotification(data.error, 'error');
                return false;
            }

            // Build tree node from API response
            const nodeData = {
                [data.tag]: data.children || [],
                ':@': {}
            };
            
            // Convert attributes back to fast-xml-parser format
            if (data.attributes) {
                for (const [key, value] of Object.entries(data.attributes)) {
                    nodeData[':@'][`@_${key}`] = value;
                }
            }

            // Calculate depth from path
            const depth = path.split('/').filter(Boolean).length - 1;
            
            const treeNode = this.buildTreeNode(nodeData, path, depth);
            if (!treeNode) {
                return false;
            }

            // Update the tree data
            this.updateTreeData(this.treeData, path, treeNode);
            
            // Update the tree view
            const success = TreeView.updateNode(path, treeNode);
            
            if (success) {
                showNotification('Node updated', 'success');
            }
            
            return success;
        } catch (err) {
            showNotification(`Error updating node: ${err.message}`, 'error');
            return false;
        }
    },

    updateTreeData(tree, path, newNode) {
        if (tree.path === path) {
            // Found the node, update it
            Object.assign(tree, newNode);
            return true;
        }
        
        if (tree.children) {
            for (let i = 0; i < tree.children.length; i++) {
                if (this.updateTreeData(tree.children[i], path, newNode)) {
                    return true;
                }
            }
        }
        
        return false;
    },

    onNodeSelect(path) {
        TemplateEditor.hide();
        PropertyPanel.show(path);
        VisualEditor.highlightFrame(path);
    },

    onVisualSelect(path) {
        TreeView.expandToPath(path);
        TreeView.select(path, true);
        PropertyPanel.show(path);
    },

    onPositionChange(path, x, y) {
        PropertyPanel.show(path);
    },

    async saveFile() {
        try {
            const res = await API.saveFile();
            if (!res.ok) {
                const data = await res.json();
                showNotification(data.error || 'Save failed', 'error');
                return;
            }

            const blob = await res.blob();
            const contentDisposition = res.headers.get('Content-Disposition');
            let filename = 'output.odg';
            if (contentDisposition) {
                const match = contentDisposition.match(/filename="?([^"]+)"?/);
                if (match) filename = match[1];
            }

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            showNotification('File downloaded successfully', 'success');
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    toggleTemplates() {
        const btn = document.getElementById('btn-templates');
        const isActive = btn.classList.contains('active');

        if (isActive) {
            btn.classList.remove('active');
            TemplateEditor.hide();
            PropertyPanel.show(PropertyPanel.currentPath || '');
        } else {
            btn.classList.add('active');
            TemplateEditor.show();
        }
    },

    toggleLines() {
        this.showLines = !this.showLines;
        const btn = document.getElementById('btn-toggle-lines');

        if (this.showLines) {
            btn.classList.add('active');
            btn.textContent = 'Hide Lines';
        } else {
            btn.classList.remove('active');
            btn.textContent = 'Show Lines';
        }

        TreeView.toggleLines(this.showLines);
    },

    hideModal() {
        document.getElementById('modal-overlay').style.display = 'none';
    },

    async searchAndHighlight(query, tag) {
        if (!query) {
            TreeView.clearHighlights();
            return;
        }

        try {
            const data = await API.searchNodes(query, tag);
            if (data.error) {
                showNotification(data.error, 'error');
                return;
            }

            this.searchResults = data.results || [];
            
            if (this.searchResults.length === 0) {
                showNotification('No results found', 'info');
                TreeView.clearHighlights();
                return;
            }

            const paths = this.searchResults.map(r => r.path);
            TreeView.highlightPaths(paths);
            showNotification(`Found ${this.searchResults.length} matches`, 'success');
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    showSearchModal() {
        const overlay = document.getElementById('modal-overlay');
        const content = document.getElementById('modal-content');

        document.getElementById('modal-title').textContent = 'Search by Content';

        content.innerHTML = `
            <input type="text" id="search-input" placeholder="Enter text to search...">
            <div style="margin: 10px 0;">
                <label style="font-size: 13px; color: #888;">Filter by tag (optional):</label>
                <input type="text" id="search-tag" placeholder="e.g. text:span" style="margin-top: 5px;">
            </div>
            <button onclick="App.executeSearch()">Search & Highlight</button>
        `;

        overlay.style.display = 'flex';

        const input = document.getElementById('search-input');
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') App.executeSearch();
        });
        input.focus();
    },

    async executeSearch() {
        const query = document.getElementById('search-input').value.trim();
        const tag = document.getElementById('search-tag')?.value.trim() || '';

        if (!query) {
            showNotification('Please enter search text', 'error');
            return;
        }

        this.hideModal();
        await this.searchAndHighlight(query, tag);
    },

    async filterMultiSpan() {
        try {
            const data = await API.filterMultiSpan(2);
            if (data.error) {
                showNotification(data.error, 'error');
                return;
            }

            const results = data.results || [];
            
            if (results.length === 0) {
                showNotification('No text:p with multiple text:span found', 'info');
                TreeView.clearHighlights();
                return;
            }

            const paths = results.map(r => r.path);
            TreeView.highlightPaths(paths);
            showNotification(`Found ${results.length} text:p with multiple text:span`, 'success');
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },
};

document.addEventListener('DOMContentLoaded', () => {
    App.init();
});
