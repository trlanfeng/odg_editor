const App = {
    treeData: null,
    showLines: false,
    searchResults: [],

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

        this.bindEvents();
        await this.loadDefaultFile();
    },

    bindEvents() {
        document.getElementById('btn-load').addEventListener('click', () => this.showLoadModal());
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

    async loadDefaultFile() {
        try {
            const result = await API.loadFile();
            if (result.success) {
                document.getElementById('file-info').textContent = result.file;
                await this.loadTree();
            }
        } catch (err) {
            showNotification('Failed to load default file', 'error');
        }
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

    onNodeSelect(path) {
        TemplateEditor.hide();
        PropertyPanel.show(path);
    },

    showLoadModal() {
        const overlay = document.getElementById('modal-overlay');
        const content = document.getElementById('modal-content');

        document.getElementById('modal-title').textContent = 'Load XML File';

        content.innerHTML = `
            <input type="text" id="file-path-input" placeholder="Enter path to content.xml file...">
            <button onclick="App.loadFile()">Load</button>
        `;

        overlay.style.display = 'flex';

        const input = document.getElementById('file-path-input');
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') App.loadFile();
        });
        input.focus();
    },

    async loadFile() {
        const input = document.getElementById('file-path-input');
        const filePath = input.value.trim();

        if (!filePath) {
            showNotification('Please enter a file path', 'error');
            return;
        }

        try {
            const result = await API.loadFile(filePath);
            if (result.error) {
                showNotification(result.error, 'error');
                return;
            }

            document.getElementById('file-info').textContent = result.file;
            this.hideModal();
            PropertyPanel.hide();
            await this.loadTree();
            showNotification('File loaded successfully', 'success');
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    async saveFile() {
        try {
            const result = await API.saveFile();
            if (result.error) {
                showNotification(result.error, 'error');
            } else {
                showNotification(`Saved to ${result.path}`, 'success');
            }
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
